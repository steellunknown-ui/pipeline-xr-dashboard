import { fixAI, type CustomAIConfig } from './ai-client';
import { applyFixToContent } from './patch-utils';
import {
  getLatestCommitSha,
  getCommitDetails,
  createBlob,
  createTree,
  createCommit,
  updateBranchRef,
  createBranch,
  createPullRequest,
} from './github-api';

export type FixStrategy = 'direct_push' | 'pull_request';

export interface GeneratedPatch {
  type: string;
  file: string;
  folder: string;
  lineStart: number;
  lineEnd: number;
  oldCode: string;
  newCode: string;
  reason: string;
  confidence: number;
}

export interface RelatedFileContext {
  path: string;
  content: string;
}

/**
 * Deterministically extract the broken source file path (and optional line number)
 * directly from compiler/build logs in <1ms without burning an extra LLM call.
 */
export function extractErrorFileFromLogs(
  logs: string,
  treeFiles: string[]
): { filePath: string | null; line?: number } {
  if (!logs || treeFiles.length === 0) return { filePath: null };

  const patterns: RegExp[] = [
    // Next.js / Turbopack / ESLint: ./src/app/api/tasks/route.ts:24:11
    /(?:\.\/)?((?:src|app|pages|lib|components|server|api|routes|pkg|cmd|internal)\/[^\s:'"()[\]]+\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts|css|json|py|go|rb|rs)):(\d+)/gi,
    // TypeScript tsc: src/app/api/tasks/route.ts(24,11): error TS2322
    /(?:\.\/)?([^\s:'"()[\]]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rb|rs))\((\d+),\d+\):\s*error/gi,
    // Python traceback: File "/app/main.py", line 14
    /File\s+["'](?:\.\/|\/[^"']*?\/)?([^"']+\.py)["'],\s+line\s+(\d+)/gi,
    // Rust: --> src/main.rs:12:5
    /-->\s+([^\s:']+\.rs):(\d+)/gi,
    // Generic relative path with line number
    /(?:\.\/)?([a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.\-[\]]+)+\.(?:ts|tsx|js|jsx|mjs|cjs|css|json|py|go|rb|rs)):(\d+)/g,
  ];

  const normalizedTree = new Map<string, string>();
  for (const tf of treeFiles) {
    normalizedTree.set(tf.replace(/\\/g, "/").replace(/^\.\//, ""), tf);
  }

  for (const regex of patterns) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(logs)) !== null) {
      const candidate = m[1].replace(/\\/g, "/").replace(/^\.\//, "");
      if (candidate.includes("node_modules/") || candidate.includes(".next/")) continue;
      const line = m[2] ? Number(m[2]) : undefined;
      if (normalizedTree.has(candidate)) {
        return { filePath: normalizedTree.get(candidate)!, line };
      }
      const suffixMatch = treeFiles.find(
        (tf) => tf === candidate || tf.endsWith(`/${candidate}`)
      );
      if (suffixMatch) {
        return { filePath: suffixMatch, line };
      }
    }
  }

  return { filePath: null };
}

/**
 * Resolve small local imported files (`@/...` or `./...` / `../...`) so the AI sees
 * exact exported types, interfaces, and helper signatures on Attempt #1.
 */
export function extractLocalImportPaths(
  fileContent: string,
  currentFilePath: string,
  treeFiles: string[],
  maxFiles = 3
): string[] {
  const importRegex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
  const specifiers: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(fileContent)) !== null) {
    const spec = match[1];
    if (spec.startsWith("@/") || spec.startsWith("./") || spec.startsWith("../")) {
      specifiers.push(spec);
    }
  }

  const dirParts = currentFilePath.replace(/\\/g, "/").split("/").slice(0, -1);
  const exts = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", "/index.ts", "/index.tsx", "/index.js"];
  const resolved = new Set<string>();

  for (const spec of specifiers) {
    if (resolved.size >= maxFiles) break;

    const candidates: string[] = [];
    if (spec.startsWith("@/")) {
      const rel = spec.slice(2);
      candidates.push(`src/${rel}`, rel);
    } else {
      const parts = [...dirParts];
      for (const seg of spec.split("/")) {
        if (!seg || seg === ".") continue;
        if (seg === "..") parts.pop();
        else parts.push(seg);
      }
      candidates.push(parts.join("/"));
    }

    for (const base of candidates) {
      let found: string | undefined;
      for (const ext of exts) {
        const full = `${base}${ext}`;
        if (full !== currentFilePath && treeFiles.includes(full)) {
          found = full;
          break;
        }
      }
      if (found) {
        resolved.add(found);
        break;
      }
    }
  }

  return Array.from(resolved);
}

function addLineNumbers(content: string): string {
  return content
    .split(/\r?\n/)
    .map((line, idx) => `${String(idx + 1).padStart(3, " ")} | ${line}`)
    .join("\n");
}

export async function analyzeErrorWithOpenRouter(
  logs: string,
  fileContent: string,
  filePath: string,
  repoTree: { tree?: Array<{ path: string }> },
  attempt = 1,
  customAiConfig: CustomAIConfig | null = null,
  options?: {
    relatedFiles?: RelatedFileContext[];
    previousBuildLogs?: string;
    targetLine?: number;
  }
): Promise<GeneratedPatch> {
  const trimmedLogs = logs.length > 5000 ? logs.slice(logs.length - 5000) : logs;
  const trimmedFile =
    fileContent.length > 14000 ? fileContent.slice(0, 14000) + "\n/* ...truncated... */" : fileContent;

  const relatedSection =
    options?.relatedFiles && options.relatedFiles.length > 0
      ? `\nIMPORTED LOCAL CONTEXT (READ-ONLY — use these exact types/exports):\n${options.relatedFiles
          .map((rf) => `--- ${rf.path} ---\n${rf.content.slice(0, 2200)}`)
          .join("\n\n")}\n`
      : "";

  const retrySection =
    attempt > 1 && options?.previousBuildLogs
      ? `\nPREVIOUS VERIFICATION FAILURE (do NOT repeat the same broken fix):\n"""\n${options.previousBuildLogs.slice(
          -2200
        )}\n"""\n`
      : "";

  const lineHint = options?.targetLine ? ` (reported near line ${options.targetLine})` : "";

  const prompt = `You are an expert senior DevOps & TypeScript/Next.js engineer.
A deployment or build verification failed (attempt #${attempt}). Fix it cleanly in ONE shot.

ERROR LOGS:
"""
${trimmedLogs}
"""
${retrySection}
BROKEN FILE PATH: ${filePath}${lineHint}

CURRENT FILE CONTENT (numbered for reference — DO NOT include line number prefixes like " 24 | " in oldCode/newCode):
"""
${addLineNumbers(trimmedFile)}
"""
${relatedSection}
REPO TREE SAMPLE:
${JSON.stringify((repoTree.tree || []).slice(0, 60).map((t) => t.path))}

Your goal is to fix the root cause so \`npm run build\` passes cleanly on the very first verification.
Return ONLY a valid JSON object matching this exact schema:
{
  "type": "CODE_FIX",
  "file": "${filePath}",
  "folder": "string",
  "lineStart": 1,
  "lineEnd": 1,
  "oldCode": "exact verbatim substring from the original file (WITHOUT line number prefixes)",
  "newCode": "exact replacement code (WITHOUT line number prefixes)",
  "reason": "clear 1-2 sentence explanation of root cause and fix",
  "confidence": 92
}

CRITICAL RULES:
- Fix ONLY the actual build/TypeScript/syntax error reported in ERROR LOGS. Do NOT rewrite valid Next.js signatures like \`POST(req: Request)\` or working imports unnecessarily.
- Always use the EXACT imported types/interfaces shown in IMPORTED LOCAL CONTEXT (never downgrade typed values to \`any\` or wrong primitives unless required).
- "oldCode" MUST be an exact verbatim substring copied from CURRENT FILE CONTENT (without the \`  N | \` prefix) so string replacement succeeds cleanly. Never duplicate existing functions or imports.
- If multiple bugs exist in the same file, fix ALL of them cleanly in one patch.
- Do not include markdown fences or extra text outside the JSON.`;

  try {
    const response = await fixAI(
      [
        {
          role: "system",
          content:
            "You are an autonomous AI build-repair engineer. Always reply with pure valid JSON matching the requested schema.",
        },
        { role: "user", content: prompt },
      ],
      { jsonMode: true, temperature: 0.1, customAiConfig }
    );

    const cleaned = response
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const parsed = JSON.parse(cleaned) as GeneratedPatch;

    return {
      type: parsed.type || "CODE_FIX",
      file: parsed.file || filePath,
      folder: parsed.folder || filePath.split("/").slice(0, -1).join("/") || ".",
      lineStart: Number(parsed.lineStart) || 1,
      lineEnd: Number(parsed.lineEnd) || 1,
      oldCode: String(parsed.oldCode ?? ""),
      newCode: String(parsed.newCode ?? ""),
      reason: String(parsed.reason || "Fixed build error detected in deployment logs."),
      confidence: Math.min(100, Math.max(0, Number(parsed.confidence) || 75)),
    };
  } catch (err) {
    console.error("[AI Fix Engine] Analysis failed:", err);
    throw new Error(
      err instanceof Error ? err.message : "Failed to generate code fix from AI model."
    );
  }
}

export { applyFixToContent };

export async function pushFixToGithub(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  newContent: string,
  reason: string,
  strategy: FixStrategy,
  originalDiff: Partial<GeneratedPatch> | null = null
) {
  const latestCommitSha = await getLatestCommitSha(token, owner, repo, branch);
  const commitDetails = await getCommitDetails(token, owner, repo, latestCommitSha);
  const currentTreeSha = commitDetails.tree.sha;

  const newBlobSha = await createBlob(token, owner, repo, newContent);
  const newTreeSha = await createTree(token, owner, repo, currentTreeSha, filePath, newBlobSha);

  const commitMessage = `fix: AI auto-fix by Pipeline XR — ${reason}`;
  const newCommitSha = await createCommit(
    token,
    owner,
    repo,
    commitMessage,
    newTreeSha,
    latestCommitSha
  );

  if (strategy === "direct_push") {
    await updateBranchRef(token, owner, repo, branch, newCommitSha);
    return { newCommitSha, prUrl: null, fixBranch: branch };
  } else {
    const timestamp = Date.now();
    const fixBranch = `ai-fix-${timestamp}`;
    await createBranch(token, owner, repo, fixBranch, newCommitSha);

    const body = `**File:** \`${filePath}\`\n**Lines:** ${originalDiff?.lineStart || "?"}–${originalDiff?.lineEnd || "?"}\n**Reason:** ${reason}\n\n**Before:**\n\`\`\`\n${originalDiff?.oldCode || "..."}\n\`\`\`\n\n**After:**\n\`\`\`\n${originalDiff?.newCode || "..."}\n\`\`\``;

    const prResponse = await createPullRequest(
      token,
      owner,
      repo,
      "🤖 AI Auto-Fix by Pipeline XR",
      body,
      fixBranch,
      branch
    );

    return { newCommitSha, prUrl: prResponse.html_url, fixBranch };
  }
}
