import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

interface TimelineStage {
  key: string;
  name: string;
  status: "completed" | "active" | "failed" | "pending";
  detail?: string;
  timestamp?: string | null;
  durationSeconds?: number | null;
}

function findLogTime(
  logs: Array<{ message: string; created_at: string }>,
  pattern: RegExp
): { message: string; created_at: string } | null {
  return logs.find((l) => pattern.test(l.message)) || null;
}

function secondsBetween(start?: string | null, end?: string | null): number | null {
  if (!start || !end) return null;
  const diff = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000);
  return diff >= 0 ? diff : null;
}

export async function GET(
  _request: NextRequest,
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

    const { data: deployment, error } = await supabase
      .from("deployments")
      .select(
        "id, status, created_at, started_at, completed_at, source, branch, environment, error_message, deployment_url, alias_url, user_id, project_id, projects(name, framework, source_type)"
      )
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (error || !deployment) {
      return NextResponse.json(
        { success: false, error: "Deployment not found" },
        { status: 404 }
      );
    }

    const project = Array.isArray(deployment.projects)
      ? deployment.projects[0]
      : deployment.projects;

    const { data: logRows } = await supabase
      .from("deployment_logs")
      .select("message, level, created_at")
      .eq("deployment_id", deploymentId)
      .order("created_at", { ascending: true })
      .limit(200);

    const logs = (logRows || []).map((l) => ({
      message: String(l.message || ""),
      level: String(l.level || "info"),
      created_at: String(l.created_at || deployment.created_at),
    }));

    const source =
      deployment.source === "zip" || project?.source_type === "zip" ? "zip" : "github";
    const status = String(deployment.status || "pending");
    const isFailed = status === "failed";
    const isSuccess = status === "success" || status === "completed";
    const isBuilding = status === "building" || status === "in_progress";

    const endTimestamp =
      deployment.completed_at ||
      (logs.length > 0 ? logs[logs.length - 1].created_at : new Date().toISOString());
    const elapsedSeconds = secondsBetween(
      deployment.started_at || deployment.created_at,
      isSuccess || isFailed ? endTimestamp : new Date().toISOString()
    );

    const sourceLog = findLogTime(
      logs,
      /(Packaged \d+|Downloading uploaded|Fetching |Initiating Pipeline XR)/i
    );
    const envLog = findLogTime(logs, /(Synced environment variables|Syncing \d+ encrypted)/i);
    const installLog = findLogTime(logs, /(Installing dependencies|added \d+ packages)/i);
    const buildLog = findLogTime(
      logs,
      /(Running "npm run build"|Creating an optimized production build|next build)/i
    );
    const compiledLog = findLogTime(logs, /Compiled successfully/i);
    const failLog =
      findLogTime(logs, /(SecurityFatalError|ETARGET|ERESOLVE|Build error occurred|Deployment failed)/i) ||
      [...logs].reverse().find((l) => l.level === "error") ||
      null;

    const stages: TimelineStage[] = [];

    // 1. Queued
    stages.push({
      key: "queued",
      name: "Queued",
      status: "completed",
      detail:
        source === "zip"
          ? "Uploaded folder / .ZIP received"
          : `Triggered from ${deployment.branch || "main"}`,
      timestamp: deployment.created_at,
      durationSeconds: secondsBetween(deployment.created_at, deployment.started_at),
    });

    // 2. Source & Env Sync
    const sourceStatus: TimelineStage["status"] = sourceLog
      ? "completed"
      : isBuilding
      ? "active"
      : isFailed
      ? "failed"
      : "pending";
    stages.push({
      key: "source",
      name: source === "zip" ? "Unpack Archive" : "Fetch Repo",
      status: sourceStatus,
      detail: envLog
        ? "Files loaded & encrypted .env synced"
        : sourceLog
        ? sourceLog.message.replace(/^[^\w]+/, "").slice(0, 56)
        : "Waiting for source files",
      timestamp: sourceLog?.created_at || deployment.started_at || null,
    });

    // 3. Install Dependencies
    let installStatus: TimelineStage["status"] = "pending";
    if (buildLog || isSuccess) installStatus = "completed";
    else if (installLog && isBuilding) installStatus = "active";
    else if (installLog && isFailed) installStatus = "failed";
    else if (sourceLog && isBuilding) installStatus = "active";
    else if (sourceLog && isFailed && !buildLog) installStatus = "failed";

    stages.push({
      key: "install",
      name: "Install",
      status: installStatus,
      detail: installLog
        ? installLog.message.replace(/^[^\w]+/, "").slice(0, 56)
        : buildLog
        ? "Dependencies ready"
        : installStatus === "failed"
        ? "Stopped during install"
        : "Waiting to install packages",
      timestamp: installLog?.created_at || null,
    });

    // 4. Build & Verify
    let buildStatus: TimelineStage["status"] = "pending";
    if (isSuccess) buildStatus = "completed";
    else if (isFailed && buildLog) buildStatus = "failed";
    else if (buildLog && isBuilding) buildStatus = "active";

    stages.push({
      key: "build",
      name: "Build",
      status: buildStatus,
      detail: compiledLog && isSuccess
        ? compiledLog.message.replace(/^[^\w]+/, "").slice(0, 56)
        : compiledLog && isFailed
        ? "Compiled, then stopped at check"
        : buildStatus === "failed"
        ? "Build exited with error"
        : buildLog
        ? "Compiling production bundle"
        : "Waiting for build step",
      timestamp: buildLog?.created_at || null,
    });

    // 5. Final Result
    const liveUrl = deployment.alias_url || deployment.deployment_url || null;
    stages.push({
      key: "result",
      name: isFailed ? "Failed" : "Live",
      status: isSuccess ? "completed" : isFailed ? "failed" : "pending",
      detail: isSuccess
        ? liveUrl
          ? "Live URL ready"
          : "Published successfully"
        : isFailed
        ? (deployment.error_message || failLog?.message || "Build stopped — check Explain or AI Fix")
            .replace(/^[^\w]+/, "")
            .slice(0, 64)
        : "Waiting for completion",
      timestamp: deployment.completed_at || (isFailed ? failLog?.created_at : null) || null,
    });

    return NextResponse.json({
      success: true,
      deploymentId,
      status,
      source,
      framework: project?.framework || null,
      branch: deployment.branch || null,
      environment: deployment.environment || "production",
      elapsedSeconds,
      totalLogLines: logs.length,
      errorLogLines: logs.filter((l) => l.level === "error").length,
      stages,
    });
  } catch (err: unknown) {
    console.error("[Timeline API Error]:", err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to load timeline",
      },
      { status: 500 }
    );
  }
}
