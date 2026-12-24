import test from "node:test";
import assert from "node:assert/strict";

import {
  getSafeHref,
  parseInlineTokens,
  parseMessageBlocks,
  sanitizeCopyCode,
  stripMarkdownForCopy,
} from "../lib/ai-message-parser.ts";

test("sanitizeCopyCode removes leading shell prompts without breaking PowerShell vars or redirection", () => {
  const bash = sanitizeCopyCode("\n$ npm install\n$ echo ok > out.txt\n  $ npm run build\n", "bash");
  assert.equal(bash, "npm install\necho ok > out.txt\nnpm run build");

  const ps = sanitizeCopyCode("$env:NODE_ENV='production'\n> npx next build", "powershell");
  assert.equal(ps, "$env:NODE_ENV='production'\nnpx next build");

  const ts = sanitizeCopyCode("\nconst x = 1;\n\n", "ts");
  assert.equal(ts, "const x = 1;");
});

test("parseMessageBlocks parses headings, nested lists, code blocks, and tables cleanly", () => {
  const sample = [
    "### Active Projects",
    "**Current Count:** 1",
    "",
    "1. **Project:** `studio-site`",
    "  * **Status:** Success",
    "  * **Branch:** `main`",
    "",
    "```bash",
    "$ npm install next@16.5.3",
    "$ npm run build",
    "```",
    "",
    "| Check | Result |",
    "| --- | --- |",
    "| Typecheck | Pass |",
  ].join("\n");

  const blocks = parseMessageBlocks(sample);
  assert.equal(blocks[0].type, "heading");
  assert.equal(blocks[0].level, 3);
  assert.equal(blocks[0].text, "Active Projects");

  assert.equal(blocks[1].type, "paragraph");

  assert.equal(blocks[2].type, "list");
  assert.equal(blocks[2].ordered, true);
  assert.equal(blocks[2].items.length, 3);
  assert.equal(blocks[2].items[1].indent, 1);

  assert.equal(blocks[3].type, "code");
  assert.equal(blocks[3].language, "bash");
  assert.equal(blocks[3].copyText, "npm install next@16.5.3\nnpm run build");

  assert.equal(blocks[4].type, "table");
  assert.deepEqual(blocks[4].headers, ["Check", "Result"]);
  assert.deepEqual(blocks[4].rows, [["Typecheck", "Pass"]]);
});

test("parseInlineTokens parses bold, inline code, links, and rejects unsafe protocols", () => {
  const tokens = parseInlineTokens("Run `npm run build`, see **Docs** at [Dash](/dashboard) or [Bad](javascript:alert(1)).");
  assert.ok(tokens.some((t) => t.type === "code" && t.value === "npm run build"));
  assert.ok(tokens.some((t) => t.type === "bold" && t.value === "Docs"));
  assert.ok(tokens.some((t) => t.type === "link" && t.href === "/dashboard"));
  assert.ok(!tokens.some((t) => t.type === "link" && t.href?.includes("javascript")));

  assert.equal(getSafeHref("https://pipeline-xr.app/docs"), "https://pipeline-xr.app/docs");
  assert.equal(getSafeHref("/dashboard"), "/dashboard");
  assert.equal(getSafeHref("//evil.example"), null);
  assert.equal(getSafeHref("javascript:alert(1)"), null);
});

test("stripMarkdownForCopy outputs clean readable text with exact runnable commands", () => {
  const raw = "### Fix\nRun **this**:\n```bash\n$ npm run build\n```";
  const plain = stripMarkdownForCopy(raw);
  assert.equal(plain, "Fix\n\nRun this:\n\nnpm run build");
});
