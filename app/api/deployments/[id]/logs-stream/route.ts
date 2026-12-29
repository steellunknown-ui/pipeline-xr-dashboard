import { getSupabaseServer } from "@/lib/supabase-server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: deploymentId } = await params;
  const supabase = await getSupabaseServer();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { data: deployment } = await supabase
    .from("deployments")
    .select("vercel_deployment_id, user_id")
    .eq("id", deploymentId)
    .eq("user_id", user.id)
    .single();

  if (!deployment || !deployment.vercel_deployment_id) {
    return new Response("Deployment not found or missing Vercel ID", { status: 404 });
  }

  const vercelId = deployment.vercel_deployment_id;
  const token =
    process.env.PIPELINE_VERCEL_TOKEN ||
    process.env.PIPELINE_XR_VERCEL_TOKEN ||
    process.env.VERCEL_TOKEN ||
    process.env.VERCEL_API_TOKEN;
  if (!token) {
    return new Response("Vercel API token not configured", { status: 500 });
  }

  const teamIdStr = process.env.VERCEL_TEAM_ID
    ? `&teamId=${encodeURIComponent(process.env.VERCEL_TEAM_ID)}`
    : "";

  const response = await fetch(
    `https://api.vercel.com/v2/deployments/${vercelId}/events?follow=1${teamIdStr}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/x-ndjson",
      },
    }
  );

  if (!response.ok) {
    return new Response("Failed to fetch logs from Vercel", { status: response.status });
  }

  const adminSupabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  let aborted = false;

  const stream = new ReadableStream({
    async start(controller) {
      const reader = response.body?.getReader();
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed || aborted) return;
        try {
          controller.enqueue(chunk);
        } catch {
          closed = true;
        }
      };
      const safeClose = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch { }
      };

      if (!reader) {
        safeClose();
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      try {
        timeoutId = setTimeout(() => {
          safeEnqueue(
            `data: ${JSON.stringify({
              type: "status",
              state: "ERROR",
              message: "Timeout waiting for deployment logs",
            })}\n\n`
          );
          try {
            reader.cancel();
          } catch { }
        }, 10 * 60 * 1000);

        while (true) {
          const { done, value } = await reader.read();
          if (done || closed || aborted) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const eventData = JSON.parse(line);
              const text = eventData.payload?.text || eventData.text || "";

              if (
                text &&
                ["command", "stdout", "stderr", "error", "delimiter"].includes(eventData.type)
              ) {
                const isError =
                  eventData.type === "stderr" ||
                  eventData.type === "error" ||
                  /\b(error|failed|err!)\b/i.test(text);
                safeEnqueue(
                  `data: ${JSON.stringify({
                    type: "log",
                    text,
                    level: isError ? "error" : "info",
                    timestamp: eventData.payload?.date || eventData.created || Date.now(),
                  })}\n\n`
                );
              }

              const stateVal =
                eventData.type === "state"
                  ? eventData.payload?.value
                  : eventData.type === "deployment-state"
                    ? eventData.payload?.readyState
                    : null;

              if (stateVal === "READY" || stateVal === "ERROR" || stateVal === "CANCELED") {
                const dbStatus =
                  stateVal === "READY" ? "success" : stateVal === "ERROR" ? "failed" : "cancelled";
                await adminSupabase
                  .from("deployments")
                  .update({ status: dbStatus, completed_at: new Date().toISOString() })
                  .eq("id", deploymentId);

                safeEnqueue(
                  `data: ${JSON.stringify({ type: "status", state: stateVal })}\n\n`
                );
              }
            } catch {
              // ignore partial/malformed JSON lines
            }
          }
        }
      } catch (error) {
        console.error("Error reading log stream", error);
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        safeEnqueue(`data: ${JSON.stringify({ type: "status", state: "ENDED" })}\n\n`);
        safeClose();
      }
    },
    cancel() {
      aborted = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
