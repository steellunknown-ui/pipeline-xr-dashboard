import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";
import { testCustomAIConnection, validateCustomAIConfig } from "@/lib/ai-client";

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
    const check = validateCustomAIConfig(body);
    if (!check.valid) {
      return NextResponse.json({ success: false, error: check.error }, { status: 400 });
    }

    const result = await testCustomAIConnection({
      provider: check.provider,
      apiKey: check.apiKey,
      model: check.model,
    });

    return NextResponse.json({
      success: true,
      connected: result.ok,
      latencyMs: result.latencyMs,
      verifiedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Connection test failed";
    const status = msg.startsWith("RATE_LIMIT") ? 429 : 400;
    return NextResponse.json(
      {
        success: false,
        connected: false,
        error: msg.startsWith("RATE_LIMIT")
          ? "Rate limit reached on your API key. Check your provider quota."
          : msg,
      },
      { status }
    );
  }
}
