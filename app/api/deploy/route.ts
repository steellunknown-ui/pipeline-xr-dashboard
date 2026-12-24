import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  try {
    const { deploymentId } = await req.json();

    if (!deploymentId) {
      return NextResponse.json({ error: "Missing deploymentId" }, { status: 400 });
    }

    const supabase = await getSupabaseServer();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get deployment details (ownership verified)
    const { data: deployment, error: fetchError } = await supabase
      .from("deployments")
      .select("*, projects(id, name)")
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !deployment) {
      return NextResponse.json({ error: "Deployment not found" }, { status: 404 });
    }

    if (!deployment.vercel_deployment_id) {
      return NextResponse.json({
        success: true,
        state: deployment.status === "failed" ? "ERROR" : "QUEUED",
        status: deployment.status,
      });
    }

    const vercelToken = process.env.PIPELINE_VERCEL_TOKEN || process.env.PIPELINE_XR_VERCEL_TOKEN;
    const teamId = process.env.VERCEL_TEAM_ID;

    if (!vercelToken) {
      return NextResponse.json({ error: "Vercel API token not configured" }, { status: 500 });
    }

    const vercelId = deployment.vercel_deployment_id;

    // 1. Fetch deployment events (logs) from Vercel and persist new lines
    const { data: recentLogs } = await supabase
      .from("deployment_logs")
      .select("message, created_at")
      .eq("deployment_id", deploymentId)
      .order("created_at", { ascending: false })
      .limit(200);

    const existingMessages = new Set(recentLogs?.map((l) => l.message) || []);
    const latestLog = recentLogs?.[0];
    const since = latestLog ? Math.max(0, new Date(latestLog.created_at).getTime() - 10000) : 0;

    let logsUrl = `https://api.vercel.com/v13/deployments/${vercelId}/events?direction=forward`;
    if (since > 0) logsUrl += `&since=${since}`;
    if (teamId) logsUrl += `&teamId=${teamId}`;

    const logsRes = await fetch(logsUrl, {
      headers: { Authorization: `Bearer ${vercelToken}` },
    });

    if (logsRes.ok) {
      const text = await logsRes.text();
      let logsData: Array<{ type?: string; payload?: { text?: string }; text?: string; created?: number; date?: number }> = [];
      try {
        logsData = JSON.parse(text);
      } catch {
        logsData = text
          .split("\n")
          .filter(Boolean)
          .map((line) => {
            try {
              return JSON.parse(line);
            } catch {
              return null;
            }
          })
          .filter(Boolean);
      }

      if (Array.isArray(logsData)) {
        const validTypes = new Set(["command", "stdout", "stderr", "delimiter", "error"]);
        const newLogs = logsData
          .filter((event) => {
            const msg = event.payload?.text || event.text;
            if (!event.type || !validTypes.has(event.type) || !msg) return false;
            return !existingMessages.has(msg);
          })
          .map((event) => {
            const msg = (event.payload?.text || event.text || "").trimEnd();
            const isErr =
              event.type === "stderr" ||
              event.type === "error" ||
              /\b(error|failed|err!)\b/i.test(msg);
            return {
              deployment_id: deploymentId,
              user_id: deployment.user_id,
              message: msg,
              level: isErr ? "error" : "info",
              created_at: new Date(event.created || event.date || Date.now()).toISOString(),
            };
          });

        if (newLogs.length > 0) {
          await supabase.from("deployment_logs").insert(newLogs);
        }
      }
    }

    // 2. Check current deployment state on Vercel
    let url = `https://api.vercel.com/v13/deployments/${vercelId}`;
    if (teamId) url += `?teamId=${teamId}`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${vercelToken}` },
    });

    if (!res.ok) {
      return NextResponse.json({ error: "Failed to fetch from Vercel" }, { status: res.status });
    }

    const vercelData = await res.json();
    const state: string = vercelData.readyState || vercelData.status;

    let newStatus = deployment.status;
    let logMessage: string | null = null;
    let level = "info";
    const updateData: Record<string, unknown> = {};

    if (state === "READY") {
      newStatus = "success";
      updateData.completed_at = new Date().toISOString();
      if (vercelData.url) {
        updateData.deployment_url = `https://${vercelData.url}`;
      }
      if (deployment.status !== "success") {
        logMessage = "✅ Deployment completed successfully!";
        level = "success";
      }
    } else if (state === "ERROR") {
      newStatus = "failed";
      updateData.completed_at = new Date().toISOString();
      const errReason = vercelData.errorMessage || vercelData.errorCode || "Build failed on Vercel";
      updateData.error_message = errReason;
      if (deployment.status !== "failed") {
        logMessage = `❌ Deployment failed: ${errReason}`;
        level = "error";
      }
    } else if (state === "CANCELED") {
      newStatus = "cancelled";
      updateData.completed_at = new Date().toISOString();
      if (deployment.status !== "cancelled") {
        logMessage = "⚠️ Deployment canceled";
        level = "warn";
      }
    } else if ((state === "BUILDING" || state === "INITIALIZING" || state === "QUEUED") && deployment.status !== "building") {
      newStatus = "building";
      logMessage = "⚙️ Deployment building...";
    }

    updateData.status = newStatus;

    await supabase.from("deployments").update(updateData).eq("id", deploymentId);

    if (logMessage) {
      await supabase.from("deployment_logs").insert({
        deployment_id: deploymentId,
        user_id: deployment.user_id,
        message: logMessage,
        level,
      });
    }

    return NextResponse.json({
      success: true,
      state,
      status: newStatus,
      deployment_url: updateData.deployment_url || deployment.deployment_url,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Polling error";
    console.error("Polling error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
