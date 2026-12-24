import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionExpiryToken } from "@/lib/session-timeout";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!pathname.startsWith("/dashboard")) {
    return NextResponse.next();
  }

  const allCookies = request.cookies.getAll();
  const hasSupabaseSession = allCookies.some(
    (c) =>
      c.name.startsWith("sb-") &&
      c.name.includes("-auth-token") &&
      !c.name.includes("code-verifier") &&
      Boolean(c.value)
  );

  // Let client layout handle unauthenticated redirect cleanly if no Supabase cookie exists
  if (!hasSupabaseSession) {
    return NextResponse.next();
  }

  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const check = await verifySessionExpiryToken(sessionToken);

  if (!check.valid) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("expired", "1");
    loginUrl.searchParams.set("redirectTo", pathname);

    const response = NextResponse.redirect(loginUrl);
    response.cookies.set(SESSION_COOKIE_NAME, "", { path: "/", maxAge: 0 });
    for (const c of allCookies) {
      if (c.name.startsWith("sb-") && c.name.includes("-auth-token")) {
        response.cookies.set(c.name, "", { path: "/", maxAge: 0 });
      }
    }
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
