import mongoose from "mongoose";
import { Video } from "../models/video.model.js";
import { Subscription } from "../models/subscription.model.js";

/** Aggregates published video count, total views, active paid members, and estimated earnings. */
export const getCreatorDashboardStats = async (creatorId) => {
  const ownerId = new mongoose.Types.ObjectId(creatorId);

  const [videoStats] = await Video.aggregate([
    { $match: { owner: ownerId, isPublished: true } },
    {
      $group: {
        _id: null,
        totalPublishedVideos: { $sum: 1 },
        totalViews: { $sum: "$views" },
      },
    },
  ]);

  const [subscriptionStats] = await Subscription.aggregate([
    {
      $match: {
        channel: ownerId,
        status: "active",
        tierLevel: { $gte: 1 },
      },
    },
    {
      $group: {
        _id: null,
        activePaidSubscribers: { $sum: 1 },
        estimatedEarningsInPaise: { $sum: "$amountPaid" },
      },
    },
  ]);

  return {
    totalPublishedVideos: videoStats?.totalPublishedVideos || 0,
    totalViews: videoStats?.totalViews || 0,
    activePaidSubscribers: subscriptionStats?.activePaidSubscribers || 0,
    estimatedEarningsInPaise: subscriptionStats?.estimatedEarningsInPaise || 0,
  };
};
