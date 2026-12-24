import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";
import { chatAI } from "@/lib/ai-client";
import { getActiveUserCustomAIConfig } from "@/lib/user-ai-config";
import {
  buildAIExplainerPrompt,
  buildDeterministicExplanation,
  type BeginnerGlossaryItem,
  type RichDeploymentExplanation,
} from "@/lib/deployment-explainer";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: deploymentId } = await params;

    const { data: deployment, error: deploymentError } = await supabase
      .from("deployments")
      .select(
        `
        id,
        project_id,
        source,
        status,
        branch,
        commit_sha,
        environment,
        error_message,
        deployment_url,
        alias_url,
        started_at,
        completed_at,
        created_at,
        vercel_deployment_id,
        projects (
          id,
          name,
          framework,
          source_type,
          auto_deploy_branch,
          github_repo_full_name
        )
      `
      )
      .eq("id", deploymentId)
      .eq("user_id", user.id)
      .single();

    if (deploymentError || !deployment) {
      return NextResponse.json(
        { success: false, error: "Deployment not found" },
        { status: 404 }
      );
    }

    const project = Array.isArray(deployment.projects)
      ? deployment.projects[0]
      : deployment.projects;

    const { data: logs } = await supabase
      .from("deployment_logs")
      .select("message, level, created_at")
      .eq("deployment_id", deploymentId)
      .order("created_at", { ascending: true })
      .limit(150);

    const logRows = logs || [];
    const logMessages = logRows.map((l) => String(l.message || "")).filter(Boolean);
    const errorCount = logRows.filter(
      (l) =>
        l.level === "error" ||
        /(error:|failed|ETARGET|ERESOLVE|SecurityFatalError|TS\d{4}|syntaxerror|exited with 1)/i.test(
          String(l.message || "")
        )
    ).length;

    const source =
      deployment.source === "zip" || project?.source_type === "zip" ? "zip" : "github";
    const projectName = project?.name || "Your Project";
    const liveUrl = deployment.alias_url || deployment.deployment_url || null;

    // 1. Always build an instant, grounded, beginner-friendly deterministic explanation first
    let rich: RichDeploymentExplanation = buildDeterministicExplanation({
      status: deployment.status || "failed",
      projectName,
      source,
      framework: project?.framework || null,
      branch: deployment.branch || project?.auto_deploy_branch || null,
      logs: logMessages,
      errorMessage: deployment.error_message || null,
      liveUrl,
    });

    // 2. For failed deployments with real logs, enrich with live AI beginner explanation
    if (deployment.status === "failed" && logMessages.length > 0) {
      try {
        const customAiConfig = await getActiveUserCustomAIConfig(user.id);
        const prompt = buildAIExplainerPrompt({
          projectName,
          sourceLabel: rich.sourceLabel,
          framework: project?.framework || null,
          status: deployment.status,
          logs: logMessages,
          errorMessage: deployment.error_message || null,
        });

        const rawAi = await chatAI(
          [
            {
              role: "system",
              content:
                "You explain software deployment failures clearly to beginners in pure JSON only.",
            },
            { role: "user", content: prompt },
          ],
          {
            temperature: 0.2,
            maxTokens: 900,
            jsonMode: true,
            maxRetries: 1,
            customAiConfig,
          }
        );

        const cleaned = rawAi
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        const parsed = JSON.parse(cleaned) as Partial<{
          headline: string;
          category: string;
          plainSummary: string;
          whatWentWrong: string[];
          howToFixSteps: string[];
          glossary: BeginnerGlossaryItem[];
        }>;

        if (parsed.headline && parsed.plainSummary) {
          rich = {
            ...rich,
            headline: String(parsed.headline),
            category: String(parsed.category || rich.category),
            plainSummary: String(parsed.plainSummary),
            whatWentWrong:
              Array.isArray(parsed.whatWentWrong) && parsed.whatWentWrong.length > 0
                ? parsed.whatWentWrong.map((s) => String(s)).slice(0, 5)
                : rich.whatWentWrong,
            howToFixSteps:
              Array.isArray(parsed.howToFixSteps) && parsed.howToFixSteps.length > 0
                ? parsed.howToFixSteps.map((s) => String(s)).slice(0, 5)
                : rich.howToFixSteps,
            glossary:
              Array.isArray(parsed.glossary) && parsed.glossary.length > 0
                ? parsed.glossary
                    .filter((g) => g?.term && g?.meaning)
                    .map((g) => ({ term: String(g.term), meaning: String(g.meaning) }))
                    .slice(0, 4)
                : rich.glossary,
            aiGenerated: true,
          };
        }
      } catch (aiErr) {
        console.warn("[Deployment Explainer] AI enrichment fallback used:", aiErr);
      }
    }

    let durationSeconds: number | null = null;
    if (deployment.started_at && deployment.completed_at) {
      const ms =
        new Date(deployment.completed_at).getTime() - new Date(deployment.started_at).getTime();
      if (ms >= 0) durationSeconds = Math.round(ms / 1000);
    }

    return NextResponse.json({
      success: true,
      deploymentId,
      projectId: deployment.project_id,
      metadata: {
        projectName,
        source,
        sourceLabel: rich.sourceLabel,
        framework: project?.framework || null,
        branch: deployment.branch || project?.auto_deploy_branch || null,
        environment: deployment.environment || "production",
        status: deployment.status,
        liveUrl,
        durationSeconds,
        totalLogLines: logMessages.length,
        errorLogLines: errorCount,
        createdAt: deployment.created_at,
      },
      explanation: rich,
      // Backward-compatible summary fields
      analysis: {
        summary: rich.plainSummary,
        rootCause: rich.headline,
        category: rich.category,
        suggestedFix: rich.howToFixSteps.join(" "),
        severity: rich.severity === "success" ? "low" : rich.severity,
      },
    });
  } catch (err: unknown) {
    console.error("[Deployment Analysis API Error]:", err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to explain deployment",
      },
      { status: 500 }
    );
  }
}
