import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { recordAuditEvent, AuditMessages } from "@/lib/audit-log";
import { DeploymentEngine } from "@/lib/deployment-engine";

export const maxDuration = 60;

export async function POST(
  request: NextRequest,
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

    const body = await request.json().catch(() => ({}));
    const { confirm, mode, targetDeploymentId } = body as {
      confirm?: boolean;
      mode?: "self" | "previous";
      targetDeploymentId?: string;
    };

    // Fetch clicked deployment (ownership verified)
    const { data: clickedDeployment, error: currentError } = await supabase
      .from("deployments")
      .select("*, projects!inner(user_id, name)")
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (currentError || !clickedDeployment) {
      return NextResponse.json(
        { success: false, error: "Deployment not found" },
        { status: 404 }
      );
    }

    const projectName = Array.isArray(clickedDeployment.projects)
      ? clickedDeployment.projects[0]?.name
      : clickedDeployment.projects?.name;

    // Fetch latest deployment for the project (for Current vs Target display)
    const { data: latestDeployment } = await supabase
      .from("deployments")
      .select("id, status, branch, commit_sha, source, created_at, alias_url, deployment_url")
      .eq("project_id", clickedDeployment.project_id)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Determine target green version
    let targetDeployment = null;
    if (targetDeploymentId) {
      const { data } = await supabase
        .from("deployments")
        .select("*")
        .eq("id", targetDeploymentId)
        .eq("project_id", clickedDeployment.project_id)
        .eq("user_id", user.id)
        .in("status", ["success", "completed"])
        .maybeSingle();
      targetDeployment = data;
    } else if (
      mode === "self" &&
      (clickedDeployment.status === "success" || clickedDeployment.status === "completed")
    ) {
      targetDeployment = clickedDeployment;
    } else {
      const { data } = await supabase
        .from("deployments")
        .select("*")
        .eq("project_id", clickedDeployment.project_id)
        .eq("user_id", user.id)
        .in("status", ["success", "completed"])
        .neq("id", deploymentId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      targetDeployment = data;
    }

    if (!targetDeployment) {
      return NextResponse.json(
        {
          success: false,
          error: "No previous working deployment is available to roll back to yet.",
        },
        { status: 404 }
      );
    }

    const targetLabel = targetDeployment.commit_sha
      ? targetDeployment.commit_sha.slice(0, 7)
      : targetDeployment.branch || "main";

    const reason =
      clickedDeployment.status === "failed"
        ? `Restore last working version (${targetLabel}) after failed deployment`
        : `Restore verified version (${targetLabel}) from ${new Date(
            targetDeployment.created_at
          ).toLocaleString()}`;

    if (!confirm) {
      return NextResponse.json({
        success: true,
        project_name: projectName || "Project",
        current_deployment: latestDeployment
          ? {
              deployment_id: latestDeployment.id,
              status: latestDeployment.status,
              branch: latestDeployment.branch || "main",
              commit_sha:
                latestDeployment.commit_sha || latestDeployment.id.slice(0, 7),
              source: latestDeployment.source || "github",
              created_at: latestDeployment.created_at,
              deployment_url:
                latestDeployment.alias_url || latestDeployment.deployment_url,
            }
          : null,
        rollback_to: {
          deployment_id: targetDeployment.id,
          status: targetDeployment.status,
          branch: targetDeployment.branch || "main",
          commit_sha:
            targetDeployment.commit_sha || targetDeployment.id.slice(0, 7),
          source: targetDeployment.source || "github",
          created_at: targetDeployment.created_at,
          deployment_url:
            targetDeployment.alias_url || targetDeployment.deployment_url,
        },
        reason,
      });
    }

    // Create new deployment row restoring the selected green configuration
    const { data: rollbackDeployment, error: rollbackError } = await supabase
      .from("deployments")
      .insert({
        project_id: clickedDeployment.project_id,
        user_id: user.id,
        source: targetDeployment.source || "github",
        commit_sha: targetDeployment.commit_sha || null,
        commit_message: `rollback: restored ${targetLabel} (${targetDeployment.id.slice(0, 8)})`,
        branch: targetDeployment.branch || "main",
        environment: clickedDeployment.environment || "production",
        status: "pending",
        started_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (rollbackError || !rollbackDeployment) {
      return NextResponse.json(
        {
          success: false,
          error: rollbackError?.message || "Failed to create rollback deployment",
        },
        { status: 500 }
      );
    }

    await supabase.from("deployment_logs").insert({
      deployment_id: rollbackDeployment.id,
      user_id: user.id,
      message: `⏪ Rollback initiated — restoring ${targetDeployment.branch || "main"} (${targetLabel}) from ${new Date(
        targetDeployment.created_at
      ).toLocaleString()}`,
      level: "info",
    });

    recordAuditEvent({
      eventType: "ROLLBACK_TRIGGERED",
      deploymentId: rollbackDeployment.id,
      projectId: clickedDeployment.project_id,
      actorType: "user",
      actorUserId: user.id,
      actorLabel: "Manual rollback",
      message: AuditMessages.rollbackTriggered(targetDeployment.id),
    });

    await DeploymentEngine.startDeployment(rollbackDeployment.id);

    return NextResponse.json({
      success: true,
      deployment: {
        id: rollbackDeployment.id,
        status: "pending",
        rollback_from: deploymentId,
        restored_from: targetDeployment.id,
        reason,
      },
    });
  } catch (error) {
    console.error("Rollback error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to process rollback" },
      { status: 500 }
    );
  }
}
