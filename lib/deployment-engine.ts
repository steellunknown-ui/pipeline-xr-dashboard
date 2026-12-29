import { after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { disableDeploymentProtection } from "@/app/dashboard/actions/vercel-protection";
import { pollForAliasWithRetries } from "@/lib/alias-resolver";
import { decryptSecret } from "@/lib/crypto";
import {
  buildNamespacedVercelSlug,
  deployGithubRepoTarballToVercel,
  deployZipBufferToVercel,
  ensureVercelProject,
  resolveAndEnsureCleanVercelProject,
  syncEnvVarsToVercel,
} from "@/lib/vercel-deploy";
import { downloadProjectZipBuffer, getAdminSupabase } from "@/lib/project-source";

function _unusedDeploymentEngineHeaderGuard() { return null; }

export class DeploymentEngine {
  static async startDeployment(deploymentId: string, _projectSlug?: string): Promise<void> {
    const supabase = getAdminSupabase();

    const { data: deploymentData } = await supabase
      .from("deployments")
      .select("user_id, source, project_id, branch, environment")
      .eq("id", deploymentId)
      .single();

    if (!deploymentData) return;

    const source = deploymentData.source === "zip" ? "zip" : "github";

    await this.runRealDeployment(
      deploymentId,
      deploymentData.user_id,
      deploymentData.project_id,
      source,
      deploymentData.branch,
      deploymentData.environment || "production"
    ).catch((err) => {
      console.error("Deployment failed:", err);
      this.markFailed(deploymentId, deploymentData.user_id, err.message);
    });
  }

  private static async runRealDeployment(
    deploymentId: string,
    userId: string,
    projectId: string,
    source: "github" | "zip",
    deploymentBranch?: string,
    environment = "production"
  ) {
    const supabase = getAdminSupabase();

    const log = async (msg: string, level: "info" | "success" | "error" | "warn" = "info") => {
      await supabase.from("deployment_logs").insert({
        deployment_id: deploymentId,
        user_id: userId,
        message: msg,
        level,
      });
    };

    try {
      await supabase
        .from("deployments")
        .update({ status: "building", started_at: new Date().toISOString() })
        .eq("id", deploymentId);

      await log("🚀 Initiating Pipeline XR build engine...");

      const { data: project, error: projectErr } = await supabase
        .from("projects")
        .select(
          "id, name, source_type, zip_url, github_repo_url, github_repo_full_name, github_default_branch, auto_deploy_branch, vercel_project_id, project_slug"
        )
        .eq("id", projectId)
        .single();

      if (projectErr || !project) {
        throw new Error(projectErr?.message || "Project not found.");
      }

      const vercelToken =
        process.env.PIPELINE_VERCEL_TOKEN ||
        process.env.PIPELINE_XR_VERCEL_TOKEN ||
        process.env.VERCEL_TOKEN ||
        process.env.VERCEL_API_TOKEN;
      if (!vercelToken) {
        throw new Error("Build cluster API credentials are not configured on the server.");
      }
      const teamId = process.env.VERCEL_TEAM_ID || undefined;

      // Prefer clean, readable URL slugs (e.g., pulseboard.vercel.app or pxr-pulseboard.vercel.app)
      // while avoiding collisions with any other Pipeline XR project.
      let namespacedSlug = project.project_slug || "";
      let ensuredProjectId = project.vercel_project_id || null;

      if (!namespacedSlug || !ensuredProjectId) {
        const { data: existingSlugsRows } = await supabase
          .from("projects")
          .select("project_slug")
          .neq("id", projectId)
          .not("project_slug", "is", null);

        const takenSlugs = new Set<string>(
          (existingSlugsRows || [])
            .map((r: { project_slug?: string | null }) => r.project_slug || "")
            .filter(Boolean)
        );

        if (!namespacedSlug) {
          const resolved = await resolveAndEnsureCleanVercelProject({
            vercelToken,
            projectName: project.name,
            userId,
            takenSlugs,
            teamId,
          });
          namespacedSlug = resolved.slug || buildNamespacedVercelSlug(userId, project.name);
          ensuredProjectId = resolved.projectId;
        } else {
          ensuredProjectId = await ensureVercelProject(vercelToken, namespacedSlug, teamId);
        }
      }

      if (
        (ensuredProjectId && ensuredProjectId !== project.vercel_project_id) ||
        (namespacedSlug && namespacedSlug !== project.project_slug)
      ) {
        await supabase
          .from("projects")
          .update({ vercel_project_id: ensuredProjectId, project_slug: namespacedSlug })
          .eq("id", projectId);
      }

      // Sync decrypted environment variables for target environment (plus production fallback)
      const { data: envVars } = await supabase
        .from("environment_variables")
        .select("key, value, environment")
        .eq("project_id", projectId);

      const relevantEnvs = (envVars || []).filter(
        (e) => e.environment === environment || e.environment === "production"
      );

      if (relevantEnvs.length > 0) {
        await log(`⚙️ Syncing ${relevantEnvs.length} encrypted environment variable(s)...`);
        const decryptedEnvs = relevantEnvs.map((e) => ({
          key: e.key,
          value: decryptSecret(e.value),
        }));
        await syncEnvVarsToVercel(vercelToken, namespacedSlug, decryptedEnvs, teamId);
        await log(`✅ Synced environment variables securely.`);
      }

      let deployData: { id: string; url: string | null; projectId: string | null; framework?: string | null };

      if (source === "zip") {
        if (!project.zip_url) {
          throw new Error("Uploaded archive reference is missing for this project.");
        }

        await log("📥 Downloading uploaded project archive from encrypted workspace...");
        const zipBuffer = await downloadProjectZipBuffer(project.zip_url);
        deployData = await deployZipBufferToVercel({
          vercelToken,
          projectSlug: namespacedSlug,
          zipBuffer,
          environment,
          teamId,
          projectName: project.name,
          onProgress: async (m) => log(m),
        });

        if (deployData.framework) {
          await supabase
            .from("projects")
            .update({ framework: deployData.framework })
            .eq("id", projectId);
        }
      } else {
        // Resolve owner & repo from github_repo_full_name or github_repo_url
        let owner = "";
        let repo = "";
        if (project.github_repo_full_name && project.github_repo_full_name.includes("/")) {
          [owner, repo] = project.github_repo_full_name.split("/");
        } else if (project.github_repo_url) {
          const match = project.github_repo_url.match(/github\.com\/([^\/]+)\/([^\/]+?)(?:\.git|\/)?$/i);
          if (match) {
            owner = match[1];
            repo = match[2];
          }
        }

        if (!owner || !repo) {
          throw new Error("Project does not have a valid GitHub repository connected.");
        }

        const branch =
          deploymentBranch || project.auto_deploy_branch || project.github_default_branch || "main";

        // Load user's GitHub OAuth token (decrypted) so private repos deploy seamlessly
        let githubToken: string | null = null;
        const { data: profile } = await supabase
          .from("user_profiles")
          .select("github_access_token")
          .eq("id", userId)
          .maybeSingle();

        if (profile?.github_access_token) {
          githubToken = decryptSecret(profile.github_access_token);
        }
        if (!githubToken) {
          githubToken = process.env.GITHUB_PAT || null;
        }

        await log(`📥 Fetching ${owner}/${repo}@${branch}...`);

        deployData = await deployGithubRepoTarballToVercel({
          vercelToken,
          projectSlug: namespacedSlug,
          owner,
          repo,
          branch,
          githubToken,
          environment,
          teamId,
          onProgress: async (m) => log(m),
        });
      }

      await log(`✅ Build queued! Deployment ID: ${deployData.id}`, "success");

      await supabase
        .from("deployments")
        .update({
          vercel_deployment_id: deployData.id,
          deployment_url: deployData.url,
        })
        .eq("id", deploymentId);

      const finalVercelProjectId = deployData.projectId || ensuredProjectId;
      if (finalVercelProjectId) {
        await supabase
          .from("projects")
          .update({ vercel_project_id: finalVercelProjectId, project_slug: namespacedSlug })
          .eq("id", projectId);
        await disableDeploymentProtection(finalVercelProjectId).catch((e) =>
          console.error("Protection disable error:", e)
        );
      }

      try {
        after(async () => {
          await pollForAliasWithRetries(deploymentId, deployData.id, projectId, vercelToken).catch(
            (e) => console.error("Alias polling error:", e)
          );
        });
      } catch {
        pollForAliasWithRetries(deploymentId, deployData.id, projectId, vercelToken).catch((e) =>
          console.error("Alias polling error:", e)
        );
      }

      await log("📡 Streaming live build logs...");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Deployment failed unexpectedly.";
      await this.markFailed(deploymentId, userId, msg);
    }
  }

  static async markFailed(deploymentId: string, userId: string | null, reason: string): Promise<void> {
    const supabase = getAdminSupabase();
    await supabase
      .from("deployments")
      .update({
        status: "failed",
        error_message: reason,
        completed_at: new Date().toISOString(),
      })
      .eq("id", deploymentId);

    await supabase.from("deployment_logs").insert({
      deployment_id: deploymentId,
      user_id: userId,
      level: "error",
      message: `❌ Deployment failed: ${reason}`,
      created_at: new Date().toISOString(),
    });
  }

  static async simulateFailure(
    deploymentId: string,
    _stage = "installing",
    customError?: string
  ): Promise<void> {
    await this.markFailed(deploymentId, null, customError || "Deployment failed unexpectedly.");
  }
}

export async function initializeDeploymentEngine(): Promise<void> {
  const supabase = getAdminSupabase();
  const { data: queuedDeployments } = await supabase
    .from("deployments")
    .select("id")
    .eq("status", "pending");

  if (queuedDeployments) {
    for (const deployment of queuedDeployments) {
      DeploymentEngine.startDeployment(deployment.id).catch(console.error);
    }
  }
}
