import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";
import { testCustomAIConnection, validateCustomAIConfig } from "@/lib/ai-client";
import {
  deleteUserCustomAIConfig,
  getPublicUserAIConfig,
  getUserCustomAIConfig,
  saveUserCustomAIConfig,
} from "@/lib/user-ai-config";

export async function GET() {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const config = await getPublicUserAIConfig(user.id);
    return NextResponse.json({ success: true, config });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to load AI configuration" },
      { status: 500 }
    );
  }
}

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

    // Allow enabling/disabling an already saved configuration cleanly
    if (body.action === "toggle" && typeof body.enabled === "boolean") {
      const existing = await getUserCustomAIConfig(user.id);
      if (!existing) {
        return NextResponse.json(
          { success: false, error: "No saved custom AI configuration found." },
          { status: 404 }
        );
      }
      const updated = await saveUserCustomAIConfig(user.id, {
        ...existing,
        enabled: body.enabled,
      });
      return NextResponse.json({ success: true, config: updated });
    }

    const check = validateCustomAIConfig(body);
    if (!check.valid) {
      return NextResponse.json({ success: false, error: check.error }, { status: 400 });
    }

    // Verify connection live before activating unless explicitly pre-verified moments ago
    const testResult = await testCustomAIConnection({
      provider: check.provider,
      apiKey: check.apiKey,
      model: check.model,
    });

    const saved = await saveUserCustomAIConfig(user.id, {
      provider: check.provider,
      apiKey: check.apiKey,
      model: check.model,
      enabled: body.enabled !== false,
      verifiedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      config: saved,
      latencyMs: testResult.latencyMs,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save AI configuration";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function DELETE() {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    await deleteUserCustomAIConfig(user.id);
    return NextResponse.json({
      success: true,
      config: { configured: false, enabled: false },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to remove configuration" },
      { status: 500 }
    );
  }
}
