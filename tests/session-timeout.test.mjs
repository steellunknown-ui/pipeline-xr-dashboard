import test from "node:test";
import assert from "node:assert/strict";
import {
  SESSION_TTL_SECONDS,
  createSessionExpiryToken,
  verifySessionExpiryToken,
} from "../lib/session-timeout.ts";

test("session timeout token validates within 10h TTL and rejects tampered or expired tokens", async () => {
  assert.equal(SESSION_TTL_SECONDS, 36000);
  const secret = "test-session-secret-123";
  const token = await createSessionExpiryToken("user-abc", 60, secret);

  const valid = await verifySessionExpiryToken(token, "user-abc", secret);
  assert.equal(valid.valid, true);
  assert.equal(valid.userId, "user-abc");

  const wrongUser = await verifySessionExpiryToken(token, "user-xyz", secret);
  assert.equal(wrongUser.valid, false);

  const tampered = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
  const badSig = await verifySessionExpiryToken(tampered, "user-abc", secret);
  assert.equal(badSig.valid, false);

  const expiredToken = await createSessionExpiryToken("user-abc", -10, secret);
  const expiredCheck = await verifySessionExpiryToken(expiredToken, "user-abc", secret);
  assert.equal(expiredCheck.valid, false);
  assert.equal(expiredCheck.expired, true);
});
