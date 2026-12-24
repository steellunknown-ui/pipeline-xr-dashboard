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

export async function analyzeErrorWithOpenRouter(
  logs: string,
  fileContent: string,
  filePath: string,
  repoTree: { tree?: Array<{ path: string }> },
  attempt = 1,
  customAiConfig: CustomAIConfig | null = null
): Promise<GeneratedPatch> {
  const trimmedLogs = logs.length > 5000 ? logs.slice(logs.length - 5000) : logs;
  const trimmedFile =
    fileContent.length > 14000 ? fileContent.slice(0, 14000) + "\n/* ...truncated... */" : fileContent;

  const prompt = `You are an expert senior DevOps & TypeScript/Next.js engineer.
A deployment or build verification failed (attempt #${attempt}).

ERROR LOGS:
"""
${trimmedLogs}
"""

BROKEN FILE PATH: ${filePath}

CURRENT FILE CONTENT:
"""
${trimmedFile}
"""

REPO TREE SAMPLE:
${JSON.stringify((repoTree.tree || []).slice(0, 60).map((t) => t.path))}

Your goal is to fix the root cause so \`npm run build\` passes cleanly.
Return ONLY a valid JSON object matching this exact schema:
{
  "type": "CODE_FIX",
  "file": "${filePath}",
  "folder": "string",
  "lineStart": 1,
  "lineEnd": 1,
  "oldCode": "exact verbatim substring from CURRENT FILE CONTENT to replace",
  "newCode": "exact replacement code",
  "reason": "clear 1-2 sentence explanation of root cause and fix",
  "confidence": 85
}

CRITICAL RULES:
- Fix ONLY the actual build/TypeScript/syntax error reported in ERROR LOGS. Do NOT rewrite valid Next.js signatures like \`POST(req: Request)\` or working imports unnecessarily.
- "oldCode" MUST be an exact verbatim substring copied from CURRENT FILE CONTENT so string replacement succeeds cleanly. Never duplicate existing functions or imports.
- If multiple bugs exist in the same file, fix all of them cleanly in one patch.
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
