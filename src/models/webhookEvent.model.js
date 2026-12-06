import mongoose, { Schema } from "mongoose";

const webhookEventSchema = new Schema(
  {
    provider: {
      type: String,
      enum: ["razorpay", "stripe"],
      required: true,
    },
    eventId: {
      type: String,
      required: true,
    },
    eventType: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ["processed", "failed"],
      default: "processed",
    },
    processedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export const WebhookEvent = mongoose.model("WebhookEvent", webhookEventSchema);
