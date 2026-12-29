import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { recordAuditEvent, AuditMessages } from "@/lib/audit-log";
import { DeploymentEngine } from "@/lib/deployment-engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: deploymentId } = await params;
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { data: deployment, error: deploymentError } = await supabase
      .from("deployments")
      .select("id, status, project_id")
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (deploymentError || !deployment) {
      return NextResponse.json({ success: false, error: "Deployment not found" }, { status: 404 });
    }

    const status = deployment.status;

    if (status === "success") {
      return NextResponse.json({
        success: true,
        message: "Deployment is frozen. Create a new deployment to proceed.",
        deploymentId,
      });
    }

    if (status === "building") {
      return NextResponse.json({
        success: true,
        message: "Build already in progress",
        deploymentId,
      });
    }

    if (status === "cancelled") {
      return NextResponse.json({
        success: false,
        error: "Deployment was cancelled. Create a new deployment to retry.",
      });
    }

    if (!["pending", "failed"].includes(status)) {
      return NextResponse.json({
        success: false,
        error: `Cannot build deployment in ${status} status`,
      });
    }

    // Scope active-build lock strictly to this user
    const { data: activeBuilds } = await supabase
      .from("deployments")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "building")
      .neq("id", deploymentId)
      .limit(1);

    if (activeBuilds && activeBuilds.length > 0) {
      return NextResponse.json({
        success: true,
        queued: false,
        message: "Another build is in progress",
        activeBuild: activeBuilds[0].id,
      });
    }

    await DeploymentEngine.startDeployment(deploymentId);

    recordAuditEvent({
      eventType: "BUILD_STARTED",
      deploymentId,
      projectId: deployment.project_id,
      actorType: "user",
      actorUserId: user.id,
      actorLabel: "Manual action",
      message: AuditMessages.buildStarted(),
    });

    return NextResponse.json({
      success: true,
      message: "Build started",
      deploymentId,
    });
  } catch (error) {
    console.error("Build trigger error:", error);
    return NextResponse.json({ success: false, error: "Failed to start build" }, { status: 500 });
  }
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: deploymentId } = await params;
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { data: deployment, error: deploymentError } = await supabase
      .from("deployments")
      .select("id, status, error_message, started_at, completed_at")
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (deploymentError || !deployment) {
      return NextResponse.json({ success: false, error: "Deployment not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      deployment: {
        id: deployment.id,
        status: deployment.status,
        error_message: deployment.error_message,
        started_at: deployment.started_at,
        completed_at: deployment.completed_at,
        is_active: deployment.status === "building",
      },
    });
  } catch (error) {
    console.error("Build status error:", error);
    return NextResponse.json({ success: false, error: "Failed to get build status" }, { status: 500 });
  }
}
