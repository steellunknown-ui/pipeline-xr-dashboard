import test from "node:test";
import assert from "node:assert/strict";

import { checkRateLimit, getClientIp } from "../lib/rate-limit.ts";
import { validateCustomDomain } from "../lib/vercel-deploy.ts";

test("checkRateLimit enforces limit and resets cleanly", async () => {
  const rule = { id: "test-rl", limit: 2, windowMs: 120 };
  const id = `user-${Date.now()}`;

  const r1 = checkRateLimit(id, rule);
  const r2 = checkRateLimit(id, rule);
  const r3 = checkRateLimit(id, rule);

  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSeconds >= 1);

  await new Promise((r) => setTimeout(r, 150));
  const r4 = checkRateLimit(id, rule);
  assert.equal(r4.allowed, true);
});

test("getClientIp extracts first x-forwarded-for hop safely", () => {
  const req = new Request("http://localhost:3000/api/test", {
    headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
  });
  assert.equal(getClientIp(req), "203.0.113.10");
});

test("validateCustomDomain normalizes valid domains and rejects unsafe or invalid inputs", () => {
  assert.deepEqual(validateCustomDomain("https://App.MyBrand.com/dashboard/"), {
    valid: true,
    domain: "app.mybrand.com",
  });
  assert.deepEqual(validateCustomDomain("mybrand.dev"), {
    valid: true,
    domain: "mybrand.dev",
  });

  const invalid = [
    "",
    "localhost:3000",
    "*.mybrand.com",
    "192.168.1.1",
    "foo.vercel.app",
    "bad domain.com",
    "notadomain",
    "-bad.com",
  ];
  for (const input of invalid) {
    assert.equal(validateCustomDomain(input).valid, false, `Expected invalid: ${input}`);
  }
});
