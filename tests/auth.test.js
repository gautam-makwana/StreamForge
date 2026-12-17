import test from "node:test";
import assert from "node:assert/strict";
import { hashToken, parseExpiryToMs } from "../src/services/token.service.js";
import { requireRole } from "../src/middlewares/authorize.middleware.js";

test("hashToken produces deterministic SHA-256 hex digest", () => {
  const a = hashToken("sample-refresh-token");
  const b = hashToken("sample-refresh-token");
  const c = hashToken("other-token");
  assert.equal(a.length, 64);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test("parseExpiryToMs parses duration strings accurately", () => {
  assert.equal(parseExpiryToMs("10d"), 10 * 24 * 60 * 60 * 1000);
  assert.equal(parseExpiryToMs("2h"), 2 * 60 * 60 * 1000);
  assert.equal(parseExpiryToMs("15m"), 15 * 60 * 1000);
});

test("requireRole enforces authentication and role allowlist", () => {
  const mw = requireRole("creator", "admin");

  assert.throws(() => mw({}, {}, () => {}), { statusCode: 401 });
  assert.throws(() => mw({ user: { role: "viewer" } }, {}, () => {}), {
    statusCode: 403,
  });

  let nextCalled = false;
  mw({ user: { role: "creator" } }, {}, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
});
