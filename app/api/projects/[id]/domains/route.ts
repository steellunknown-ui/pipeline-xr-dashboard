import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";
import {
  addCustomDomainToVercel,
  buildNamespacedVercelSlug,
  ensureVercelProject,
  listCustomDomainsFromVercel,
  removeCustomDomainFromVercel,
  validateCustomDomain,
  verifyCustomDomainOnVercel,
} from "@/lib/vercel-deploy";
import {
  RATE_LIMIT_RULES,
  checkRateLimit,
  rateLimitResponse,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

async function resolveProjectAccess(projectId: string) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }) };
  }

  const { data: project } = await supabase
    .from("projects")
    .select("id, name, framework, vercel_project_id, user_id")
    .eq("id", projectId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!project) {
    return {
      error: NextResponse.json(
        { success: false, error: "Project not found or access denied" },
        { status: 404 }
      ),
    };
  }

  const buildToken = process.env.VERCEL_TOKEN || process.env.VERCEL_API_TOKEN;
  if (!buildToken) {
    return {
      error: NextResponse.json(
        { success: false, error: "Domain management service is not configured yet." },
        { status: 503 }
      ),
    };
  }

  const teamId = process.env.VERCEL_TEAM_ID;
  const projectSlug =
    project.vercel_project_id || buildNamespacedVercelSlug(user.id, project.name || "app");

  return { user, project, buildToken, teamId, projectSlug };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const access = await resolveProjectAccess(projectId);
    if ("error" in access) return access.error;

    const domains = await listCustomDomainsFromVercel(
      access.buildToken,
      access.projectSlug,
      access.teamId
    );
    return NextResponse.json({ success: true, domains });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load custom domains.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const access = await resolveProjectAccess(projectId);
    if ("error" in access) return access.error;

    const rl = checkRateLimit(access.user.id, RATE_LIMIT_RULES.customDomain);
    if (!rl.allowed) {
      return rateLimitResponse(rl, "Too many domain requests. Please wait a moment.");
    }

    const body = (await req.json().catch(() => ({}))) as {
      domain?: string;
      action?: "add" | "verify";
    };

    const validation = validateCustomDomain(body.domain || "");
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error || "Invalid domain name." },
        { status: 400 }
      );
    }

    if (body.action === "verify") {
      const domainInfo = await verifyCustomDomainOnVercel(
        access.buildToken,
        access.projectSlug,
        validation.domain,
        access.teamId
      );
      return NextResponse.json({ success: true, domain: domainInfo });
    }

    await ensureVercelProject(
      access.buildToken,
      access.projectSlug,
      access.teamId,
      access.project.framework
    );

    const domainInfo = await addCustomDomainToVercel(
      access.buildToken,
      access.projectSlug,
      validation.domain,
      access.teamId
    );

    return NextResponse.json({ success: true, domain: domainInfo }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to connect custom domain.";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const access = await resolveProjectAccess(projectId);
    if ("error" in access) return access.error;

    const rl = checkRateLimit(access.user.id, RATE_LIMIT_RULES.customDomain);
    if (!rl.allowed) {
      return rateLimitResponse(rl, "Too many domain requests. Please wait a moment.");
    }

    const { searchParams } = new URL(req.url);
    const rawDomain = searchParams.get("domain") || "";
    const validation = validateCustomDomain(rawDomain);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error || "Invalid domain name." },
        { status: 400 }
      );
    }

    await removeCustomDomainFromVercel(
      access.buildToken,
      access.projectSlug,
      validation.domain,
      access.teamId
    );

    return NextResponse.json({ success: true, removed: validation.domain });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to remove custom domain.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
