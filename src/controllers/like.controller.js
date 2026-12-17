import mongoose from "mongoose";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Like } from "../models/like.model.js";
import { Video } from "../models/video.model.js";
import { Comment } from "../models/comment.model.js";
import { Tweet } from "../models/tweet.model.js";

const toggleTargetLike = async ({ Model, field, targetId, userId, label }) => {
  if (!mongoose.Types.ObjectId.isValid(targetId)) {
    throw new ApiError(400, `Invalid ${label} ID`);
  }

  const targetExists = await Model.exists({ _id: targetId });
  if (!targetExists) {
    throw new ApiError(404, `${label} not found`);
  }

  const filter = { [field]: targetId, likedBy: userId };
  const existing = await Like.findOne(filter);

  if (existing) {
    await Like.findByIdAndDelete(existing._id);
    return { liked: false };
  }

  await Like.create(filter);
  return { liked: true };
};

/** Toggles a like on a video for the authenticated user. */
const toggleVideoLike = asyncHandler(async (req, res) => {
  const result = await toggleTargetLike({
    Model: Video,
    field: "video",
    targetId: req.params.videoId,
    userId: req.user._id,
    label: "Video",
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, "Video like toggled"));
});

/** Toggles a like on a comment for the authenticated user. */
const toggleCommentLike = asyncHandler(async (req, res) => {
  const result = await toggleTargetLike({
    Model: Comment,
    field: "comment",
    targetId: req.params.commentId,
    userId: req.user._id,
    label: "Comment",
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, "Comment like toggled"));
});

/** Toggles a like on a community tweet for the authenticated user. */
const toggleTweetLike = asyncHandler(async (req, res) => {
  const result = await toggleTargetLike({
    Model: Tweet,
    field: "tweet",
    targetId: req.params.tweetId,
    userId: req.user._id,
    label: "Tweet",
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, "Tweet like toggled"));
});

/** Lists published videos liked by the authenticated user. */
const getLikedVideos = asyncHandler(async (req, res) => {
  const likedVideos = await Like.aggregate([
    {
      $match: {
        likedBy: new mongoose.Types.ObjectId(req.user._id),
        video: { $ne: null },
      },
    },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "videos",
        localField: "video",
        foreignField: "_id",
        as: "video",
        pipeline: [
          { $match: { isPublished: true } },
          {
            $lookup: {
              from: "users",
              localField: "owner",
              foreignField: "_id",
              as: "owner",
              pipeline: [{ $project: { username: 1, fullName: 1, avatar: 1 } }],
            },
          },
          { $addFields: { owner: { $first: "$owner" } } },
        ],
      },
    },
    { $addFields: { video: { $first: "$video" } } },
    { $match: { video: { $ne: null } } },
    { $replaceRoot: { newRoot: "$video" } },
  ]);

  return res
    .status(200)
    .json(
      new ApiResponse(200, likedVideos, "Liked videos fetched successfully")
    );
});

export { toggleVideoLike, toggleCommentLike, toggleTweetLike, getLikedVideos };
