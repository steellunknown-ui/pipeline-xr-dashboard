import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve("D:/pipeline-xr/.env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "").trim();
    }
  }
}

const { applyFixToContent } = await import("../lib/patch-utils.ts");
const { fixAI } = await import("../lib/ai-client.ts");
const { detectFrameworkFromPackageJson } = await import("../lib/vercel-deploy.ts");
const { formatLogsForCopy } = await import("../lib/log-copy.ts");

test("vercel-deploy: detectFrameworkFromPackageJson detects nextjs, vite, astro, and static", () => {
  assert.equal(detectFrameworkFromPackageJson(JSON.stringify({ dependencies: { next: "16.5.2", react: "19.2.0" } })), "nextjs");
  assert.equal(detectFrameworkFromPackageJson(JSON.stringify({ devDependencies: { vite: "^5.0.0" } })), "vite");
  assert.equal(detectFrameworkFromPackageJson(JSON.stringify({ dependencies: { astro: "^4.0.0" } })), "astro");
  assert.equal(detectFrameworkFromPackageJson(JSON.stringify({ dependencies: { lodash: "^4.17.21" } })), null);
});

test("patch-utils: prevents duplicating full file when lineStart=1 and newCode is complete module", () => {
  const original = Array.from({ length: 14 }, (_, i) =>
    i === 0 ? 'import { NextResponse } from "next/server";' : i === 2 ? "export async function POST() {" : `  const line${i} = ${i};`
  ).join("\n") + "\n}";
  const fullReplacement = 'import { NextResponse } from "next/server";\n\nexport async function POST() {\n  return NextResponse.json({ ok: true });\n}';
  const patched = applyFixToContent(original, {
    oldCode: "nonexistent mismatched block",
    newCode: fullReplacement,
    lineStart: 1,
    lineEnd: 1,
  });
  assert.equal((patched.match(/export async function POST/g) || []).length, 1);
});

test("log-copy: formats all logs and error-only logs with line numbers", () => {
  const entries = [
    { text: "Installing packages...", level: "info" },
    { text: "Type error: Property missing", level: "error" },
    { text: "Done", level: "info" },
  ];
  const all = formatLogsForCopy(entries, false);
  assert.equal(all.count, 3);
  assert.match(all.formatted, /^L001 \| Installing packages/m);
  const errs = formatLogsForCopy(entries, true);
  assert.equal(errs.count, 1);
  assert.equal(errs.formatted, "L002 | Type error: Property missing");
});

test("ai-fix-engine: applyFixToContent replaces exact, CRLF-normalized, and line-range patches", () => {
  const src = "const a: number = 'broken';\nconsole.log(a);\n";
  const exact = applyFixToContent(src, {
    oldCode: "const a: number = 'broken';",
    newCode: "const a: number = 42;",
  });
  assert.equal(exact, "const a: number = 42;\nconsole.log(a);\n");

  const crlf = "line1\r\nline2\r\nline3\r\n";
  const crlfFixed = applyFixToContent(crlf, {
    oldCode: "line1\nline2",
    newCode: "line1\nline2_fixed",
  });
  assert.equal(crlfFixed, "line1\nline2_fixed\nline3\n");

  const fallback = applyFixToContent("a\nb\nc\n", {
    oldCode: "nonexistent",
    newCode: "B_FIXED",
    lineStart: 2,
    lineEnd: 2,
  });
  assert.equal(fallback, "a\nB_FIXED\nc\n");
});

test("ai-client: fixAI (Groq primary) returns valid JSON patch structure", async () => {
  const raw = await fixAI(
    [
      { role: "system", content: "Return valid JSON only." },
      { role: "user", content: 'Return JSON: {"type":"CODE_FIX","confidence":95}' },
    ],
    { jsonMode: true, maxTokens: 120 }
  );
  const parsed = JSON.parse(raw);
  assert.equal(parsed.type, "CODE_FIX");
  assert.equal(typeof parsed.confidence, "number");
});
