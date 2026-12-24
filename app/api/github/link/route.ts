import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";

export async function POST(req: Request) {
  try {
    const requestUrl = new URL(req.url);
    const origin = requestUrl.origin;
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const hasGitHubIdentity = user.identities?.some(
      (identity) => identity.provider === "github"
    );

    if (hasGitHubIdentity) {
      return NextResponse.json({
        success: false,
        error_code: "ALREADY_LINKED",
        error: "GitHub is already connected to this account.",
      });
    }

    const { data, error } = await supabase.auth.linkIdentity({
      provider: "github",
      options: {
        scopes: "repo read:user",
        redirectTo: `${origin}/auth/callback?redirect=${encodeURIComponent("/dashboard/projects/github")}`,
      },
    });

    if (error || !data?.url) {
      const msg = error?.message || "";
      if (/already linked|already exists|identity is already/i.test(msg)) {
        return NextResponse.json(
          {
            success: false,
            error_code: "GITHUB_ALREADY_LINKED",
            error:
              "This GitHub account is already connected to another Pipeline XR account. Sign in with GitHub or use a different GitHub account.",
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { success: false, error: msg || "Failed to start GitHub connection." },
        { status: 400 }
      );
    }

    const response = NextResponse.json({
      success: true,
      url: data.url,
    });

    response.cookies.set("github_return_url", "/dashboard/projects/github", {
      maxAge: 60 * 10,
      path: "/",
      sameSite: "lax",
    });

    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: "GitHub linking failed. Please try again." },
      { status: 500 }
    );
  }
}
