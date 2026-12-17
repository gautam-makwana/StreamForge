import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";

test("GET /api/v1/healthcheck returns 503 degraded when DB is disconnected and includes security headers", async () => {
  const server = app.listen(0);
  try {
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/healthcheck`);
    const body = await res.json();

    assert.equal(res.status, 503);
    assert.equal(body.data.status, "degraded");
    assert.equal(body.data.db, "disconnected");
    assert.ok(res.headers.get("x-request-id"));
    assert.ok(res.headers.get("x-content-type-options"));
  } finally {
    server.close();
  }
});
