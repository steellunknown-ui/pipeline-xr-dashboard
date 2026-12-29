import { getSupabaseServer } from "@/lib/supabase-server";
import { createClient } from "@supabase/supabase-js";
import { getRepoTree, getFileContent } from "@/lib/github-api";
import {
  analyzeErrorWithOpenRouter,
  applyFixToContent,
  extractErrorFileFromLogs,
  extractLocalImportPaths,
  type RelatedFileContext,
} from "@/lib/ai-fix-engine";
import { decryptSecret } from "@/lib/crypto";
import { fixAI } from "@/lib/ai-client";
import { getActiveUserCustomAIConfig } from "@/lib/user-ai-config";
import { downloadProjectZipBuffer, isZipSourceProject } from "@/lib/project-source";
import { extractDeployableFilesFromZip } from "@/lib/vercel-deploy";
import {
  applyPackageJsonUpgrade,
  detectSecurityUpgradeFromLogs,
  scanPackageJsonSecurity,
} from "@/lib/security-upgrade";
import {
  RATE_LIMIT_RULES,
  checkRateLimit,
  rateLimitResponse,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

async function resolveGithubToken(userId: string, providerToken?: string | null): Promise<string | null> {
  if (providerToken) return providerToken;

  const adminClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const { data: profile } = await adminClient
    .from("user_profiles")
    .select("github_access_token")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.github_access_token) {
    return decryptSecret(profile.github_access_token);
  }
  return process.env.GITHUB_PAT || null;
}

