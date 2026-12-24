"use server";

export async function pingWebsite(url: string) {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    const end = Date.now();
    return {
      success: true,
      status: res.status,
      ok: res.ok,
      responseTime: end - start,
    };
  } catch {
    return {
      success: false,
      ok: false,
      responseTime: null,
    };
  }
}

export async function runSmokeCheck(url: string) {
  const start = Date.now();
  try {
    const parsed = new URL(url);
    const res = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const latencyMs = Date.now() - start;
    const html = await res.text().catch(() => "");
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);

    return {
      success: true,
      https: parsed.protocol === "https:",
      status: res.status,
      ok: res.ok,
      latencyMs,
      pageTitle: titleMatch ? titleMatch[1].trim().slice(0, 80) : null,
      contentType: res.headers.get("content-type") || "unknown",
    };
  } catch (err: unknown) {
    return {
      success: false,
      https: url.startsWith("https://"),
      status: 0,
      ok: false,
      latencyMs: null,
      error: err instanceof Error ? err.message : "Smoke check failed",
    };
  }
}

export async function getPageSpeedScore(url: string) {
  async function fetchPSI(useKey: boolean) {
    const apiKey = useKey
      ? process.env.PAGESPEED_API_KEY || process.env.GOOGLE_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_API_KEY
      : undefined;
    const keyParam = apiKey ? `&key=${encodeURIComponent(apiKey)}` : "";
    const apiUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(
      url
    )}&category=PERFORMANCE&category=SEO&category=ACCESSIBILITY${keyParam}`;

    const res = await fetch(apiUrl, { cache: "no-store", signal: AbortSignal.timeout(25000) });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  try {
    let { res, data } = await fetchPSI(true);

    // If GOOGLE_API_KEY is restricted to Gemini (403), retry anonymously
    if (!res.ok && (res.status === 403 || res.status === 400)) {
      ({ res, data } = await fetchPSI(false));
    }

    if (!res.ok) {
      throw new Error(data.error?.message || "Failed to fetch PageSpeed data");
    }

    const performance = data.lighthouseResult?.categories?.performance?.score;
    const seo = data.lighthouseResult?.categories?.seo?.score;
    const accessibility = data.lighthouseResult?.categories?.accessibility?.score;
    const audits = data.lighthouseResult?.audits || {};

    if (typeof performance === "number") {
      return {
        success: true,
        score: Math.round(performance * 100),
        seoScore: typeof seo === "number" ? Math.round(seo * 100) : null,
        accessibilityScore: typeof accessibility === "number" ? Math.round(accessibility * 100) : null,
        fcp: audits["first-contentful-paint"]?.displayValue || null,
        lcp: audits["largest-contentful-paint"]?.displayValue || null,
        cls: audits["cumulative-layout-shift"]?.displayValue || null,
      };
    }

    return { success: false, error: "No score returned" };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to fetch PageSpeed metrics",
    };
  }
}
