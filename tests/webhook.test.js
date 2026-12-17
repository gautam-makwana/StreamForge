import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { verifyWebhookSignature } from "../src/controllers/webhook.controller.js";

test("verifyWebhookSignature validates matching HMAC-SHA256 signatures", () => {
  const secret = "whsec_test_secret";
  const payload = {
    provider: "razorpay",
    eventId: "evt_123",
    eventType: "invoice.paid",
  };
  const sig = crypto
    .createHmac("sha256", secret)
    .update(JSON.stringify(payload))
    .digest("hex");

  assert.equal(
    verifyWebhookSignature({ payload, signature: sig, secret }),
    true
  );
  assert.equal(
    verifyWebhookSignature({ payload, signature: "tampered_sig", secret }),
    false
  );
  assert.equal(
    verifyWebhookSignature({ payload, signature: sig, secret: "" }),
    false
  );
});
