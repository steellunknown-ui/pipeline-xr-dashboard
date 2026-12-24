import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";

import {
  applyPackageJsonUpgrade,
  compareSemver,
  detectSecurityUpgradeFromLogs,
  parseSemver,
  satisfiesSemverRange,
} from "../lib/security-upgrade.ts";
import { patchZipArchiveBuffer } from "../lib/project-source.ts";
import { extractDeployableFilesFromZip } from "../lib/vercel-deploy.ts";

test("semver helpers compare versions and match npm advisory ranges accurately", () => {
  const a = parseSemver("16.4.2");
  const b = parseSemver("16.5.2");
  assert.ok(a && b);
  assert.ok(compareSemver(a, b) < 0);
  assert.ok(compareSemver(b, a) > 0);

  assert.equal(satisfiesSemverRange("16.4.2", ">=16.0.0 <16.5.0"), true);
  assert.equal(satisfiesSemverRange("16.5.2", ">=16.0.0 <16.5.0"), false);
  assert.equal(satisfiesSemverRange("15.1.0", ">=15.0.0 <=15.2.3 || >=16.0.0 <16.4.3"), true);
  assert.equal(satisfiesSemverRange("16.4.3", ">=15.0.0 <=15.2.3 || >=16.0.0 <16.4.3"), false);
});

test("detectSecurityUpgradeFromLogs catches Next.js SecurityFatalError with exact version", () => {
  const logs = `
▲ Next.js 16.4.2 (Turbopack)
Error [SecurityFatalError]: Your version of Next.js is affected by a known security vulnerability.
**We strongly recommend you upgrade Next.js.**
next upgrade --agent=security
Reference: https://registry.npmjs.org/-/npm/v1/security/advisories/bulk
`;
  const result = detectSecurityUpgradeFromLogs(logs);
  assert.equal(result.isSecurityError, true);
  assert.equal(result.suspectedPackage, "next");
  assert.equal(result.detectedVersion, "16.4.2");

  const normalErr = detectSecurityUpgradeFromLogs("TypeError: Cannot read properties of undefined");
  assert.equal(normalErr.isSecurityError, false);
});

test("applyPackageJsonUpgrade updates next and companion eslint-config-next cleanly", () => {
  const pkgRaw = JSON.stringify(
    {
      name: "demo-site",
      dependencies: {
        next: "16.4.2",
        react: "19.0.0",
      },
      devDependencies: {
        "eslint-config-next": "16.4.2",
      },
    },
    null,
    2
  ) + "\n";

  const { updatedContent, changed } = applyPackageJsonUpgrade(pkgRaw, [
    { name: "next", to: "16.5.2" },
    { name: "eslint-config-next", to: "16.5.2" },
  ]);

  assert.equal(changed.length, 2);
  const parsed = JSON.parse(updatedContent);
  assert.equal(parsed.dependencies.next, "16.5.2");
  assert.equal(parsed.devDependencies["eslint-config-next"], "16.5.2");
  assert.equal(parsed.dependencies.react, "19.0.0");
});

test("patchZipArchiveBuffer updates package.json and deletes stale package-lock.json", async () => {
  const zip = new JSZip();
  zip.file("studio-site/package.json", JSON.stringify({ dependencies: { next: "16.4.2" } }));
  zip.file("studio-site/package-lock.json", JSON.stringify({ lockfileVersion: 3 }));
  zip.file("studio-site/src/app/page.tsx", "export default function Page() { return null; }");

  const origBuf = await zip.generateAsync({ type: "nodebuffer" });
  const patchedBuf = await patchZipArchiveBuffer(
    origBuf,
    { "package.json": JSON.stringify({ dependencies: { next: "16.5.2" } }) },
    { deleteFiles: ["package-lock.json"] }
  );

  const entries = await extractDeployableFilesFromZip(patchedBuf, { autoStripCommonRoot: true });
  const paths = entries.map((e) => e.path).sort();
  assert.deepEqual(paths, ["package.json", "src/app/page.tsx"]);
  const pkg = JSON.parse(entries.find((e) => e.path === "package.json").content.toString("utf8"));
  assert.equal(pkg.dependencies.next, "16.5.2");
});
