import test from "node:test";
import assert from "node:assert/strict";

import {
  buildDeterministicExplanation,
  extractBeginnerGlossary,
  extractKeyErrorLines,
} from "../lib/deployment-explainer.ts";

test("buildDeterministicExplanation explains Next.js SecurityFatalError clearly for beginners", () => {
  const logs = [
    "> next build",
    "▲ Next.js 16.4.2 (Turbopack)",
    "✓ Compiled successfully in 4.3s",
    "Error [SecurityFatalError]: Your version of Next.js is affected by a known security vulnerability.",
  ];
  const res = buildDeterministicExplanation({
    status: "failed",
    projectName: "Studio Site",
    source: "zip",
    framework: "nextjs",
    logs,
  });

  assert.equal(res.category, "Security Vulnerability");
  assert.equal(res.sourceLabel, "Drag & Drop Archive");
  assert.match(res.headline, /16\.4\.2/);
  assert.ok(res.plainSummary.includes("compiled fine"));
  assert.ok(res.whatWentWrong.length >= 3);
  assert.ok(res.howToFixSteps.length >= 3);
  assert.ok(res.glossary.some((g) => g.term === "SecurityFatalError"));
  assert.ok(res.keyErrorLines.some((l) => l.includes("SecurityFatalError")));
});

test("buildDeterministicExplanation handles ETARGET and success status accurately", () => {
  const etargetRes = buildDeterministicExplanation({
    status: "failed",
    projectName: "Portfolio",
    source: "zip",
    logs: [
      "npm error code ETARGET",
      "npm error notarget No matching version found for eslint-config-next@16.5.3.",
    ],
  });
  assert.equal(etargetRes.category, "Dependency Version Error");
  assert.ok(etargetRes.glossary.some((g) => g.term === "ETARGET"));
  assert.ok(!etargetRes.plainSummary.toLowerCase().includes("continues safely"));

  const successRes = buildDeterministicExplanation({
    status: "success",
    projectName: "XR DocBot",
    source: "github",
    framework: "nextjs",
    branch: "main",
    logs: ["Build complete"],
    liveUrl: "https://example.app",
  });
  assert.equal(successRes.severity, "success");
  assert.equal(successRes.keyErrorLines.length, 0);
  assert.match(successRes.headline, /live/i);
});

test("extractBeginnerGlossary and extractKeyErrorLines filter accurately", () => {
  const glossary = extractBeginnerGlossary("error TS2322: Type string not assignable\npackage-lock.json outdated");
  assert.ok(glossary.some((g) => g.term === "TypeScript Type Error"));
  assert.ok(glossary.some((g) => g.term === "package-lock.json"));

  const errors = extractKeyErrorLines(["info line", "error: something broke", "done"]);
  assert.deepEqual(errors, ["error: something broke"]);
});
