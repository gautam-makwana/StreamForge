import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { User } from "../models/user.model.js";
import { Video } from "../models/video.model.js";
import { Subscription } from "../models/subscription.model.js";
import { getCreatorDashboardStats } from "../services/analytics.service.js";

/** Activates creator role for the authenticated viewer via server-controlled onboarding. */
const onboardCreator = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("-password");
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (user.role === "viewer") {
    user.role = "creator";
  }

  if (Array.isArray(req.body?.creatorTierPlans)) {
    user.creatorTierPlans = req.body.creatorTierPlans;
  }

  await user.save();

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Creator profile activated"));
});

/** Returns creator studio dashboard totals for the authenticated creator. */
const getCreatorDashboard = asyncHandler(async (req, res) => {
  const stats = await getCreatorDashboardStats(req.user._id);

  return res
    .status(200)
    .json(
      new ApiResponse(200, stats, "Creator dashboard fetched successfully")
    );
});

/** Lists all videos owned by the creator, including unpublished drafts. */
const getCreatorVideos = asyncHandler(async (req, res) => {
  const videos = await Video.find({ owner: req.user._id }).sort({
    createdAt: -1,
  });

  return res
    .status(200)
    .json(new ApiResponse(200, videos, "Creator videos fetched successfully"));
});

/** Lists the creator's configured membership tier plans. */
const getCreatorTiers = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("creatorTierPlans");
  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        user?.creatorTierPlans || [],
        "Creator tiers fetched successfully"
      )
    );
});

/** Adds a new membership tier plan to the creator's profile. */
const createCreatorTier = asyncHandler(async (req, res) => {
  const {
    tierLevel,
    name,
    priceInPaise,
    billingCycle = "monthly",
    benefits = [],
  } = req.body || {};

  const level = Number(tierLevel);
  const price = Number(priceInPaise);

  if (
    !level ||
    level < 1 ||
    !name?.trim() ||
    Number.isNaN(price) ||
    price < 0
  ) {
    throw new ApiError(
      400,
      "Valid tierLevel (>= 1), name, and priceInPaise (>= 0) are required"
    );
  }

  const user = await User.findById(req.user._id).select("creatorTierPlans");
  if (user.creatorTierPlans.some((p) => p.tierLevel === level)) {
    throw new ApiError(409, `Tier level ${level} already exists`);
  }

  user.creatorTierPlans.push({
    tierLevel: level,
    name: name.trim(),
    priceInPaise: price,
    billingCycle,
    benefits: Array.isArray(benefits) ? benefits : [],
  });

  await user.save();

  return res
    .status(201)
    .json(
      new ApiResponse(
        201,
        user.creatorTierPlans,
        "Creator tier created successfully"
      )
    );
});

/** Updates an existing membership tier plan by `tierLevel`. */
const updateCreatorTier = asyncHandler(async (req, res) => {
  const level = Number(req.params.tierLevel);
  const user = await User.findById(req.user._id).select("creatorTierPlans");
  const plan = user?.creatorTierPlans?.find((p) => p.tierLevel === level);

  if (!plan) {
    throw new ApiError(404, "Creator tier plan not found");
  }

  const { name, priceInPaise, billingCycle, benefits } = req.body || {};
  if (name !== undefined) plan.name = String(name).trim();
  if (priceInPaise !== undefined)
    plan.priceInPaise = Math.max(0, Number(priceInPaise));
  if (billingCycle !== undefined) plan.billingCycle = billingCycle;
  if (Array.isArray(benefits)) plan.benefits = benefits;

  await user.save();

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        user.creatorTierPlans,
        "Creator tier updated successfully"
      )
    );
});

/** Lists paid members subscribed to the creator's channel with safe profile fields. */
const getCreatorMembers = asyncHandler(async (req, res) => {
  const statusFilter = req.query.status;
  const filter = {
    channel: req.user._id,
    tierLevel: { $gte: 1 },
    ...(statusFilter ? { status: statusFilter } : {}),
  };

  const members = await Subscription.find(filter)
    .populate("subscriber", "username fullName avatar")
    .select("subscriber status tierLevel amountPaid currentPeriodEnd createdAt")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(
      new ApiResponse(200, members, "Creator members fetched successfully")
    );
});

export {
  onboardCreator,
  getCreatorDashboard,
  getCreatorVideos,
  getCreatorTiers,
  createCreatorTier,
  updateCreatorTier,
  getCreatorMembers,
};
