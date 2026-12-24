import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";
import { scanPackageJsonSecurity } from "@/lib/security-upgrade";

export async function POST(req: Request) {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const packageJsonRaw = typeof body.packageJsonRaw === "string" ? body.packageJsonRaw : "";

    if (!packageJsonRaw.trim()) {
      return NextResponse.json({
        success: true,
        hasVulnerability: false,
        upgrades: [],
        advisories: [],
      });
    }

    const result = await scanPackageJsonSecurity(packageJsonRaw, {
      onlyCoreFrameworks: true,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Security scan failed",
      },
      { status: 500 }
    );
  }
}
