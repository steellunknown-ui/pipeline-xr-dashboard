import { createClient } from "@supabase/supabase-js";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

export async function fetchProductionAlias(
  vercelDeploymentId: string,
  token: string
): Promise<string | null> {
  try {
    const teamQ = process.env.VERCEL_TEAM_ID ? `?teamId=${process.env.VERCEL_TEAM_ID}` : "";
    const res = await fetch(`https://api.vercel.com/v13/deployments/${vercelDeploymentId}${teamQ}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) return null;
    const data = await res.json();

    if (!data.aliasAssigned) return null;

    const aliases: string[] = data.alias || [];
    if (aliases.length === 0) return null;

    const rawUrl = data.url;
    // Prefer shortest clean production alias (avoiding deployment hash & team suffix URLs)
    const nonHash = aliases.filter(
      (a) => a !== rawUrl && !/-projects\.vercel\.app$/i.test(a)
    );
    const pool = nonHash.length > 0 ? nonHash : aliases.filter((a) => a !== rawUrl);
    const selectedAlias =
      pool.sort((a, b) => a.length - b.length)[0] || aliases[0];
    return `https://${selectedAlias}`;
  } catch (error) {
    console.error("Error fetching production alias:", error);
    return null;
  }
}

export async function verifyLiveUrl(url: string, maxAttempts = 6, delayMs = 5000): Promise<boolean> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const res = await fetch(url, { method: "HEAD" });
      if (res.status === 200) {
        return true;
      }
    } catch {
      // Ignore fetch errors during retry
    }
    await delay(delayMs);
  }
  return false;
}

export function generateScreenshotUrl(aliasUrl: string): string {
  return `https://api.microlink.io/?url=${encodeURIComponent(aliasUrl)}&screenshot=true&meta=false&embed=screenshot.url`;
}

export async function pollForAliasWithRetries(
  deploymentId: string,
  vercelDeploymentId: string,
  projectId: string,
  token: string
) {
  const supabase = getAdminSupabase();

  const delays = [5000, 10000, 15000, 20000, 30000];
  let aliasUrl: string | null = null;

  for (let i = 0; i < delays.length; i++) {
    await delay(delays[i]);
    aliasUrl = await fetchProductionAlias(vercelDeploymentId, token);
    if (aliasUrl) break;
  }

  if (!aliasUrl) {
    await supabase
      .from("deployments")
      .update({
        alias_status: "failed",
        alias_url: null,
      })
      .eq("id", deploymentId);
    return;
  }

  await supabase
    .from("deployments")
    .update({
      alias_status: "assigned",
      alias_url: aliasUrl,
    })
    .eq("id", deploymentId);

  await supabase
    .from("projects")
    .update({
      production_alias_url: aliasUrl,
    })
    .eq("id", projectId);

  const isLive = await verifyLiveUrl(aliasUrl);

  if (isLive) {
    const screenshotUrl = generateScreenshotUrl(aliasUrl);
    await supabase
      .from("deployments")
      .update({
        preview_image_url: screenshotUrl,
        alias_status: "verified",
      })
      .eq("id", deploymentId);
  }
}
