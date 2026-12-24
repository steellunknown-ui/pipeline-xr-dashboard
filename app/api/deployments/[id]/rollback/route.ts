import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { recordAuditEvent, AuditMessages } from "@/lib/audit-log";
import { DeploymentEngine } from "@/lib/deployment-engine";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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
    const { confirm } = body as { confirm?: boolean };

    // Fetch current deployment (ownership verified)
    const { data: currentDeployment, error: currentError } = await supabase
      .from("deployments")
      .select("*, projects!inner(user_id, name)")
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (currentError || !currentDeployment) {
      return NextResponse.json({ success: false, error: "Deployment not found" }, { status: 404 });
    }

    // Fetch last successful deployment of same project ('success' or legacy 'completed')
    const { data: successfulDeployment, error: successError } = await supabase
      .from("deployments")
      .select("*")
      .eq("project_id", currentDeployment.project_id)
      .eq("user_id", user.id)
      .in("status", ["success", "completed"])
      .neq("id", deploymentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (successError || !successfulDeployment) {
      return NextResponse.json({
        success: false,
        error: "No previous successful deployment available for rollback",
      });
    }

    const reason = `Rolling back from failed deployment to last green version (${
      successfulDeployment.commit_sha ? successfulDeployment.commit_sha.slice(0, 7) : successfulDeployment.branch
    })`;

    if (!confirm) {
      return NextResponse.json({
        success: true,
        rollback_to: {
          deployment_id: successfulDeployment.id,
          commit_sha: successfulDeployment.commit_sha || successfulDeployment.id.slice(0, 7),
          source: successfulDeployment.source || "github",
          created_at: successfulDeployment.created_at,
          deployment_url: successfulDeployment.alias_url || successfulDeployment.deployment_url,
        },
        reason,
      });
    }

    // Create new deployment using verified schema columns
    const { data: rollbackDeployment, error: rollbackError } = await supabase
      .from("deployments")
      .insert({
        project_id: currentDeployment.project_id,
        user_id: user.id,
        source: successfulDeployment.source || "github",
        commit_sha: successfulDeployment.commit_sha || null,
        commit_message: `rollback: restored from ${successfulDeployment.id.slice(0, 8)}`,
        branch: successfulDeployment.branch || "main",
        environment: currentDeployment.environment || "production",
        status: "pending",
        started_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (rollbackError || !rollbackDeployment) {
      return NextResponse.json({
        success: false,
        error: rollbackError?.message || "Failed to create rollback deployment",
      });
    }

    await supabase.from("deployment_logs").insert({
      deployment_id: rollbackDeployment.id,
      user_id: user.id,
      message: `⏪ Rollback initiated to ${successfulDeployment.branch} (${
        successfulDeployment.commit_sha?.slice(0, 7) || successfulDeployment.id.slice(0, 8)
      })`,
      level: "info",
    });

    recordAuditEvent({
      eventType: "ROLLBACK_TRIGGERED",
      deploymentId: rollbackDeployment.id,
      projectId: currentDeployment.project_id,
      actorType: "user",
      actorUserId: user.id,
      actorLabel: "Manual rollback",
      message: AuditMessages.rollbackTriggered(successfulDeployment.id),
    });

    // Launch real deployment via unified DeploymentEngine
    DeploymentEngine.startDeployment(rollbackDeployment.id).catch(console.error);

    return NextResponse.json({
      success: true,
      deployment: {
        id: rollbackDeployment.id,
        status: "pending",
        rollback_from: deploymentId,
        reason,
      },
    });
  } catch (error) {
    console.error("Rollback error:", error);
    return NextResponse.json({
      success: false,
      error: "Failed to process rollback",
    });
  }
}
