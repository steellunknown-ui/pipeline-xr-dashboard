import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Load .env.local if present so crypto/AI tests have real keys
const envPath = path.resolve("D:/pipeline-xr/.env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "").trim();
    }
  }
}

const { encryptSecret, decryptSecret, signScopedToken, verifyScopedToken } = await import(
  "../lib/crypto.ts"
);
const { parseEnvText } = await import("../lib/env-parser.ts");
const { buildNamespacedVercelSlug } = await import("../lib/vercel-deploy.ts");
const { parseUploadedDocument } = await import("../lib/doc-parser.ts");

test("crypto: encryptSecret & decryptSecret round-trip and tamper protection", () => {
  const secret = "postgres://user:p@ss=123@db.example.com:5432/app";
  const enc = encryptSecret(secret);
  assert.ok(enc.startsWith("enc:v1:"), "Encrypted payload must have enc:v1: prefix");
  assert.notEqual(enc, secret);
  assert.equal(encryptSecret(enc), enc, "Double-encrypt must be idempotent");
  assert.equal(decryptSecret(enc), secret);
  assert.equal(decryptSecret("legacy_plaintext"), "legacy_plaintext");

  // Tamper with ciphertext
  const parts = enc.split(":");
  parts[4] = Buffer.from("tampered").toString("base64");
  assert.throws(() => decryptSecret(parts.join(":")));
});

test("crypto: signScopedToken & verifyScopedToken enforce payload, signature, and expiry", () => {
  const token = signScopedToken({ purpose: "password_reset", email: "user@example.com" }, 60);
  const verified = verifyScopedToken(token);
  assert.equal(verified?.purpose, "password_reset");
  assert.equal(verified?.email, "user@example.com");

  const tampered = token.slice(0, -3) + "xxx";
  assert.equal(verifyScopedToken(tampered), null);

  const expired = signScopedToken({ purpose: "password_reset", email: "user@example.com" }, -10);
  assert.equal(verifyScopedToken(expired), null);
});

test("env-parser: splits raw .env blocks with comments, export, quotes, and '=' in values", () => {
  const raw = `
    # Database config
    export DATABASE_URL="postgres://u:p@host/db?sslmode=require"
    API_KEY='sk_test_abc=123'
    PLAIN_VAR=hello_world
    PLAIN_VAR=updated_value
  `;
  const parsed = parseEnvText(raw);
  assert.deepEqual(parsed, [
    { key: "DATABASE_URL", value: "postgres://u:p@host/db?sslmode=require" },
    { key: "API_KEY", value: "sk_test_abc=123" },
    { key: "PLAIN_VAR", value: "updated_value" },
  ]);
});

test("env-parser: parses CSV files, skips header row, and handles quoted commas", () => {
  const csv = `key,value\nDB_HOST,"localhost,backup"\nAPI_SECRET,sec_999\n`;
  const parsed = parseEnvText(csv, "secrets.csv");
  assert.deepEqual(parsed, [
    { key: "DB_HOST", value: "localhost,backup" },
    { key: "API_SECRET", value: "sec_999" },
  ]);
});

test("vercel-deploy: buildNamespacedVercelSlug isolates users and stays valid", () => {
  const slugA = buildNamespacedVercelSlug("11111111-aaaa-bbbb", "My Portfolio App!");
  const slugB = buildNamespacedVercelSlug("22222222-cccc-dddd", "My Portfolio App!");
  assert.notEqual(slugA, slugB);
  assert.ok(slugA.startsWith("pxr-11111111-"));
  assert.ok(slugA.length <= 52);
  assert.match(slugA, /^[a-z0-9-]+$/);
});

test("doc-parser: parses CSV, .env, and rejects unsupported file types", async () => {
  const csvFile = new File(["col1,col2\na,1\nb,2\n"], "metrics.csv", { type: "text/csv" });
  const parsedCsv = await parseUploadedDocument(csvFile);
  assert.equal(parsedCsv.fileType, "csv");
  assert.match(parsedCsv.summaryMeta || "", /2 data rows/);

  const badFile = new File(["binary"], "malware.exe", { type: "application/octet-stream" });
  await assert.rejects(() => parseUploadedDocument(badFile), /Unsupported file type/);
});

test("security check: app/api/debug/route.ts must not exist", () => {
  assert.equal(fs.existsSync(path.resolve("D:/pipeline-xr/app/api/debug/route.ts")), false);
});
