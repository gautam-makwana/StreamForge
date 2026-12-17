import crypto from "node:crypto";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { WebhookEvent } from "../models/webhookEvent.model.js";
import { Subscription } from "../models/subscription.model.js";

const EVENT_STATUS_MAP = {
  "subscription.activated": "active",
  "invoice.paid": "active",
  "invoice.payment_failed": "past_due",
  "subscription.canceled": "canceled",
  "subscription.expired": "expired",
};

/** Verifies an HMAC-SHA256 webhook signature against raw Buffer, string, or JSON payload. */
export const verifyWebhookSignature = ({ payload, signature, secret }) => {
  if (!signature || !secret) return false;

  let rawData;
  if (Buffer.isBuffer(payload) || typeof payload === "string") {
    rawData = payload;
  } else {
    rawData = JSON.stringify(payload || {});
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawData)
    .digest("hex");

  const sigBuf = Buffer.from(String(signature));
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, expBuf);
};

const parseWebhookBody = (rawBody) => {
  if (Buffer.isBuffer(rawBody)) {
    try {
      return JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new ApiError(400, "Invalid JSON webhook payload");
    }
  }
  return rawBody || {};
};

/**
 * Processes payment gateway webhooks idempotently:
 * 1. Verifies HMAC-SHA256 signature against exact raw request bytes.
 * 2. Deduplicates via `(provider, eventId)` unique index in `webhook_events`.
 * 3. Updates `subscriptions` membership state.
 */
const handlePaymentWebhook = asyncHandler(async (req, res) => {
  const signature =
    req.headers["x-razorpay-signature"] || req.headers["stripe-signature"];
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;

  if (!verifyWebhookSignature({ payload: req.body, signature, secret })) {
    throw new ApiError(401, "Invalid webhook signature");
  }

  const {
    provider = "razorpay",
    eventId,
    eventType,
    data = {},
  } = parseWebhookBody(req.body);

  if (!eventId || !eventType) {
    throw new ApiError(400, "eventId and eventType are required");
  }

  const existingEvent = await WebhookEvent.findOne({ provider, eventId });
  if (existingEvent) {
    return res
      .status(200)
      .json(
        new ApiResponse(
          200,
          { duplicate: true, eventId },
          "Webhook event already processed"
        )
      );
  }

  const nextStatus = EVENT_STATUS_MAP[eventType];
  if (nextStatus && data.subscriberId && data.channelId) {
    const updateFields = {
      status: nextStatus,
      provider,
      ...(data.tierLevel !== undefined
        ? { tierLevel: Number(data.tierLevel) }
        : {}),
      ...(data.amountPaid !== undefined
        ? { amountPaid: Number(data.amountPaid) }
        : {}),
      ...(data.externalSubscriptionId
        ? { externalSubscriptionId: data.externalSubscriptionId }
        : {}),
      ...(data.currentPeriodEnd
        ? { currentPeriodEnd: new Date(data.currentPeriodEnd) }
        : {}),
      ...(nextStatus === "canceled" ? { canceledAt: new Date() } : {}),
    };

    await Subscription.findOneAndUpdate(
      { subscriber: data.subscriberId, channel: data.channelId },
      { $set: updateFields },
      { upsert: true, new: true }
    );
  }

  await WebhookEvent.create({
    provider,
    eventId,
    eventType,
    status: "processed",
  });

  return res
    .status(200)
    .json(
      new ApiResponse(200, { processed: true, eventId }, "Webhook processed")
    );
});

export { handlePaymentWebhook };
