import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";

export async function POST() {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const demoProjectName = "demo-nextjs-app";
    const { data: existingProj } = await supabase
      .from("projects")
      .select("id")
      .eq("user_id", user.id)
      .eq("name", demoProjectName)
      .maybeSingle();

    let projectId = existingProj?.id;
    if (!projectId) {
      const { data: createdProj, error: projErr } = await supabase
        .from("projects")
        .insert({
          user_id: user.id,
          name: demoProjectName,
          github_repo_url: "https://github.com/vercel/next.js",
          github_repo_full_name: "vercel/next.js",
          auto_deploy_branch: "canary",
          project_type: "NEXTJS",
          requires_env: false,
        })
        .select("id")
        .single();

      if (projErr || !createdProj) {
        return NextResponse.json(
          { success: false, error: projErr?.message || "Failed to create demo project" },
          { status: 500 }
        );
      }
      projectId = createdProj.id;
    }

    const { data: deployment, error: depErr } = await supabase
      .from("deployments")
      .insert({
        project_id: projectId,
        user_id: user.id,
        branch: "main",
        environment: "production",
        status: "failed",
        source: "github",
        error_message: "Type error: Property 'title' does not exist on type '{}'.",
        started_at: new Date(Date.now() - 32000).toISOString(),
        completed_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (depErr || !deployment) {
      return NextResponse.json(
        { success: false, error: depErr?.message || "Failed to create demo deployment" },
        { status: 500 }
      );
    }

    const demoLogs = [
      { level: "info", message: "🚀 [DEMO] Initiating Pipeline XR build engine..." },
      { level: "info", message: "📦 Installing dependencies (next@16.0.7, react@19.2.0)..." },
      { level: "info", message: "⚙️ Running build command: npm run build" },
      { level: "info", message: "▲ Next.js 16.0.7 — Creating an optimized production build..." },
      { level: "info", message: "✓ Compiled successfully in 4.1s — Running TypeScript..." },
      {
        level: "error",
        message:
          "Failed to compile.\n./src/app/page.tsx:14:22\nType error: Property 'title' does not exist on type '{}'.",
      },
      { level: "error", message: "❌ Deployment failed: Next.js TypeScript check exited with code 1" },
    ];

    await supabase.from("deployment_logs").insert(
      demoLogs.map((l, idx) => ({
        deployment_id: deployment.id,
        user_id: user.id,
        level: l.level,
        message: l.message,
        created_at: new Date(Date.now() - (demoLogs.length - idx) * 1000).toISOString(),
      }))
    );

    return NextResponse.json({ success: true, deploymentId: deployment.id, projectId });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to start demo" },
      { status: 500 }
    );
  }
}
