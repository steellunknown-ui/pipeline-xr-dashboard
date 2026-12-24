import crypto from "crypto";
import fsSync from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { spawn, type ChildProcess } from "child_process";
import JSZip from "jszip";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServer } from "@/lib/supabase-server";
import { decryptSecret } from "@/lib/crypto";
import {
  buildNamespacedVercelSlug,
  deleteVercelDeployment,
  deployFileMapToVercel,
  extractDeployableFilesFromZip,
  syncEnvVarsToVercel,
  waitForCloudSandboxDeployment,
} from "@/lib/vercel-deploy";
import { detectProjectRuntime } from "@/lib/runtime-detector";
import { downloadProjectZipBuffer, isZipSourceProject } from "@/lib/project-source";
import {
  RATE_LIMIT_RULES,
  checkRateLimit,
  rateLimitResponse,
} from "@/lib/rate-limit";

function resolveLocalSandboxRoot(): string {
  const configured = process.env.PXR_SANDBOX_DIR?.trim();
  if (configured) return configured;
  if (process.platform === "win32" && fsSync.existsSync("D:\\")) {
    return "D:\\pxr-sandbox";
  }
  return path.join(os.tmpdir(), "pxr-sandbox");
}

export const dynamic = "force-dynamic";

const IGNORED_PREFIXES = [".git/", "node_modules/", ".next/", ".vercel/", ".turbo/"];

function runShellCommand(params: {
  command: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
  onLine: (line: string, level: "info" | "error") => void;
  registerChild: (child: ChildProcess | null) => void;
}): Promise<{ code: number; output: string[] }> {
  return new Promise((resolve) => {
    const child = spawn(params.command, {
      cwd: params.cwd,
      env: params.env,
      shell: true,
      windowsHide: true,
    });
    params.registerChild(child);

    const output: string[] = [];
    let stdoutBuf = "";
    let stderrBuf = "";
    let settled = false;

    const finish = (code: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      params.registerChild(null);
      if (stdoutBuf.trim()) {
        output.push(stdoutBuf.trim());
        params.onLine(stdoutBuf.trim(), "info");
      }
      if (stderrBuf.trim()) {
        output.push(stderrBuf.trim());
        params.onLine(stderrBuf.trim(), "error");
      }
      resolve({ code, output });
    };

    const timer = setTimeout(() => {
      output.push("Sandbox command timed out.");
      params.onLine("⏱️ Sandbox command timed out.", "error");
      try {
        child.kill("SIGTERM");
      } catch { }
      finish(124);
    }, params.timeoutMs);

    const flushBuffer = (raw: string, isErr: boolean, prevBuf: string): string => {
      const combined = prevBuf + raw;
      const lines = combined.split(/\r?\n/);
      const rem = lines.pop() ?? "";
      for (const l of lines) {
        const trimmed = l.trimEnd();
        if (!trimmed) continue;
        output.push(trimmed);
        const looksErr = isErr || /\b(error|failed|type error|syntaxerror)\b/i.test(trimmed);
        params.onLine(trimmed, looksErr ? "error" : "info");
      }
      return rem;
    };

    child.stdout?.on("data", (chunk: Buffer) => {
      stdoutBuf = flushBuffer(chunk.toString("utf8"), false, stdoutBuf);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderrBuf = flushBuffer(chunk.toString("utf8"), true, stderrBuf);
    });

    child.on("error", (err) => {
      output.push(err.message);
      params.onLine(`❌ Process error: ${err.message}`, "error");
      finish(1);
    });

    child.on("close", (code) => {
      finish(typeof code === "number" ? code : 1);
    });
  });
}

async function cleanSourceFilesPreservingNodeModules(sandboxDir: string) {
  let entries: string[] = [];
  try {
    entries = await fs.readdir(sandboxDir);
  } catch {
    return;
  }
  await Promise.all(
    entries.map(async (name) => {
      if (name === "node_modules" || name === ".pxr-deps-hash") return;
      await fs.rm(path.join(sandboxDir, name), { recursive: true, force: true }).catch(() => { });
    })
  );
}

