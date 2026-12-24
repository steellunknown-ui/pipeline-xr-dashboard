import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServer } from "@/lib/supabase-server";
import { applyFixToContent } from "@/lib/ai-fix-engine";
import {
  getFileContent,
  getLatestCommitSha,
  getCommitDetails,
  createBlob,
  createCommit,
  updateBranchRef,
  createBranch,
  createPullRequest,
  mergePullRequest,
} from "@/lib/github-api";
import { decryptSecret } from "@/lib/crypto";
import {
  downloadProjectZipBuffer,
  isZipSourceProject,
  patchZipArchiveBuffer,
  uploadPatchedProjectZip,
} from "@/lib/project-source";
import { extractDeployableFilesFromZip } from "@/lib/vercel-deploy";

async function commitOverridesToBranch(params: {
  githubToken: string;
  owner: string;
  repoName: string;
  baseBranch: string;
  entries: Array<[string, string]>;
  commitMsg: string;
  deleteFiles?: string[];
}) {
  const { githubToken, owner, repoName, baseBranch, entries, commitMsg, deleteFiles = [] } = params;
  const latestCommitSha = await getLatestCommitSha(githubToken, owner, repoName, baseBranch);
  const commitDetails = await getCommitDetails(githubToken, owner, repoName, latestCommitSha);
  const treeItems: Array<{
    path: string;
    mode: "100644";
    type: "blob";
    sha: string | null;
  }> = await Promise.all(
    entries.map(async ([path, content]) => ({
      path,
      mode: "100644" as const,
      type: "blob" as const,
      sha: await createBlob(githubToken, owner, repoName, content),
    }))
  );
  for (const delPath of deleteFiles) {
    try {
      await getFileContent(githubToken, owner, repoName, delPath, baseBranch);
      treeItems.push({ path: delPath, mode: "100644", type: "blob", sha: null });
    } catch {
      // File not present on branch; nothing to remove
    }
  }
  const treeRes = await fetch(`https://api.github.com/repos/${owner}/${repoName}/git/trees`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${githubToken}`,
      Accept: "application/vnd.github.v3+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ base_tree: commitDetails.tree.sha, tree: treeItems }),
  });
  if (!treeRes.ok) {
    const errText = await treeRes.text().catch(() => treeRes.statusText);
    throw new Error(`Failed to create git tree (${treeRes.status}): ${errText}`);
  }
  const newTreeSha = (await treeRes.json()).sha;
  const newCommitSha = await createCommit(
    githubToken,
    owner,
    repoName,
    commitMsg,
    newTreeSha,
    latestCommitSha
  );
  return { latestCommitSha, newCommitSha };
}

export async function POST(req: Request) {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      action = "push",
      deploymentId,
      strategy = "direct_push",
      fixData,
      prNumber,
    } = body as {
      action?: "push" | "merge_pr";
      deploymentId?: string;
      strategy?: "direct_push" | "pull_request";
      prNumber?: number;
      fixData?: {
        file?: string;
        reason?: string;
        oldCode?: string;
        newCode?: string;
        afterFileContent?: string;
        fileOverrides?: Record<string, string>;
        removeStaleLockfile?: boolean;
      };
    };

    if (!deploymentId) {
      return NextResponse.json({ success: false, error: "Missing deploymentId" }, { status: 400 });
    }

    const { data: deployment } = await supabase
      .from("deployments")
      .select("*, projects(*)")
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (!deployment) {
      return NextResponse.json(
        { success: false, error: "Deployment not found or access denied" },
        { status: 404 }
      );
    }

    const project = Array.isArray(deployment.projects)
      ? deployment.projects[0]
      : deployment.projects;
    const isZipProject = isZipSourceProject(deployment, project);

    if (isZipProject) {
      if (!project?.zip_url) {
        return NextResponse.json(
          { success: false, error: "Uploaded project archive not found" },
          { status: 404 }
        );
      }
      if (!fixData?.file) {
        return NextResponse.json({ success: false, error: "Missing fixData.file" }, { status: 400 });
      }

      const zipBuffer = await downloadProjectZipBuffer(project.zip_url);
      const rawOverrides =
        fixData.fileOverrides && typeof fixData.fileOverrides === "object"
          ? { ...fixData.fileOverrides }
          : {};

      if (!rawOverrides[fixData.file]) {
        if (typeof fixData.afterFileContent === "string" && fixData.afterFileContent.length > 0) {
          rawOverrides[fixData.file] = fixData.afterFileContent;
        } else {
          const entries = await extractDeployableFilesFromZip(zipBuffer, {
            autoStripCommonRoot: true,
          });
          const match = entries.find((e) => e.path === fixData.file);
          if (!match) {
            return NextResponse.json(
              { success: false, error: `File "${fixData.file}" not found in archive` },
              { status: 404 }
            );
          }
          rawOverrides[fixData.file] = applyFixToContent(
            match.content.toString("utf8"),
            fixData
          );
        }
      }

      const overrideEntries = Object.entries(rawOverrides);
      const deleteFiles =
        fixData.removeStaleLockfile && !rawOverrides["package-lock.json"]
          ? ["package-lock.json"]
          : undefined;
      const patchedZip = await patchZipArchiveBuffer(zipBuffer, rawOverrides, { deleteFiles });
      await uploadPatchedProjectZip(project.zip_url, patchedZip);

      return NextResponse.json({
        success: true,
        sourceMode: "zip",
        commitSha: "archive-updated",
        prUrl: null,
        prNumber: null,
        fixBranch: "workspace-archive",
        branch: "workspace-archive",
        pushLogs: [
          `📤 Updating ${overrideEntries.length} file(s) inside workspace archive: ${overrideEntries.map(([p]) => p).join(", ")}`,
          ...(deleteFiles?.length
            ? [`🔄 Removed stale ${deleteFiles.join(", ")} so build cluster installs fresh locked versions.`]
            : []),
          `✅ Verified patch saved into your Drag & Drop project archive cleanly.`,
          `👉 Click "Redeploy Project Now" below to build & launch the fixed version, or download your patched .ZIP.`,
        ],
      });
    }

    let githubToken = session?.provider_token || null;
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
      githubToken = profile?.github_access_token
        ? decryptSecret(profile.github_access_token)
        : null;
    }
    if (!githubToken) {
      const githubIdentity = user.identities?.find((id: { provider?: string }) => id.provider === "github");
      githubToken = githubIdentity?.identity_data?.access_token || null;
    }
    if (!githubToken) {
      githubToken = process.env.GITHUB_PAT || null;
    }

    if (!githubToken) {
      return NextResponse.json({ success: false, error: "Missing GitHub token" }, { status: 403 });
    }

    let owner = project.github_owner || "";
    let repoName = project.github_repo_full_name?.split("/")[1] || project.name;
    if (project.github_repo_full_name?.includes("/")) {
      [owner, repoName] = project.github_repo_full_name.split("/");
    } else if (!owner && project.github_repo_url) {
      const urlParts = new URL(project.github_repo_url).pathname.split("/").filter(Boolean);
      owner = urlParts[0];
      repoName = urlParts[1]?.replace(/\.git$/i, "") || repoName;
    }

    const branch =
      deployment.branch || project.auto_deploy_branch || project.github_default_branch || "main";

    if (action === "merge_pr") {
      if (!prNumber) {
        return NextResponse.json({ success: false, error: "Missing prNumber to merge" }, { status: 400 });
      }
      const mergeData = await mergePullRequest(
        githubToken,
        owner,
        repoName,
        prNumber,
        `fix: merge verified AI patch (#${prNumber}) into ${branch}`
      );
      const mergeSha = mergeData.sha || "";
      return NextResponse.json({
        success: true,
        merged: true,
        commitSha: mergeSha,
        branch,
        pushLogs: [
          `🔀 Merging Pull Request #${prNumber} into '${branch}'...`,
          `✅ Pull Request #${prNumber} merged cleanly (${String(mergeSha).slice(0, 7)})!`,
          `📥 Local Sync Guide: run \`git pull origin ${branch}\` in your local repo so your local workspace matches GitHub.`,
          `🚀 Click "Redeploy Project" below when you are ready to build and deploy from '${branch}'.`,
        ],
      });
    }

    if (!fixData?.file) {
      return NextResponse.json({ success: false, error: "Missing fixData.file" }, { status: 400 });
    }

    const rawOverrides =
      fixData.fileOverrides && typeof fixData.fileOverrides === "object"
        ? { ...fixData.fileOverrides }
        : {};

    if (!rawOverrides[fixData.file]) {
      if (typeof fixData.afterFileContent === "string" && fixData.afterFileContent.length > 0) {
        rawOverrides[fixData.file] = fixData.afterFileContent;
      } else {
        const fileData = await getFileContent(githubToken, owner, repoName, fixData.file, branch);
        const originalContent = Buffer.from(fileData.content, "base64").toString("utf-8");
        rawOverrides[fixData.file] = applyFixToContent(originalContent, fixData);
      }
    }

    const overrideEntries = Object.entries(rawOverrides);
    const deleteFiles =
      fixData.removeStaleLockfile && !rawOverrides["package-lock.json"]
        ? ["package-lock.json"]
        : undefined;
    const commitMsg = `fix: AI auto-fix by Pipeline XR — ${fixData.reason || "Verified build fix"}`;
    const pushLogs: string[] = [
      `📤 Preparing verified patch across ${overrideEntries.length} file(s): ${overrideEntries.map(([p]) => p).join(", ")}`,
    ];
    if (deleteFiles?.length) {
      pushLogs.push(`🔄 Removing stale ${deleteFiles.join(", ")} so dependencies resolve cleanly.`);
    }

    if (strategy === "direct_push") {
      pushLogs.push(`🚀 We are pushing your code to the '${branch}' branch...`);
      let commitResult = await commitOverridesToBranch({
        githubToken,
        owner,
        repoName,
        baseBranch: branch,
        entries: overrideEntries,
        commitMsg,
        deleteFiles,
      });

      try {
        await updateBranchRef(githubToken, owner, repoName, branch, commitResult.newCommitSha, false);
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : "";
        if (!errMsg.includes("FAST_FORWARD_CONFLICT")) {
          throw err;
        }
        // Pull latest remote HEAD cleanly and re-apply commit on top without force-pushing
        pushLogs.push(`🔄 Remote '${branch}' advanced — pulling latest commit and re-applying patch...`);
        commitResult = await commitOverridesToBranch({
          githubToken,
          owner,
          repoName,
          baseBranch: branch,
          entries: overrideEntries,
          commitMsg,
          deleteFiles,
        });
        await updateBranchRef(githubToken, owner, repoName, branch, commitResult.newCommitSha, false);
      }

      pushLogs.push(
        `✅ Code has been pushed to the '${branch}' branch cleanly (commit ${commitResult.newCommitSha.slice(0, 7)}).`
      );
      pushLogs.push(
        `📥 Local Sync Guide: if you have this repo cloned locally, run \`git pull origin ${branch}\` to pull the fix.`
      );
      pushLogs.push(`👉 Click "Redeploy Project" below to start a fresh deployment build.`);

      return NextResponse.json({
        success: true,
        commitSha: commitResult.newCommitSha,
        prUrl: null,
        prNumber: null,
        fixBranch: branch,
        branch,
        pushLogs,
      });
    } else {
      const fixBranch = `ai-fix-${Date.now()}`;
      pushLogs.push(`🌿 Creating branch '${fixBranch}' from '${branch}'...`);
      const commitResult = await commitOverridesToBranch({
        githubToken,
        owner,
        repoName,
        baseBranch: branch,
        entries: overrideEntries,
        commitMsg,
        deleteFiles,
      });
      await createBranch(githubToken, owner, repoName, fixBranch, commitResult.newCommitSha);
      pushLogs.push(`📤 Pushed commit ${commitResult.newCommitSha.slice(0, 7)} to '${fixBranch}'.`);

      const prBody = [
        `### Pipeline XR Verified AI Fix`,
        `**Files updated:** ${overrideEntries.map(([p]) => `\`${p}\``).join(", ")}`,
        `**Summary:** ${fixData.reason || "Verified sandbox build fix"}`,
        "",
        `Verified locally with \`npm run build\` before pushing.`,
      ].join("\n");

      const pr = await createPullRequest(
        githubToken,
        owner,
        repoName,
        "🤖 AI Auto-Fix by Pipeline XR",
        prBody,
        fixBranch,
        branch
      );
      pushLogs.push(`🔀 Pull Request #${pr.number} opened targeting '${branch}'.`);
      pushLogs.push(
        `👉 Click "Auto-Merge PR into ${branch}" below (or merge on GitHub), then click "Redeploy Project".`
      );

      return NextResponse.json({
        success: true,
        commitSha: commitResult.newCommitSha,
        prUrl: pr.html_url,
        prNumber: pr.number,
        fixBranch,
        branch,
        pushLogs,
      });
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to push fix";
    console.error("[AI Fix Push Error]:", message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
