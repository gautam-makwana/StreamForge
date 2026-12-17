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

test("verifyWebhookSignature validates exact raw Buffer payloads", () => {
  const secret = "whsec_raw_secret";
  const rawBuffer = Buffer.from(
    '{"provider":"stripe","eventId":"evt_raw","eventType":"invoice.paid"}',
    "utf8"
  );
  const sig = crypto
    .createHmac("sha256", secret)
    .update(rawBuffer)
    .digest("hex");

  assert.equal(
    verifyWebhookSignature({ payload: rawBuffer, signature: sig, secret }),
    true
  );
  assert.equal(
    verifyWebhookSignature({
      payload: Buffer.from(rawBuffer.toString("utf8") + " "),
      signature: sig,
      secret,
    }),
    false
  );
});
