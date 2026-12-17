import crypto from "node:crypto";
import mongoose from "mongoose";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Subscription } from "../models/subscription.model.js";
import { User } from "../models/user.model.js";

const ensureValidObjectId = (id, label = "ID") => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, `Invalid ${label}`);
  }
};

/** Toggles a free channel subscription without affecting paid memberships. */
const toggleSubscription = asyncHandler(async (req, res) => {
  const { channelId } = req.params;
  ensureValidObjectId(channelId, "channel ID");

  if (String(channelId) === String(req.user._id)) {
    throw new ApiError(400, "You cannot subscribe to your own channel");
  }

  const channel = await User.findById(channelId).select("_id");
  if (!channel) {
    throw new ApiError(404, "Channel not found");
  }

  const existing = await Subscription.findOne({
    subscriber: req.user._id,
    channel: channelId,
  });


  if (existing && existing.tierLevel >= 1 && existing.status === "active") {
    throw new ApiError(
      400,
      "Active paid membership cannot be removed via free toggle; cancel membership instead"
    );
  }

  if (!existing) {
    const created = await Subscription.create({
      subscriber: req.user._id,
      channel: channelId,
      status: "active",
      tierLevel: 0,
      amountPaid: 0,
      provider: "free",
    });
    return res
      .status(200)
      .json(
        new ApiResponse(
          200,
          { subscribed: true, subscription: created },
          "Subscribed to channel"
        )
      );
  }

  const nextStatus = existing.status === "active" ? "canceled" : "active";
  existing.status = nextStatus;
  existing.canceledAt = nextStatus === "canceled" ? new Date() : undefined;
  await existing.save();

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { subscribed: nextStatus === "active", subscription: existing },
        nextStatus === "active"
          ? "Subscribed to channel"
          : "Unsubscribed from channel"
      )
    );
});

/** Lists the authenticated user's subscriptions or paid memberships. */
const getMySubscriptions = asyncHandler(async (req, res) => {
  const filter = { subscriber: req.user._id };

  if (req.query.paid === "true") {
    filter.tierLevel = { $gte: 1 };
  } else {
    filter.status = "active";
  }

  const subscriptions = await Subscription.find(filter)
    .populate("channel", "username fullName avatar")
    .sort({ updatedAt: -1 });

  return res
    .status(200)
    .json(
      new ApiResponse(200, subscriptions, "Subscriptions fetched successfully")
    );
});

/** Returns the authenticated user's subscription entitlement for a channel. */
const getChannelSubscriptionStatus = asyncHandler(async (req, res) => {
  const { channelId } = req.params;
  ensureValidObjectId(channelId, "channel ID");

  const subscription = await Subscription.findOne({
    subscriber: req.user._id,
    channel: channelId,
  });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        subscription || { status: "none", tierLevel: 0 },
        "Subscription status fetched"
      )
    );
});

/** Creates a server-validated membership checkout session using creator plan pricing. */
const createMembershipCheckout = asyncHandler(async (req, res) => {
  const { channelId, tierLevel, provider = "razorpay" } = req.body || {};
  ensureValidObjectId(channelId, "channel ID");

  const level = Number(tierLevel);
  if (!level || level < 1) {
    throw new ApiError(400, "Valid paid tierLevel (>= 1) is required");
  }

  if (!["razorpay", "stripe"].includes(provider)) {
    throw new ApiError(400, "Unsupported payment provider");
  }

  if (String(channelId) === String(req.user._id)) {
    throw new ApiError(400, "Cannot purchase membership for your own channel");
  }

  const channel = await User.findById(channelId).select(
    "username fullName creatorTierPlans"
  );
  if (!channel) {
    throw new ApiError(404, "Channel not found");
  }

  const plan = channel.creatorTierPlans?.find((p) => p.tierLevel === level);
  if (!plan) {
    throw new ApiError(404, "Selected membership tier does not exist");
  }

  const sessionId = `chk_${crypto.randomUUID()}`;

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        sessionId,
        provider,
        channelId: channel._id,
        channelUsername: channel.username,
        tierLevel: plan.tierLevel,
        planName: plan.name,
        amountInPaise: plan.priceInPaise,
        billingCycle: plan.billingCycle,
        currency: "INR",
      },
      "Checkout session created"
    )
  );
});

/** Marks an active paid membership as canceled for the authenticated user. */
const cancelMembership = asyncHandler(async (req, res) => {
  const { channelId } = req.params;
  ensureValidObjectId(channelId, "channel ID");

  const subscription = await Subscription.findOne({
    subscriber: req.user._id,
    channel: channelId,
    tierLevel: { $gte: 1 },
    status: { $in: ["active", "past_due"] },
  });

  if (!subscription) {
    throw new ApiError(404, "Active paid membership not found");
  }

  subscription.status = "canceled";
  subscription.canceledAt = new Date();
  await subscription.save();

  return res
    .status(200)
    .json(
      new ApiResponse(200, subscription, "Membership canceled successfully")
    );
});

export {
  toggleSubscription,
  getMySubscriptions,
  getChannelSubscriptionStatus,
  createMembershipCheckout,
  cancelMembership,
};