async function handleAnalyzeStream(params: {
  deploymentId: string;
  consentGranted: boolean;
  previousBuildLogs?: string;
  previousFilePath?: string;
  previousPatchedContent?: string;
  attempt?: number;
  fallbackTerminalLogs?: string;
}) {
  const {
    deploymentId,
    consentGranted,
    previousBuildLogs,
    previousFilePath,
    previousPatchedContent,
    attempt = 1,
    fallbackTerminalLogs,
  } = params;

  if (!deploymentId) {
    return new Response("Missing deploymentId", { status: 400 });
  }

  if (!consentGranted) {
    return new Response("Explicit permission to inspect the GitHub repository is required.", {
      status: 403,
    });
  }

  const supabase = await getSupabaseServer();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const rl = checkRateLimit(user.id, RATE_LIMIT_RULES.aiFixAnalyze);
  if (!rl.allowed) {
    return rateLimitResponse(
      rl,
      "Too many AI analysis requests. Please wait a moment before trying again."
    );
  }

  const { data: deployment } = await supabase
    .from("deployments")
    .select("*, projects(*)")
    .eq("id", deploymentId)
    .eq("user_id", user.id)
    .single();

  if (!deployment) {
    return new Response("Deployment not found or access denied", { status: 404 });
  }

  const project = Array.isArray(deployment.projects)
    ? deployment.projects[0]
    : deployment.projects;
  const isZipProject = isZipSourceProject(deployment, project);

  let githubToken: string | null = null;
  if (!isZipProject) {
    githubToken = await resolveGithubToken(user.id, session?.provider_token);
    if (!githubToken) {
      return new Response("Missing GitHub token. Please reconnect GitHub.", { status: 403 });
    }
  } else if (!project?.zip_url) {
    return new Response("Uploaded project archive not found for this deployment.", { status: 404 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(`data: ${JSON.stringify(payload)}\n\n`);
      };
      const sendStep = (step: string, text: string) => sendEvent({ type: "step", step, text });

      try {
        sendStep(
          "consent",
          isZipProject
            ? "🔐 Workspace archive read permission verified."
            : "🔐 GitHub repository read permission verified."
        );
        sendStep("analyze", `🔍 Reading crash logs (Attempt #${attempt})...`);

        let owner = project.github_owner || "";
        let repoName = project.github_repo_full_name?.split("/")[1] || project.name;
        if (!isZipProject) {
          if ((!owner || !repoName) && project.github_repo_url) {
            const urlParts = new URL(project.github_repo_url).pathname
              .split("/")
              .filter(Boolean);
            owner = owner || urlParts[0];
            repoName = urlParts[1]?.replace(/\.git$/i, "") || repoName;
          }
          if (project.github_repo_full_name?.includes("/")) {
            const [o, r] = project.github_repo_full_name.split("/");
            owner = o;
            repoName = r;
          }

          if (!owner || !repoName) {
            throw new Error("Could not resolve GitHub owner/repository for this project.");
          }
        }

        let fullLogs = (previousBuildLogs || "").trim();

        if (!fullLogs && deployment.vercel_deployment_id) {
          try {
            const vercelToken =
              process.env.PIPELINE_VERCEL_TOKEN || process.env.PIPELINE_XR_VERCEL_TOKEN;
            const teamIdStr = process.env.VERCEL_TEAM_ID
              ? `&teamId=${encodeURIComponent(process.env.VERCEL_TEAM_ID)}`
              : "";
            const vRes = await fetch(
              `https://api.vercel.com/v13/deployments/${deployment.vercel_deployment_id}/events?direction=forward${teamIdStr}`,
              { headers: { Authorization: `Bearer ${vercelToken}` } }
            );
            if (vRes.ok) {
              const text = await vRes.text();
              let events: Array<{ text?: string; payload?: { text?: string } }> = [];
              try {
                events = JSON.parse(text);
              } catch {
                events = text
                  .split("\n")
                  .filter(Boolean)
                  .map((l) => {
                    try {
                      return JSON.parse(l);
                    } catch {
                      return null;
                    }
                  })
                  .filter(Boolean);
              }
              fullLogs = events
                .map((e) => e.payload?.text || e.text || "")
                .filter(Boolean)
                .join("\n");
            }
          } catch (e) {
            console.error("Failed to fetch Vercel logs", e);
          }
        }

        if (!fullLogs) {
          const { data: logs } = await supabase
            .from("deployment_logs")
            .select("message")
            .eq("deployment_id", deploymentId)
            .order("created_at", { ascending: true });

          fullLogs = logs?.map((l) => l.message).filter(Boolean).join("\n") || "";
        }

        if (!fullLogs && fallbackTerminalLogs) {
          fullLogs = fallbackTerminalLogs.trim();
        }

        if (!fullLogs) {
          throw new Error("No build logs found for this deployment.");
        }

        const cleanLines = fullLogs
          .replace(/\x1B\[[0-9;]*[A-Za-z]/g, "")
          .split(/\r?\n/)
          .filter(Boolean);
        const keyErrLine =
          cleanLines.find((l) =>
            /(type error|failed to compile|turbopack build failed|defined multiple times|syntaxerror|error:)/i.test(
              l
            )
          ) || cleanLines[cleanLines.length - 1];
        sendStep(
          "logs_read",
          `📄 Read ${cleanLines.length} log line(s). Detected error: ${keyErrLine.slice(0, 140)}`
        );

        // Check for missing environment variables first
        sendStep("env", "🛡️ Scanning logs for missing environment variables...");
        const envPatterns = [
          "missing environment variable",
          "next_public_ not found",
          "api key not found",
          "secret not configured",
          "invalid api key",
        ];
        const logLower = fullLogs.toLowerCase();
        if (envPatterns.some((p) => logLower.includes(p))) {
          sendEvent({
            type: "ENV_ERROR",
            message:
              "Build logs indicate missing or invalid environment variables. Add them in Environment Variables and redeploy.",
          });
          controller.close();
          return;
        }

        const branch =
          deployment.branch || project.auto_deploy_branch || project.github_default_branch || "main";

        let repoTree: { tree?: Array<{ path: string; type?: string }> };
        let treeFiles: string[];
        let zipFileMap: Map<string, string> | null = null;

        if (isZipProject) {
          sendStep("tree", `📦 Opening uploaded archive for ${project.name || "project"} & indexing files...`);
          const zipBuffer = await downloadProjectZipBuffer(project.zip_url);
          const entries = await extractDeployableFilesFromZip(zipBuffer, {
            autoStripCommonRoot: true,
          });
          zipFileMap = new Map(entries.map((e) => [e.path, e.content.toString("utf8")]));
          treeFiles = entries.map((e) => e.path);
          repoTree = { tree: treeFiles.map((p) => ({ path: p, type: "blob" })) };
        } else {
          sendStep("tree", `📁 Reading ${owner}/${repoName} file tree...`);
          repoTree = await getRepoTree(githubToken!, owner, repoName, branch);
          treeFiles = (repoTree?.tree || [])
            .filter((t: { type?: string; path: string }) => !t.type || t.type === "blob")
            .map((t: { path: string }) => t.path);
        }

        const customAiConfig = await getActiveUserCustomAIConfig(user.id);

        // Deterministic Security Advisory & Stack Upgrade check (no LLM version guessing)
        const secHint = detectSecurityUpgradeFromLogs(fullLogs);
        if (secHint.isSecurityError && treeFiles.includes("package.json")) {
          sendStep(
            "security",
            `🛡️ Security vulnerability detected${secHint.detectedVersion ? ` (${secHint.suspectedPackage || "package"}@${secHint.detectedVersion})` : ""} — checking live npm advisories...`
          );

          let pkgRaw = "";
          if (previousPatchedContent && previousFilePath === "package.json") {
            pkgRaw = previousPatchedContent;
          } else if (zipFileMap && zipFileMap.has("package.json")) {
            pkgRaw = zipFileMap.get("package.json")!;
          } else if (githubToken) {
            const pkgFile = await getFileContent(githubToken, owner, repoName, "package.json", branch);
            pkgRaw = Buffer.from(pkgFile.content, "base64").toString("utf-8");
          }

          if (pkgRaw) {
            const scan = await scanPackageJsonSecurity(pkgRaw, {
              forceUpgradePackage: secHint.suspectedPackage,
              detectedVersion: secHint.detectedVersion,
            });

            if (scan.upgrades.length > 0) {
              const { updatedContent, changed } = applyPackageJsonUpgrade(pkgRaw, scan.upgrades);
              if (changed.length > 0) {
                const summary = changed.map((c) => `${c.name}: ${c.from} → ${c.to}`).join(", ");
                const primaryTitle = scan.advisories[0]?.title;
                const reason = primaryTitle
                  ? `Security upgrade required (${primaryTitle}). Verified safe update: ${summary}.`
                  : `Build halted by a known security vulnerability. Verified safe upgrade: ${summary}.`;

                sendStep(
                  "write",
                  `⬆️ Resolved verified safe package upgrade: ${summary}`
                );
                sendStep("ready", "✅ Ready to verify upgraded dependencies in isolated sandbox.");
                sendEvent({
                  type: "FIX_READY",
                  fix: {
                    type: "SECURITY_UPGRADE",
                    file: "package.json",
                    folder: ".",
                    lineStart: 1,
                    lineEnd: pkgRaw.split(/\r?\n/).length,
                    oldCode: pkgRaw,
                    newCode: updatedContent,
                    reason,
                    confidence: 98,
                    sourceMode: isZipProject ? "zip" : "github",
                    beforeFileContent: pkgRaw,
                    afterFileContent: updatedContent,
                    securityUpgrades: changed,
                    advisories: scan.advisories.slice(0, 5),
                    needsLockfileSync: treeFiles.includes("package-lock.json"),
                  },
                });
                return;
              }
            } else {
              sendStep(
                "security",
                "⚠️ Could not automatically determine a newer safe version from registry. Falling back to AI diagnosis..."
              );
            }
          }
        }

        sendStep("file", "📂 Pinpointing broken source file...");
        const deterministicHit = extractErrorFileFromLogs(fullLogs, treeFiles);
        let filePath = deterministicHit.filePath || "";

        if (!filePath) {
          const extractPathRes = await fixAI(
            [
              {
                role: "user",
                content: `You are a build log parser. Pick the SINGLE broken source file path from the REPO FILES list that caused the error in BUILD LOGS.
Rules:
- Return ONLY the exact relative file path from REPO FILES (no explanation, no markdown, no quotes)
- Prefer the first user source file (not node_modules)

REPO FILES (sample):
${JSON.stringify(treeFiles.slice(0, 120))}

BUILD LOGS:
${fullLogs.slice(-3500)}`,
              },
            ],
            { temperature: 0.0, maxTokens: 120, customAiConfig }
          );

          const rawPath = extractPathRes.trim().replace(/^[`"'./]+|[`"']+$/g, "").split(/\s+/)[0];
          const exactMatch = treeFiles.find((p) => p === rawPath);
          const fuzzyMatch =
            !exactMatch &&
            treeFiles.find(
              (p) => p.endsWith(`/${rawPath}`) || p.endsWith(rawPath) || rawPath.endsWith(p)
            );
          filePath = exactMatch || fuzzyMatch || previousFilePath || rawPath;

          if (!filePath || !/\.[a-zA-Z0-9]{1,10}$/.test(filePath)) {
            throw new Error(
              `AI could not identify a specific source file from the build logs (got "${rawPath}").`
            );
          }
        }

        sendStep(
          "read",
          isZipProject
            ? `👁️ Reading ${filePath} from uploaded archive...`
            : `👁️ Reading ${filePath} on branch ${branch}...`
        );
        let fileContent: string;
        if (previousPatchedContent && previousFilePath === filePath) {
          fileContent = previousPatchedContent;
        } else if (zipFileMap) {
          const found = zipFileMap.get(filePath);
          if (found === undefined) {
            throw new Error(`Could not locate "${filePath}" inside uploaded project archive.`);
          }
          fileContent = found;
        } else {
          const fileData = await getFileContent(githubToken!, owner, repoName, filePath, branch);
          fileContent = Buffer.from(fileData.content, "base64").toString("utf-8");
        }

        // Load small imported local files so the AI sees exact type definitions on Attempt #1
        const importedPaths = extractLocalImportPaths(fileContent, filePath, treeFiles, 3);
        const relatedFiles: RelatedFileContext[] = [];
        for (const impPath of importedPaths) {
          try {
            if (zipFileMap && zipFileMap.has(impPath)) {
              relatedFiles.push({ path: impPath, content: zipFileMap.get(impPath)! });
            } else if (githubToken) {
              const impData = await getFileContent(githubToken, owner, repoName, impPath, branch);
              relatedFiles.push({
                path: impPath,
                content: Buffer.from(impData.content, "base64").toString("utf-8"),
              });
            }
          } catch {
            // Skip unreadable helper files silently
          }
        }

        sendStep(
          "think",
          customAiConfig
            ? `🧠 Custom AI Engine analyzing root cause${relatedFiles.length > 0 ? ` (+${relatedFiles.length} imported context file${relatedFiles.length > 1 ? "s" : ""})` : ""}...`
            : `🧠 Pipeline XR AI Engine analyzing root cause${relatedFiles.length > 0 ? ` (+${relatedFiles.length} imported context file${relatedFiles.length > 1 ? "s" : ""})` : ""}...`
        );
        const fixResult = await analyzeErrorWithOpenRouter(
          fullLogs,
          fileContent,
          filePath,
          repoTree,
          attempt,
          customAiConfig,
          {
            relatedFiles,
            previousBuildLogs,
            targetLine: deterministicHit.line,
          }
        );

        sendStep("write", "✏️ Preparing Before / After code diff...");
        const afterFileContent = applyFixToContent(fileContent, fixResult);

        sendStep("ready", `✅ Patch ready for ${filePath} (Confidence: ${fixResult.confidence}%)`);
        sendEvent({
          type: "FIX_READY",
          fix: {
            ...fixResult,
            file: filePath,
            sourceMode: isZipProject ? "zip" : "github",
            beforeFileContent: fileContent,
            afterFileContent,
          },
        });
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : "AI analysis failed";
        console.error("[AI Fix SSE Error]:", msg);
        sendEvent({ type: "error", message: msg });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const deploymentId = searchParams.get("deploymentId") || "";
  const consentGranted = searchParams.get("consent") === "true";
  return handleAnalyzeStream({ deploymentId, consentGranted });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return handleAnalyzeStream({
    deploymentId: String(body.deploymentId || ""),
    consentGranted: Boolean(body.consentGranted),
    previousBuildLogs: typeof body.previousBuildLogs === "string" ? body.previousBuildLogs : undefined,
    previousFilePath: typeof body.previousFilePath === "string" ? body.previousFilePath : undefined,
    previousPatchedContent:
      typeof body.previousPatchedContent === "string" ? body.previousPatchedContent : undefined,
    attempt: typeof body.attempt === "number" ? body.attempt : 1,
    fallbackTerminalLogs:
      typeof body.fallbackTerminalLogs === "string" ? body.fallbackTerminalLogs : undefined,
  });
}