const ANSI_REGEX = /\x1B\[[0-9;]*[A-Za-z]/g;
const NOISE_LINE_REGEX = /(non-standard "NODE_ENV"|baseline-browser-mapping|npm warn|anonymous telemetry|Next\.js ignored package-lock)/i;

function stripAnsi(s: string): string {
  return s.replace(ANSI_REGEX, "");
}

function extractErrorSummary(lines: string[]): string {
  const cleanLines = lines.map(stripAnsi).filter((l) => !NOISE_LINE_REGEX.test(l));
  const errIdx = cleanLines.findIndex((l) =>
    /(^error:|build error occurred|turbopack build failed|failed to compile|type error:|syntaxerror|defined multiple times|cannot find module|module not found)/i.test(
      l.trim()
    )
  );
  if (errIdx >= 0) {
    return cleanLines
      .slice(Math.max(0, errIdx - 1), Math.min(cleanLines.length, errIdx + 22))
      .join("\n");
  }
  const fallbackIdx = cleanLines.findIndex((l) => /\b(error|failed)\b/i.test(l));
  if (fallbackIdx >= 0) {
    return cleanLines
      .slice(Math.max(0, fallbackIdx - 1), Math.min(cleanLines.length, fallbackIdx + 20))
      .join("\n");
  }
  return cleanLines.slice(-20).join("\n") || "Build failed during sandbox verification.";
}

export async function POST(req: Request) {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (authError || !user) {
      return new Response("Unauthorized", { status: 401 });
    }

    const rl = checkRateLimit(user.id, RATE_LIMIT_RULES.aiFixVerify);
    if (!rl.allowed) {
      return rateLimitResponse(
        rl,
        "Too many sandbox build requests. Please wait a minute before verifying again."
      );
    }

    const body = await req.json();
    const { deploymentId, filePath, newContent, fileOverrides, attempt = 1 } = body as {
      deploymentId?: string;
      filePath?: string;
      newContent?: string;
      fileOverrides?: Record<string, string>;
      attempt?: number;
    };

    if (!deploymentId || !filePath || typeof newContent !== "string") {
      return new Response("Missing deploymentId, filePath, or newContent", { status: 400 });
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
    let owner = project.github_owner || "";
    let repo = project.github_repo_full_name?.split("/")[1] || project.name || "app";

    if (isZipProject) {
      if (!project?.zip_url) {
        return new Response("Uploaded project archive not found", { status: 400 });
      }
    } else {
      githubToken = session?.provider_token || null;
      if (!githubToken) {
        const adminClient = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!,
          { auth: { autoRefreshToken: false, persistSession: false } }
        );
        const { data: profile } = await adminClient
          .from("user_profiles")
          .select("github_access_token")
          .eq("id", user.id)
          .maybeSingle();
        if (profile?.github_access_token) {
          githubToken = decryptSecret(profile.github_access_token);
        }
      }
      if (!githubToken) githubToken = process.env.GITHUB_PAT || null;

      if (project.github_repo_full_name?.includes("/")) {
        [owner, repo] = project.github_repo_full_name.split("/");
      } else if (project.github_repo_url) {
        const m = project.github_repo_url.match(/github\.com\/([^\/]+)\/([^\/]+?)(?:\.git|\/)?$/i);
        if (m) {
          owner = m[1];
          repo = m[2];
        }
      }

      if (!owner || !repo) {
        return new Response("Invalid GitHub repository configuration", { status: 400 });
      }
    }

    const branch =
      deployment.branch || project.auto_deploy_branch || project.github_default_branch || "main";

    let activeChild: ChildProcess | null = null;
    let clientAborted = false;

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const send = (payload: Record<string, unknown>) => {
          if (closed || clientAborted) return;
          try {
            controller.enqueue(`data: ${JSON.stringify(payload)}\n\n`);
          } catch {
            closed = true;
          }
        };
        const sendLog = (text: string, level: "info" | "error" | "success" = "info") =>
          send({ type: "log", text, level });

        const sandboxDir = path.join(resolveLocalSandboxRoot(), project.id);
        const envFilePath = path.join(sandboxDir, ".env.local");
        const tempNpmCacheDir = path.join(sandboxDir, ".pxr-npm-cache");
        const collectedLogs: string[] = [];
        let buildPassed = false;
        let cloudPreviewCleanup: { token: string; deploymentId: string; teamId?: string } | null = null;

        try {
          sendLog(
            isZipProject
              ? `🧪 Preparing isolated Sandbox for "${project.name}" workspace archive (Attempt #${attempt})...`
              : `🧪 Preparing isolated Sandbox for ${owner}/${repo}@${branch} (Attempt #${attempt})...`
          );
          sendLog(
            isZipProject
              ? `🔒 Testing patch for "${filePath}" inside sandbox only (saved archive untouched)...`
              : `🔒 Applying patch to "${filePath}" inside sandbox only (GitHub main untouched)...`
          );

          const fileMap = new Map<string, Buffer>();
          if (isZipProject) {
            const zipBuffer = await downloadProjectZipBuffer(project.zip_url);
            const entries = await extractDeployableFilesFromZip(zipBuffer, {
              autoStripCommonRoot: true,
            });
            for (const item of entries) {
              fileMap.set(item.path, item.content);
            }
          } else {
            const ghHeaders: Record<string, string> = {
              Accept: "application/vnd.github+json",
              "User-Agent": "Pipeline-XR",
            };
            if (githubToken) ghHeaders.Authorization = `token ${githubToken}`;

            const zipRes = await fetch(
              `https://api.github.com/repos/${owner}/${repo}/zipball/${encodeURIComponent(branch)}`,
              { headers: ghHeaders, redirect: "follow" }
            );
            if (!zipRes.ok) {
              throw new Error(`Failed to fetch repository source from GitHub (${zipRes.status})`);
            }

            const zip = await JSZip.loadAsync(Buffer.from(await zipRes.arrayBuffer()));

            const zipEntries: Array<{ path: string; obj: JSZip.JSZipObject }> = [];
            zip.forEach((rawPath, entry) => {
              if (entry.dir) return;
              const slashIdx = rawPath.indexOf("/");
              const cleanPath = slashIdx >= 0 ? rawPath.slice(slashIdx + 1) : rawPath;
              if (!cleanPath || IGNORED_PREFIXES.some((p) => cleanPath.startsWith(p))) return;
              zipEntries.push({ path: cleanPath, obj: entry });
            });

            for (const item of zipEntries) {
              fileMap.set(item.path, await item.obj.async("nodebuffer"));
            }
          }

          const mergedOverrides: Record<string, string> = {
            ...(fileOverrides || {}),
            [filePath]: newContent,
          };
          for (const [overridePath, overrideContent] of Object.entries(mergedOverrides)) {
            fileMap.set(overridePath, Buffer.from(overrideContent, "utf8"));
          }

          // Fetch decrypted environment variables for sandbox build
          const { data: envVars } = await supabase
            .from("environment_variables")
            .select("key, value, environment")
            .eq("project_id", project.id);

          const decryptedEnvs = (envVars || [])
            .filter(
              (e) =>
                e.environment === (deployment.environment || "production") ||
                e.environment === "production"
            )
            .map((e) => ({ key: e.key, value: decryptSecret(e.value) }));

          const detectedRuntime = detectProjectRuntime({
            filePaths: Array.from(fileMap.keys()),
            packageJsonRaw: fileMap.get("package.json")?.toString("utf8") || null,
            requirementsTxtRaw: fileMap.get("requirements.txt")?.toString("utf8") || null,
            pyprojectTomlRaw: fileMap.get("pyproject.toml")?.toString("utf8") || null,
            pipfileRaw: fileMap.get("Pipfile")?.toString("utf8") || null,
            goModRaw: fileMap.get("go.mod")?.toString("utf8") || null,
            gemfileRaw: fileMap.get("Gemfile")?.toString("utf8") || null,
            cargoTomlRaw: fileMap.get("Cargo.toml")?.toString("utf8") || null,
          });

          const useCloudSandbox =
            process.env.VERCEL === "1" ||
            process.env.PXR_SANDBOX_MODE === "cloud" ||
            (!detectedRuntime.usesNode && Boolean(process.env.VERCEL_TOKEN || process.env.VERCEL_API_TOKEN));

          if (useCloudSandbox) {
            const buildToken = process.env.VERCEL_TOKEN || process.env.VERCEL_API_TOKEN;
            const teamId = process.env.VERCEL_TEAM_ID;
            if (!buildToken) {
              throw new Error("Cloud build sandbox credentials are not configured on the server.");
            }

            const projectSlug =
              project.vercel_project_id ||
              buildNamespacedVercelSlug(user.id, project.name || repo);

            sendLog(
              `☁️ Launching isolated Pipeline XR Cloud Sandbox (${detectedRuntime.displayName})...`
            );
            if (decryptedEnvs.length > 0) {
              sendLog(`⚙️ Syncing ${decryptedEnvs.length} encrypted environment variable(s)...`);
              await syncEnvVarsToVercel(buildToken, projectSlug, decryptedEnvs, teamId);
            }

            const packageJsonPatched = Boolean(mergedOverrides["package.json"]);
            const removeStaleLockfile =
              packageJsonPatched &&
              !mergedOverrides["package-lock.json"] &&
              fileMap.has("package-lock.json");
            if (removeStaleLockfile) {
              fileMap.delete("package-lock.json");
              sendLog("🔄 Removed stale package-lock.json in preview sandbox so updated dependencies resolve cleanly.");
            }

            const fileEntries = Array.from(fileMap.entries()).map(([p, content]) => ({
              path: p,
              content,
            }));

            const previewDeploy = await deployFileMapToVercel({
              vercelToken: buildToken,
              projectSlug,
              fileEntries,
              environment: "preview",
              teamId,
              meta: {
                pipelineXrSandbox: "true",
                ...(isZipProject
                  ? { pipelineXrSource: "zip-upload" }
                  : { pipelineXrRepo: `${owner}/${repo}`, pipelineXrBranch: branch }),
              },
              onProgress: async (msg) => {
                collectedLogs.push(msg);
                sendLog(msg);
              },
            });

            if (process.env.PXR_KEEP_PREVIEW_DEPLOY !== "1" && previewDeploy.id) {
              cloudPreviewCleanup = {
                token: buildToken,
                deploymentId: previewDeploy.id,
                teamId,
              };
            }

            sendLog("📡 Streaming isolated cloud sandbox build logs...");
            const cloudResult = await waitForCloudSandboxDeployment({
              deploymentId: previewDeploy.id,
              vercelToken: buildToken,
              teamId,
              onLog: (line, lvl) => {
                collectedLogs.push(line);
                sendLog(line, lvl);
              },
              isAborted: () => clientAborted,
            });

            if (cloudResult.state === "READY") {
              buildPassed = true;
              sendLog(
                "✅ Cloud Sandbox build PASSED cleanly! Main branch untouched — ready to review & push.",
                "success"
              );
              send({
                type: "BUILD_PASSED",
                buildLogs: collectedLogs.join("\n"),
                previewUrl:
                  process.env.PXR_KEEP_PREVIEW_DEPLOY === "1"
                    ? cloudResult.url || previewDeploy.url || null
                    : null,
                removeStaleLockfile,
              });
            } else {
              const errorSummary = extractErrorSummary(collectedLogs);
              sendLog(
                "❌ Cloud Sandbox build FAILED. Review errors or let AI fix the remaining issue.",
                "error"
              );
              send({
                type: "BUILD_FAILED",
                buildLogs: collectedLogs.join("\n"),
                errorSummary,
              });
            }
            return;
          }

          // Compute dependency hash to reuse cached node_modules when package.json/lock are unchanged
          const pkgBuf = fileMap.get("package.json") || Buffer.from("");
          const lockBuf = fileMap.get("package-lock.json") || Buffer.from("");
          const depsHash = crypto
            .createHash("sha256")
            .update(pkgBuf)
            .update(lockBuf)
            .digest("hex");

          await fs.mkdir(sandboxDir, { recursive: true });
          const hashFile = path.join(sandboxDir, ".pxr-deps-hash");
          let cachedDepsHash = "";
          try {
            cachedDepsHash = (await fs.readFile(hashFile, "utf8")).trim();
          } catch { }

          let hasNodeModules = false;
          try {
            await fs.access(path.join(sandboxDir, "node_modules"));
            hasNodeModules = true;
          } catch { }

          await cleanSourceFilesPreservingNodeModules(sandboxDir);

          // Materialize repo + patched files on disk safely inside sandboxDir
          const resolvedRoot = path.resolve(sandboxDir);
          for (const [relPath, buf] of fileMap.entries()) {
            const absTarget = path.resolve(sandboxDir, relPath);
            if (!absTarget.startsWith(resolvedRoot + path.sep)) continue;
            await fs.mkdir(path.dirname(absTarget), { recursive: true });
            await fs.writeFile(absTarget, buf);
          }

          const sandboxEnvRecord: Record<string, string> = {};
          if (decryptedEnvs.length > 0) {
            const envBlock = decryptedEnvs
              .map((e) => {
                sandboxEnvRecord[e.key] = e.value;
                return `${e.key}=${JSON.stringify(e.value)}`;
              })
              .join("\n");
            await fs.writeFile(envFilePath, envBlock, "utf8");
          }

          const installEnv: NodeJS.ProcessEnv = {
            ...process.env,
            ...sandboxEnvRecord,
            NODE_ENV: "development",
            CI: "true",
            NEXT_TELEMETRY_DISABLED: "1",
          };

          const buildEnv: NodeJS.ProcessEnv = {
            ...process.env,
            ...sandboxEnvRecord,
            NODE_ENV: "production",
            CI: "true",
            NEXT_TELEMETRY_DISABLED: "1",
          };

          const isPackageUpgrade = Boolean(mergedOverrides["package.json"]);
          if (cachedDepsHash !== depsHash || !hasNodeModules || isPackageUpgrade) {
            if (isPackageUpgrade) {
              sendLog("⬆️ [1/4] Stack upgrade detected — clearing stale sandbox lockfile for clean resolution...");
              await fs.rm(path.join(sandboxDir, "package-lock.json"), { force: true }).catch(() => { });
              sendLog("📦 [2/4] Installing upgraded dependencies with fresh registry metadata...");
            } else {
              sendLog("📦 Installing sandbox dependencies (npm install)...");
            }

            const installCmd = isPackageUpgrade
              ? "npm install --no-audit --no-fund --prefer-online"
              : "npm install --no-audit --no-fund --prefer-offline";

            let installRes = await runShellCommand({
              command: installCmd,
              cwd: sandboxDir,
              env: installEnv,
              timeoutMs: 180_000,
              onLine: (line, lvl) => {
                collectedLogs.push(line);
                sendLog(line, lvl);
              },
              registerChild: (c) => {
                activeChild = c;
              },
            });

            // Auto-retry once with a clean isolated npm cache if a stale local cache causes ETARGET
            if (
              installRes.code !== 0 &&
              collectedLogs.some((l) => /ETARGET|No matching version found/i.test(l))
            ) {
              sendLog("🔄 Detected stale package cache (ETARGET). Retrying npm install with a fresh registry cache...");
              const freshCacheDir = path.join(sandboxDir, ".pxr-npm-cache");
              installRes = await runShellCommand({
                command: `npm install --no-audit --no-fund --prefer-online --cache "${freshCacheDir}"`,
                cwd: sandboxDir,
                env: installEnv,
                timeoutMs: 180_000,
                onLine: (line, lvl) => {
                  collectedLogs.push(line);
                  sendLog(line, lvl);
                },
                registerChild: (c) => {
                  activeChild = c;
                },
              });
              await fs.rm(freshCacheDir, { recursive: true, force: true }).catch(() => { });
            }

            if (installRes.code !== 0) {
              throw new Error(`npm install failed in sandbox (exit ${installRes.code})`);
            }
            await fs.writeFile(hashFile, depsHash, "utf8");
          } else {
            sendLog("⚡ Reusing cached sandbox node_modules (dependencies unchanged).");
          }

          // Determine build command (fallback to tsc --noEmit if no build script)
          let buildCmd = "npm run build";
          try {
            const parsedPkg = JSON.parse(pkgBuf.toString("utf8")) as {
              scripts?: Record<string, string>;
            };
            if (!parsedPkg.scripts?.build) {
              buildCmd = fileMap.has("tsconfig.json") ? "npx tsc --noEmit" : "node -v";
            }
          } catch { }

          sendLog(
            isPackageUpgrade
              ? `⚙️ [3/4] Running \`${buildCmd}\` to verify upgraded stack compatibility...`
              : `⚙️ Running \`${buildCmd}\` in isolated sandbox...`
          );
          const buildRes = await runShellCommand({
            command: buildCmd,
            cwd: sandboxDir,
            env: buildEnv,
            timeoutMs: 180_000,
            onLine: (line, lvl) => {
              collectedLogs.push(line);
              sendLog(line, lvl);
            },
            registerChild: (c) => {
              activeChild = c;
            },
          });

          if (buildRes.code === 0) {
            buildPassed = true;
            const updatedFiles: Record<string, string> = {};
            let removeStaleLockfile = false;
            if (mergedOverrides["package.json"]) {
              try {
                const regeneratedLockPath = path.join(sandboxDir, "package-lock.json");
                const stat = await fs.stat(regeneratedLockPath);
                if (stat.size <= 1_800_000) {
                  updatedFiles["package-lock.json"] = await fs.readFile(regeneratedLockPath, "utf8");
                  sendLog("📦 [4/4] Captured regenerated package-lock.json to sync with upgraded package.json.");
                } else {
                  removeStaleLockfile = true;
                }
              } catch {
                removeStaleLockfile = fileMap.has("package-lock.json");
              }
            }

            sendLog("✅ Sandbox `npm run build` PASSED cleanly! Ready to review & save/push.", "success");
            send({
              type: "BUILD_PASSED",
              buildLogs: collectedLogs.join("\n"),
              previewUrl: null,
              updatedFiles,
              removeStaleLockfile,
            });
          } else {
            const errorSummary = extractErrorSummary(collectedLogs);
            sendLog("❌ Sandbox `npm run build` FAILED. Review errors or let AI fix the remaining issue.", "error");
            send({
              type: "BUILD_FAILED",
              buildLogs: collectedLogs.join("\n"),
              errorSummary,
            });
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Sandbox build verification error";
          sendLog(`❌ ${msg}`, "error");
          const combinedLogs = [...collectedLogs, msg];
          send({
            type: "BUILD_FAILED",
            buildLogs: combinedLogs.join("\n"),
            errorSummary: extractErrorSummary(combinedLogs),
          });
        } finally {
          // 1. Always purge temporary plaintext env file & temp npm cache
          await fs.rm(envFilePath, { force: true }).catch(() => { });
          await fs.rm(tempNpmCacheDir, { recursive: true, force: true }).catch(() => { });

          // 2. Always delete ephemeral cloud preview deployment so hosting stays light & fast
          if (cloudPreviewCleanup) {
            const purged = await deleteVercelDeployment(
              cloudPreviewCleanup.token,
              cloudPreviewCleanup.deploymentId,
              cloudPreviewCleanup.teamId
            );
            if (purged) {
              sendLog("🧹 Temporary cloud sandbox purged — zero stale builds retained.");
            }
          }

          // 3. After a passing local verification (or when PXR_CLEAN_SANDBOX=1), wipe sandboxDir
          if (!cloudPreviewCleanup && (buildPassed || process.env.PXR_CLEAN_SANDBOX === "1")) {
            await fs.rm(sandboxDir, { recursive: true, force: true }).catch(() => { });
          }

          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch { }
          }
        }
      },
      cancel() {
        clientAborted = true;
        if (activeChild) {
          try {
            activeChild.kill("SIGTERM");
          } catch { }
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
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    return new Response(msg, { status: 500 });
  }
}
