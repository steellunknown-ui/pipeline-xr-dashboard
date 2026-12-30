"use server";

import {
  evaluateSecurityHeaders,
  type SecurityAuditResult,
} from "../../../lib/security-headers-audit.ts";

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

async function runLiveHtmlAudit(url: string) {
  const start = Date.now();
  const res = await fetch(url, {
    method: "GET",
    cache: "no-store",
    headers: {
      "Accept-Encoding": "gzip, deflate, br",
      "User-Agent": "Pipeline-XR-Audit/1.0",
    },
    signal: AbortSignal.timeout(10000),
  });
  const latencyMs = Date.now() - start;
  const html = await res.text().catch(() => "");
  const byteSize = Buffer.byteLength(html, "utf8");
  const isHttps = url.startsWith("https://");
  const contentEncoding = (res.headers.get("content-encoding") || "").toLowerCase();
  const cacheControl = res.headers.get("cache-control") || "";

  // Performance (real measured latency, compression, payload size, TLS, cache headers)
  let perf = 100;
  if (latencyMs > 2000) perf -= 35;
  else if (latencyMs > 1000) perf -= 22;
  else if (latencyMs > 500) perf -= 12;
  else if (latencyMs > 200) perf -= 5;
  if (byteSize > 250_000) perf -= 20;
  else if (byteSize > 100_000) perf -= 10;
  if (byteSize > 2048 && !/(gzip|br|zstd|deflate)/.test(contentEncoding)) perf -= 8;
  if (!isHttps) perf -= 15;
  if (!cacheControl) perf -= 5;
  const performanceScore = Math.max(20, Math.min(100, perf));

  // Accessibility (real HTML structure checks)
  const hasLang = /<html[^>]*\blang=["'][^"']+["']/i.test(html);
  const hasViewport = /<meta[^>]*name=["']viewport["']/i.test(html);
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const titleText = titleMatch ? titleMatch[1].trim() : "";
  const hasTitle = titleText.length > 0;
  const hasLandmark = /<(main|header|nav|footer)\b|role=["']main["']/i.test(html);
  const hasH1 = /<h1\b/i.test(html);
  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  const imgsMissingAlt = imgTags.filter((tag) => !/\balt=/i.test(tag)).length;
  const altScore = imgTags.length === 0 ? 15 : Math.round(((imgTags.length - imgsMissingAlt) / imgTags.length) * 15);
  const accessibilityScore = Math.min(
    100,
    (hasLang ? 25 : 0) +
      (hasViewport ? 20 : 0) +
      (hasTitle ? 15 : 0) +
      (hasLandmark ? 15 : 0) +
      (hasH1 ? 10 : 0) +
      altScore
  );

  const origin = new URL(url).origin;
  const hasRobotsTxt = await fetch(`${origin}/robots.txt`, {
    method: "HEAD",
    cache: "no-store",
    signal: AbortSignal.timeout(2500),
  })
    .then((r) => r.ok)
    .catch(() => false);

  // SEO (real metadata, robots.txt & indexability checks)
  const hasMetaDesc = /<meta[^>]*name=["']description["'][^>]*content=["'][^"']+["']|<meta[^>]*content=["'][^"']+["'][^>]*name=["']description["']/i.test(html);
  const hasNoIndex = /<meta[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html);
  const titleScore = !hasTitle ? 0 : titleText.length <= 70 ? 20 : 14;
  const seoScore = Math.min(
    100,
    (res.ok ? 20 : 0) +
      titleScore +
      (hasMetaDesc ? 20 : 0) +
      (hasViewport ? 10 : 0) +
      (hasH1 ? 10 : 0) +
      (!hasNoIndex ? 10 : 0) +
      (isHttps ? 5 : 0) +
      (hasRobotsTxt ? 5 : 0)
  );

  return {
    success: true as const,
    source: "live-audit" as const,
    score: performanceScore,
    accessibilityScore,
    seoScore,
    fcp: `${latencyMs}ms`,
    lcp: null,
    cls: null,
  };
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

    const res = await fetch(apiUrl, { cache: "no-store", signal: AbortSignal.timeout(12000) });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  try {
    let { res, data } = await fetchPSI(true);

    // If API key is restricted (403/400), retry anonymously once
    if (!res.ok && (res.status === 403 || res.status === 400)) {
      ({ res, data } = await fetchPSI(false));
    }

    if (res.ok) {
      const performance = data.lighthouseResult?.categories?.performance?.score;
      const seo = data.lighthouseResult?.categories?.seo?.score;
      const accessibility = data.lighthouseResult?.categories?.accessibility?.score;
      const audits = data.lighthouseResult?.audits || {};

      if (typeof performance === "number") {
        return {
          success: true as const,
          source: "lighthouse" as const,
          score: Math.round(performance * 100),
          seoScore: typeof seo === "number" ? Math.round(seo * 100) : null,
          accessibilityScore: typeof accessibility === "number" ? Math.round(accessibility * 100) : null,
          fcp: audits["first-contentful-paint"]?.displayValue || null,
          lcp: audits["largest-contentful-paint"]?.displayValue || null,
          cls: audits["cumulative-layout-shift"]?.displayValue || null,
        };
      }
    }
  } catch {
    // Seamlessly fall back to real live HTTP & HTML audit below
  }

  try {
    return await runLiveHtmlAudit(url);
  } catch (error: unknown) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Live audit unavailable right now",
    };
  }
}

export async function getSecurityAudit(
  url: string
): Promise<
  | { success: true; audit: SecurityAuditResult }
  | { success: false; error: string }
> {
  try {
    const parsed = new URL(url);
    const res = await fetch(url, {
      method: "GET",
      cache: "no-store",
      headers: { "User-Agent": "Pipeline-XR-SecurityAudit/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    const html = await res.text().catch(() => "");
    const audit = evaluateSecurityHeaders(res.headers, parsed.protocol === "https:", html);
    return { success: true, audit };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Security audit unavailable",
    };
  }
}
