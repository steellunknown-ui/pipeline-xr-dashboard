import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAutoRoutingConfig,
  detectProjectRuntime,
} from "../lib/runtime-detector.ts";
import { detectFriendlyStack, shouldIgnoreUploadPath } from "../lib/zip-client-pack.ts";
import { buildDeterministicExplanation } from "../lib/deployment-explainer.ts";

test("detectProjectRuntime detects JS/TS frameworks, Express, Hono, and Static", () => {
  const next = detectProjectRuntime({
    filePaths: ["package.json", "src/app/page.tsx"],
    packageJsonRaw: JSON.stringify({ dependencies: { next: "16.5.3", react: "19.0.0" } }),
  });
  assert.equal(next.language, "javascript");
  assert.equal(next.frameworkPreset, "nextjs");
  assert.equal(next.displayName, "Next.js");

  const express = detectProjectRuntime({
    filePaths: ["package.json", "index.js"],
    packageJsonRaw: JSON.stringify({ dependencies: { express: "^4.21.0" } }),
  });
  assert.equal(express.frameworkPreset, "express");
  assert.equal(express.displayName, "Node.js · Express");

  const hono = detectProjectRuntime({
    filePaths: ["package.json", "src/index.ts"],
    packageJsonRaw: JSON.stringify({ dependencies: { hono: "^4.0.0" } }),
  });
  assert.equal(hono.frameworkPreset, "hono");

  const staticSite = detectProjectRuntime({ filePaths: ["index.html", "style.css"] });
  assert.equal(staticSite.language, "static");
  assert.equal(staticSite.displayName, "Static HTML / CSS / JS");
});

test("detectProjectRuntime detects Python FastAPI, Flask, Django, and generic routing", () => {
  const fastapi = detectProjectRuntime({
    filePaths: ["requirements.txt", "app/main.py"],
    requirementsTxtRaw: "fastapi==0.115.0\nuvicorn==0.30.0\n",
  });
  assert.equal(fastapi.language, "python");
  assert.equal(fastapi.frameworkPreset, "fastapi");
  assert.equal(fastapi.displayName, "Python · FastAPI");
  assert.equal(fastapi.entrypoint, "app/main.py");
  assert.equal(fastapi.usesNode, false);
  // FastAPI uses zero-config preset, so no legacy vercel.json needed
  assert.equal(buildAutoRoutingConfig(fastapi, false), null);

  const flask = detectProjectRuntime({
    filePaths: ["requirements.txt", "app.py"],
    requirementsTxtRaw: "Flask>=3.0\n",
  });
  assert.equal(flask.frameworkPreset, "flask");
  assert.equal(flask.displayName, "Python · Flask");

  const django = detectProjectRuntime({
    filePaths: ["requirements.txt", "manage.py", "mysite/wsgi.py"],
    requirementsTxtRaw: "Django==5.1\n",
  });
  assert.equal(django.frameworkPreset, "django");
  assert.equal(django.entrypoint, "mysite/wsgi.py");

  const genericPy = detectProjectRuntime({
    filePaths: ["requirements.txt", "main.py"],
    requirementsTxtRaw: "requests==2.32.0\n",
  });
  assert.equal(genericPy.language, "python");
  assert.equal(genericPy.frameworkPreset, null);
  const autoCfg = buildAutoRoutingConfig(genericPy, false);
  assert.ok(autoCfg && autoCfg.includes("@vercel/python"));
  assert.equal(buildAutoRoutingConfig(genericPy, true), null);
});

test("detectProjectRuntime detects Go, Ruby, and Rust", () => {
  assert.equal(
    detectProjectRuntime({ filePaths: ["go.mod", "api/hello.go"] }).displayName,
    "Go · HTTP API"
  );
  assert.equal(
    detectProjectRuntime({ filePaths: ["Gemfile", "api/hello.rb"] }).displayName,
    "Ruby · HTTP API"
  );
  assert.equal(
    detectProjectRuntime({ filePaths: ["Cargo.toml", "api/hello.rs"] }).displayName,
    "Rust · Serverless API"
  );
});

test("shouldIgnoreUploadPath skips Python venvs, pycache, pyc, and Rust target", () => {
  assert.equal(shouldIgnoreUploadPath("app/.venv/lib/site-packages/pkg.py"), true);
  assert.equal(shouldIgnoreUploadPath("venv/bin/python"), true);
  assert.equal(shouldIgnoreUploadPath("src/__pycache__/main.cpython-312.pyc"), true);
  assert.equal(shouldIgnoreUploadPath("main.pyc"), true);
  assert.equal(shouldIgnoreUploadPath("target/debug/app"), true);
  assert.equal(shouldIgnoreUploadPath("app/main.py"), false);
  assert.equal(
    detectFriendlyStack(null, {
      filePaths: ["requirements.txt", "main.py"],
      requirementsTxtRaw: "fastapi",
    }),
    "Python · FastAPI"
  );
});

test("buildDeterministicExplanation handles Python ModuleNotFoundError cleanly", () => {
  const res = buildDeterministicExplanation({
    status: "failed",
    projectName: "My FastAPI Service",
    source: "github",
    framework: "fastapi",
    logs: ["ModuleNotFoundError: No module named 'httpx'"],
  });
  assert.equal(res.category, "Python Dependency Error");
  assert.match(res.headline, /httpx/);
  assert.ok(res.glossary.some((g) => g.term.includes("ModuleNotFoundError")));
});
