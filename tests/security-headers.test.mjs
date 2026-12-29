import test from "node:test";
import assert from "node:assert/strict";
import { evaluateSecurityHeaders } from "../lib/security-headers-audit.ts";

test("evaluateSecurityHeaders grades hardened HTTPS response as A+", () => {
  const headers = new Headers({
    "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
    "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=()",
  });

  const res = evaluateSecurityHeaders(headers, true, "<html><body>ok</body></html>");
  assert.equal(res.grade, "A+");
  assert.equal(res.score, 100);
  assert.equal(res.riskLabel, "Hardened");
  assert.equal(res.passedCount, 8);
  assert.equal(res.suspiciousSignals.length, 0);
});

test("evaluateSecurityHeaders flags missing headers, X-Powered-By, and HTTP cleanly", () => {
  const headers = new Headers({ "x-powered-by": "Next.js" });
  const res = evaluateSecurityHeaders(headers, false, "<html><body>hello</body></html>");
  assert.equal(res.grade, "F");
  assert.equal(res.riskLabel, "At risk");
  assert.equal(res.passedCount, 0);
  const poweredBy = res.checks.find((c) => c.key === "poweredBy");
  assert.equal(poweredBy?.passed, false);
});

test("evaluateSecurityHeaders flags suspicious injected script payloads", () => {
  const headers = new Headers({
    "strict-transport-security": "max-age=31536000",
    "x-content-type-options": "nosniff",
  });
  const res = evaluateSecurityHeaders(
    headers,
    true,
    "<script>eval(atob('YWxlcnQoMSk='))</script>"
  );
  assert.equal(res.grade, "F");
  assert.equal(res.riskLabel, "At risk");
  assert.equal(res.suspiciousSignals.length, 1);
});
