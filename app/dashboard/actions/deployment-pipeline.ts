"use server";

import { getSupabaseServer } from "@/lib/supabase-server";
import { DeploymentEngine } from "@/lib/deployment-engine";

export async function runDeploymentPipeline(deploymentId: string) {
  const supabase = await getSupabaseServer();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { success: false, error: "Unauthorized" };

    const { data: deployment } = await supabase
      .from("deployments")
      .select("id, vercel_deployment_id, status, user_id")
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (!deployment) {
      return { success: false, error: "Deployment not found" };
    }

    if (deployment.vercel_deployment_id && deployment.status === "building") {
      return { success: true, message: "Deployment is already building on Pipeline XR cluster" };
    }

    await DeploymentEngine.startDeployment(deploymentId);
    return { success: true, message: "Deployment started via unified Pipeline XR engine" };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to run deployment pipeline";
    return { success: false, error: message };
  }
}

export async function getDeploymentLogs(deploymentId: string) {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, error: "Unauthorized" };
    }

    const { data, error } = await supabase
      .from("deployment_logs")
      .select("*")
      .eq("deployment_id", deploymentId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data || [] };
  } catch {
    return { success: false, error: "Failed to fetch deployment logs" };
  }
}
