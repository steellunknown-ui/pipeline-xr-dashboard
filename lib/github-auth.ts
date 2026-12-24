import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase-server";
import { decryptSecret } from "@/lib/crypto";

export async function getGithubAccessToken(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (session?.provider_token) {
      return session.provider_token;
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const adminClient = createSupabaseAdmin(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
    const { data: profile } = await adminClient
      .from("user_profiles")
      .select("github_access_token")
      .eq("id", user.id)
      .maybeSingle();

    return profile?.github_access_token ? decryptSecret(profile.github_access_token) : null;
  } catch {
    return null;
  }
}
