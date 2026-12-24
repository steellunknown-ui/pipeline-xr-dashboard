import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: deploymentId } = await params;
    const supabase = await getSupabaseServer();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { data: deployment, error: fetchError } = await supabase
      .from("deployments")
      .select("id, status, vercel_deployment_id, user_id")
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !deployment) {
      return NextResponse.json({ success: false, error: "Deployment not found" }, { status: 404 });
    }

    if (!["pending", "building", "queued"].includes(deployment.status)) {
      return NextResponse.json({
        success: false,
        error: `Cannot cancel a deployment that is already ${deployment.status}`,
      });
    }

    // Cancel active build on Vercel if it has already been queued there
    const vercelToken = process.env.PIPELINE_VERCEL_TOKEN || process.env.PIPELINE_XR_VERCEL_TOKEN;
    if (deployment.vercel_deployment_id && vercelToken) {
      const teamQ = process.env.VERCEL_TEAM_ID
        ? `?teamId=${encodeURIComponent(process.env.VERCEL_TEAM_ID)}`
        : "";
      await fetch(
        `https://api.vercel.com/v12/deployments/${deployment.vercel_deployment_id}/cancel${teamQ}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${vercelToken}` },
        }
      ).catch((e) => console.warn("Vercel cancel warning:", e));
    }

    await supabase
      .from("deployments")
      .update({
        status: "cancelled",
        completed_at: new Date().toISOString(),
        error_message: "Cancelled by user",
      })
      .eq("id", deploymentId);

    await supabase.from("deployment_logs").insert({
      deployment_id: deploymentId,
      user_id: user.id,
      message: "⚠️ Build cancelled by user.",
      level: "warn",
    });

    return NextResponse.json({ success: true, status: "cancelled" });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Cancel failed" },
      { status: 500 }
    );
  }
}
