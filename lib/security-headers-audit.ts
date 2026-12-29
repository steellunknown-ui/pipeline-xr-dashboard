export type SecurityGrade = "A+" | "A" | "B" | "C" | "D" | "F";

export interface SecurityHeaderCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface SecurityAuditResult {
  score: number;
  grade: SecurityGrade;
  riskLabel: "Hardened" | "Standard" | "Needs headers" | "At risk";
  passedCount: number;
  totalCount: number;
  suspiciousSignals: string[];
  checks: SecurityHeaderCheck[];
}

function scoreToGrade(score: number, isHttps: boolean, hasSuspicious: boolean): SecurityGrade {
  if (hasSuspicious) return "F";
  if (!isHttps) return score >= 60 ? "D" : "F";
  if (score >= 95) return "A+";
  if (score >= 82) return "A";
  if (score >= 68) return "B";
  if (score >= 52) return "C";
  if (score >= 35) return "D";
  return "F";
}

/**
 * Computes a deterministic, real HTTP security posture audit from actual live response headers
 * and lightweight HTML integrity checks (zero hardcoded or synthetic numbers).
 */
export function evaluateSecurityHeaders(
  headers: Headers,
  isHttps: boolean,
  html = ""
): SecurityAuditResult {
  const get = (name: string) => (headers.get(name) || "").trim();

  const hsts = get("strict-transport-security");
  const csp = get("content-security-policy");
  const xfo = get("x-frame-options");
  const xcto = get("x-content-type-options");
  const referrer = get("referrer-policy");
  const permissions = get("permissions-policy");
  const poweredBy = get("x-powered-by");

  const hasFrameAncestors = /frame-ancestors\s+/i.test(csp);
  const clickjackingOk = Boolean(xfo) || hasFrameAncestors;
  const nosniffOk = xcto.toLowerCase() === "nosniff";

  // Lightweight check for obvious malicious/injected client payloads
  const suspiciousSignals: string[] = [];
  if (html) {
    if (/eval\s*\(\s*atob\s*\(/i.test(html)) {
      suspiciousSignals.push("Obfuscated eval(atob(...)) script detected");
    }
    if (/coinhive|cryptoloot|minero\.cc/i.test(html)) {
      suspiciousSignals.push("Known cryptominer reference detected");
    }
    if (/<iframe[^>]+style=["'][^"']*(display\s*:\s*none|visibility\s*:\s*hidden)/i.test(html)) {
      suspiciousSignals.push("Hidden iframe detected");
    }
  }

  const checks: SecurityHeaderCheck[] = [
    {
      key: "https",
      label: "HTTPS / TLS",
      passed: isHttps,
      detail: isHttps ? "Encrypted transport active" : "Serving over unencrypted HTTP",
    },
    {
      key: "hsts",
      label: "HSTS",
      passed: Boolean(hsts),
      detail: hsts ? "Strict-Transport-Security set" : "Missing Strict-Transport-Security header",
    },
    {
      key: "csp",
      label: "CSP",
      passed: Boolean(csp),
      detail: csp ? "Content-Security-Policy set" : "Missing Content-Security-Policy header",
    },
    {
      key: "xfo",
      label: "Clickjacking",
      passed: clickjackingOk,
      detail: clickjackingOk
        ? xfo
          ? `X-Frame-Options: ${xfo}`
          : "CSP frame-ancestors set"
        : "Missing X-Frame-Options / frame-ancestors",
    },
    {
      key: "xcto",
      label: "MIME Sniffing",
      passed: nosniffOk,
      detail: nosniffOk ? "X-Content-Type-Options: nosniff" : "Missing nosniff header",
    },
    {
      key: "referrer",
      label: "Referrer Policy",
      passed: Boolean(referrer),
      detail: referrer ? `Referrer-Policy: ${referrer}` : "Missing Referrer-Policy header",
    },
    {
      key: "permissions",
      label: "Permissions Policy",
      passed: Boolean(permissions),
      detail: permissions ? "Permissions-Policy set" : "Missing Permissions-Policy header",
    },
    {
      key: "poweredBy",
      label: "No Fingerprint",
      passed: !poweredBy,
      detail: !poweredBy
        ? "No X-Powered-By header exposed"
        : `Exposes X-Powered-By: ${poweredBy}`,
    },
  ];

  const weights: Record<string, number> = {
    https: 25,
    hsts: 15,
    csp: 18,
    xfo: 10,
    xcto: 10,
    referrer: 8,
    permissions: 7,
    poweredBy: 7,
  };

  let score = 0;
  for (const check of checks) {
    if (check.passed) score += weights[check.key] || 0;
  }
  if (suspiciousSignals.length > 0) {
    score = Math.max(0, score - 50);
  }

  const grade = scoreToGrade(score, isHttps, suspiciousSignals.length > 0);
  const passedCount = checks.filter((c) => c.passed).length;
  const riskLabel: SecurityAuditResult["riskLabel"] =
    suspiciousSignals.length > 0 || !isHttps
      ? "At risk"
      : score >= 82
      ? "Hardened"
      : score >= 52
      ? "Standard"
      : "Needs headers";

  return {
    score,
    grade,
    riskLabel,
    passedCount,
    totalCount: checks.length,
    suspiciousSignals,
    checks,
  };
}
