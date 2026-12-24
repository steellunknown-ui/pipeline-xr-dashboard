import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

import { validateCustomAIConfig } from "../lib/ai-client.ts";
import { detectFriendlyStack, shouldIgnoreUploadPath } from "../lib/zip-client-pack.ts";
import { detectFrameworkFromPackageJson, extractDeployableFilesFromZip } from "../lib/vercel-deploy.ts";
import { isZipSourceProject, patchZipArchiveBuffer } from "../lib/project-source.ts";

test("validateCustomAIConfig validates provider, model, and API key safely", () => {
  const badProvider = validateCustomAIConfig({
    provider: "unknown-llm",
    model: "gpt-4o",
    apiKey: "sk-1234567890",
  });
  assert.equal(badProvider.valid, false);

  const shortKey = validateCustomAIConfig({
    provider: "openai",
    model: "gpt-4o",
    apiKey: "short",
  });
  assert.equal(shortKey.valid, false);

  const ok = validateCustomAIConfig({
    provider: "anthropic",
    model: "claude-3-7-sonnet-latest",
    apiKey: "sk-ant-valid-key-12345",
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.provider, "anthropic");
    assert.equal(ok.model, "claude-3-7-sonnet-latest");
  }
});

test("shouldIgnoreUploadPath excludes node_modules, .git, and build caches", () => {
  assert.equal(shouldIgnoreUploadPath("node_modules/react/index.js"), true);
  assert.equal(shouldIgnoreUploadPath("my-app/node_modules/vite/package.json"), true);
  assert.equal(shouldIgnoreUploadPath(".git/config"), true);
  assert.equal(shouldIgnoreUploadPath("dist/assets/index.js"), true);
  assert.equal(shouldIgnoreUploadPath(".next/static/chunk.js"), true);
  assert.equal(shouldIgnoreUploadPath("src/App.tsx"), false);
  assert.equal(shouldIgnoreUploadPath("package.json"), false);
});

test("detectFriendlyStack and detectFrameworkFromPackageJson identify Vite+React and Next.js", () => {
  const vitePkg = JSON.stringify({
    dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" },
    devDependencies: { vite: "^6.0.0" },
  });
  assert.equal(detectFriendlyStack(vitePkg), "Vite + React");
  assert.equal(detectFrameworkFromPackageJson(vitePkg), "vite");

  const nextPkg = JSON.stringify({ dependencies: { next: "16.0.0", react: "19.0.0" } });
  assert.equal(detectFriendlyStack(nextPkg), "Next.js");
  assert.equal(detectFrameworkFromPackageJson(nextPkg), "nextjs");

  assert.equal(detectFriendlyStack(null), "Static HTML / CSS / JS");
});

test("extractDeployableFilesFromZip strips common root folder and skips node_modules", async () => {
  const zip = new JSZip();
  zip.file("my-vite-app/package.json", JSON.stringify({ devDependencies: { vite: "^6.0.0" } }));
  zip.file("my-vite-app/src/main.tsx", "console.log('hi');");
  zip.file("my-vite-app/node_modules/lodash/index.js", "module.exports = {};");
  zip.file("my-vite-app/.git/HEAD", "ref: refs/heads/main");

  const buf = await zip.generateAsync({ type: "nodebuffer" });
  const extracted = await extractDeployableFilesFromZip(buf, { autoStripCommonRoot: true });
  const paths = extracted.map((f) => f.path).sort();

  assert.deepEqual(paths, ["package.json", "src/main.tsx"]);
});

test("patchZipArchiveBuffer updates broken file inside wrapped archive cleanly", async () => {
  const zip = new JSZip();
  zip.file("my-vite-app/package.json", JSON.stringify({ devDependencies: { vite: "^6.0.0" } }));
  zip.file("my-vite-app/src/App.tsx", "export default function App() { return brokenCode; }");

  const origBuf = await zip.generateAsync({ type: "nodebuffer" });
  const patchedBuf = await patchZipArchiveBuffer(origBuf, {
    "src/App.tsx": "export default function App() { return <div>Fixed</div>; }",
  });

  const extracted = await extractDeployableFilesFromZip(patchedBuf, { autoStripCommonRoot: true });
  const updatedApp = extracted.find((f) => f.path === "src/App.tsx");
  assert.ok(updatedApp);
  assert.equal(
    updatedApp.content.toString("utf8"),
    "export default function App() { return <div>Fixed</div>; }"
  );

  assert.equal(isZipSourceProject({ source: "zip" }, null), true);
  assert.equal(
    isZipSourceProject(
      { source: "github" },
      { github_repo_full_name: "user/repo" }
    ),
    false
  );
});

test("User-facing UI and logs do not expose internal DB or AI model brand strings", () => {
  const filesToCheck = [
    path.join(process.cwd(), "app/api/ai-fix/route.ts"),
    path.join(process.cwd(), "components/deployment/AIFixAssistant.tsx"),
    path.join(process.cwd(), "components/onboarding/OnboardingFlow.tsx"),
    path.join(process.cwd(), "components/deployment/FixChromeBlockingButton.tsx"),
  ];

  for (const file of filesToCheck) {
    const content = fs.readFileSync(file, "utf8");
    assert.equal(content.includes("Groq 120B"), false, `${file} leaked Groq 120B`);
    assert.equal(content.includes("postgresql://"), false, `${file} leaked postgresql://`);
  }
});
