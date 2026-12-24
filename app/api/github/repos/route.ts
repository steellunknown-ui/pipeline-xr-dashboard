import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServer } from "@/lib/supabase-server";
import { decryptSecret } from "@/lib/crypto";

export async function GET() {
  try {
    const supabase = await getSupabaseServer();

    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (sessionError || userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized. Please sign in." },
        { status: 401 }
      );
    }

    let provider_token = session?.provider_token || null;

    // Fallback to persisted encrypted GitHub token in user_profiles
    if (!provider_token) {
      const adminClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
      );
      const { data: profile } = await adminClient
        .from("user_profiles")
        .select("github_access_token")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.github_access_token) {
        provider_token = decryptSecret(profile.github_access_token);
      }
    }

    if (!provider_token) {
      return NextResponse.json(
        { error: "GitHub session expired. Please sign out and sign in again with GitHub to restore repo access." },
        { status: 401 }
      );
    }

    const response = await fetch("https://api.github.com/user/repos?sort=updated&per_page=100&type=all", {
      headers: {
        Authorization: `token ${provider_token}`,
        Accept: "application/vnd.github.v3+json",
      },
      next: { revalidate: 0 },
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return NextResponse.json(
          { error: "GitHub session expired. Please sign out and sign in again with GitHub to restore repo access." },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { error: `GitHub API error: ${response.statusText}` },
        { status: response.status }
      );
    }

    const repos = await response.json();

    const mappedRepos = repos.map((repo: {
      id: number;
      name: string;
      full_name: string;
      description: string | null;
      private: boolean;
      default_branch: string;
      html_url: string;
      updated_at: string;
      language: string | null;
    }) => ({
      id: repo.id,
      name: repo.name,
      full_name: repo.full_name,
      description: repo.description,
      private: repo.private,
      default_branch: repo.default_branch,
      html_url: repo.html_url,
      updated_at: repo.updated_at,
      language: repo.language,
    }));

    return NextResponse.json(mappedRepos);
  } catch (error) {
    console.error("Error fetching GitHub repos:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
