import mongoose from "mongoose";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Tweet } from "../models/tweet.model.js";

const ensureValidObjectId = (id, label = "ID") => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, `Invalid ${label}`);
  }
};

/** Lists community posts, optionally filtered by channel `owner`. */
const getChannelTweets = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.owner) {
    ensureValidObjectId(req.query.owner, "owner ID");
    filter.owner = req.query.owner;
  }

  const tweets = await Tweet.find(filter)
    .populate("owner", "username fullName avatar")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new ApiResponse(200, tweets, "Community posts fetched successfully"));
});

/** Creates a community post for a creator or admin. */
const createTweet = asyncHandler(async (req, res) => {
  const { content } = req.body || {};
  if (!content?.trim()) {
    throw new ApiError(400, "Post content is required");
  }

  const tweet = await Tweet.create({
    content: content.trim(),
    owner: req.user._id,
  });

  return res
    .status(201)
    .json(new ApiResponse(201, tweet, "Community post created successfully"));
});

/** Updates an owned community post. */
const updateTweet = asyncHandler(async (req, res) => {
  const { tweetId } = req.params;
  ensureValidObjectId(tweetId, "tweet ID");

  const { content } = req.body || {};
  if (!content?.trim()) {
    throw new ApiError(400, "Post content is required");
  }

  const tweet = await Tweet.findById(tweetId);
  if (!tweet) {
    throw new ApiError(404, "Community post not found");
  }

  if (String(tweet.owner) !== String(req.user._id)) {
    throw new ApiError(403, "Forbidden: you do not own this post");
  }

  tweet.content = content.trim();
  await tweet.save();

  return res
    .status(200)
    .json(new ApiResponse(200, tweet, "Community post updated successfully"));
});

/** Deletes an owned community post (or any post by admin). */
const deleteTweet = asyncHandler(async (req, res) => {
  const { tweetId } = req.params;
  ensureValidObjectId(tweetId, "tweet ID");

  const tweet = await Tweet.findById(tweetId);
  if (!tweet) {
    throw new ApiError(404, "Community post not found");
  }

  const isOwner = String(tweet.owner) === String(req.user._id);
  const isAdmin = req.user.role === "admin";
  if (!isOwner && !isAdmin) {
    throw new ApiError(403, "Forbidden: you do not own this post");
  }

  await Tweet.findByIdAndDelete(tweetId);

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "Community post deleted successfully"));
});

export { getChannelTweets, createTweet, updateTweet, deleteTweet };
