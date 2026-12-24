import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSupabaseServer } from "@/lib/supabase-server";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionExpiryToken,
  getSessionCookieOptions,
  verifySessionExpiryToken,
} from "@/lib/session-timeout";

/**
 * POST /api/auth/session-stamp
 * Issues a signed 10-hour HTTP-only session expiry cookie for the currently authenticated user.
 */
export async function POST() {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const token = await createSessionExpiryToken(user.id, SESSION_TTL_SECONDS);
    const res = NextResponse.json({
      ok: true,
      expiresInSeconds: SESSION_TTL_SECONDS,
      expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
    });
    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(SESSION_TTL_SECONDS));
    return res;
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to create session cookie" }, { status: 500 });
  }
}

/**
 * GET /api/auth/session-stamp
 * Verifies the 10-hour session expiry cookie for the authenticated user.
 */
export async function GET() {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ valid: false, reason: "unauthenticated" }, { status: 401 });
    }

    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const verification = await verifySessionExpiryToken(token, user.id);

    if (!verification.valid) {
      const res = NextResponse.json(
        {
          valid: false,
          expired: Boolean(verification.expired),
          reason: verification.expired ? "session_expired" : "missing_or_invalid_session_cookie",
        },
        { status: 401 }
      );
      res.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
      return res;
    }

    return NextResponse.json({
      valid: true,
      expiresAt: verification.expiresAt,
    });
  } catch {
    return NextResponse.json({ valid: false, reason: "error" }, { status: 500 });
  }
}

/**
 * DELETE /api/auth/session-stamp
 * Clears the session expiry cookie on explicit logout.
 */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
  return res;
}
