import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";

const { pingWebsite, runSmokeCheck } = await import("../app/dashboard/actions/health.ts");

test("cleanup: scratch files, mock ws-server, and dead scripts are removed", () => {
  assert.equal(fs.existsSync(path.resolve("D:/pipeline-xr/scratch.js")), false);
  assert.equal(fs.existsSync(path.resolve("D:/pipeline-xr/lib/Untitled-1.txt")), false);
  assert.equal(fs.existsSync(path.resolve("D:/pipeline-xr/server/ws-server.js")), false);
  const pkg = JSON.parse(fs.readFileSync(path.resolve("D:/pipeline-xr/package.json"), "utf8"));
  assert.equal(pkg.scripts["runner:build"], undefined);
});

test("health: pingWebsite and runSmokeCheck verify live HTTP server response & title", async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<html><head><title>Pipeline XR Deployed App</title></head><body>Live!</body></html>");
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const url = `http://127.0.0.1:${addr.port}/`;

  try {
    const ping = await pingWebsite(url);
    assert.equal(ping.success, true);
    assert.equal(ping.ok, true);
    assert.equal(ping.status, 200);
    assert.equal(typeof ping.responseTime, "number");

    const smoke = await runSmokeCheck(url);
    assert.equal(smoke.success, true);
    assert.equal(smoke.ok, true);
    assert.equal(smoke.status, 200);
    assert.equal(smoke.pageTitle, "Pipeline XR Deployed App");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
