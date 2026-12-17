import fs from "node:fs";
import mongoose from "mongoose";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Video } from "../models/video.model.js";
import { Subscription } from "../models/subscription.model.js";
import { WatchProgress } from "../models/watchProgress.model.js";
import {
  uploadMediaAsset,
  deleteMediaAsset,
  rollbackMediaAssets,
} from "../services/media.service.js";
import {
  canAccessVideo,
  sanitizeVideoForResponse,
} from "../services/entitlement.service.js";
import {
  createDirectUploadSignature,
  createSignedVideoUrl,
} from "../utils/cloudinary.js";

const ALLOWED_SORT_FIELDS = new Set(["createdAt", "views", "duration"]);
const ALLOWED_VISIBILITIES = new Set([
  "public",
  "subscribers_only",
  "tier_locked",
]);

const removeTempFile = (filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
};

const ensureValidObjectId = (id, label = "ID") => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, `Invalid ${label}`);
  }
};

const ensureVideoOwnerOrAdmin = (video, user) => {
  const isOwner = String(video.owner) === String(user?._id);
  const isAdmin = user?.role === "admin";
  if (!isOwner && !isAdmin) {
    throw new ApiError(403, "Forbidden: you do not own this video");
  }
};

/** Publishes a new video with multipart `videoFile` and `thumbnail` uploads. */
const publishVideo = asyncHandler(async (req, res) => {
  const {
    title,
    description,
    visibility = "public",
    requiredTierLevel = 0,
    isPublished = true,
    duration,
  } = req.body || {};

  const videoLocalPath = req.files?.videoFile?.[0]?.path;
  const thumbnailLocalPath = req.files?.thumbnail?.[0]?.path;
  const uploadedAssets = [];

  try {
    if (!title?.trim() || !description?.trim()) {
      throw new ApiError(400, "Title and description are required");
    }

    if (!ALLOWED_VISIBILITIES.has(visibility)) {
      throw new ApiError(400, "Invalid visibility option");
    }

    const tierLevel = Number(requiredTierLevel) || 0;
    if (visibility === "tier_locked" && tierLevel < 1) {
      throw new ApiError(
        400,
        "requiredTierLevel must be at least 1 for tier_locked videos"
      );
    }

    if (!videoLocalPath || !thumbnailLocalPath) {
      throw new ApiError(400, "Video file and thumbnail are required");
    }

    const uploadedVideo = await uploadMediaAsset(videoLocalPath);
    if (!uploadedVideo) {
      throw new ApiError(500, "Failed to upload video file");
    }
    uploadedAssets.push({
      publicId: uploadedVideo.publicId,
      resourceType: "video",
    });

    const uploadedThumbnail = await uploadMediaAsset(thumbnailLocalPath);
    if (!uploadedThumbnail) {
      throw new ApiError(500, "Failed to upload thumbnail");
    }
    uploadedAssets.push({
      publicId: uploadedThumbnail.publicId,
      resourceType: "image",
    });

    const parsedIsPublished =
      typeof isPublished === "string"
        ? isPublished !== "false"
        : Boolean(isPublished);

    const video = await Video.create({
      videoFile: {
        url: uploadedVideo.url,
        publicId: uploadedVideo.publicId,
      },
      thumbnail: {
        url: uploadedThumbnail.url,
        publicId: uploadedThumbnail.publicId,
      },
      title: title.trim(),
      description: description.trim(),
      duration: uploadedVideo.duration || Number(duration) || 0,
      visibility,
      requiredTierLevel: visibility === "tier_locked" ? tierLevel : 0,
      isPublished: parsedIsPublished,
      owner: req.user._id,
    });

    return res
      .status(201)
      .json(new ApiResponse(201, video, "Video published successfully"));
  } catch (error) {
    removeTempFile(videoLocalPath);
    removeTempFile(thumbnailLocalPath);
    await rollbackMediaAssets(uploadedAssets);
    throw error;
  }
});

/** Lists paginated published videos with search, sorting, and safe lock state. */
const getAllVideos = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 12,
    query,
    sortBy = "createdAt",
    sortType = "desc",
    owner,
    following,
  } = req.query;

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(50, Math.max(1, Number(limit) || 12));
  const safeSortBy = ALLOWED_SORT_FIELDS.has(sortBy) ? sortBy : "createdAt";
  const sortOrder = sortType === "asc" ? 1 : -1;

  const matchStage = { isPublished: true };

  if (query?.trim()) {
    const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    matchStage.$or = [
      { title: { $regex: escaped, $options: "i" } },
      { description: { $regex: escaped, $options: "i" } },
    ];
  }

  if (owner) {
    ensureValidObjectId(owner, "owner ID");
    matchStage.owner = new mongoose.Types.ObjectId(owner);
  }

  if (following === "true") {
    if (!req.user?._id) {
      throw new ApiError(401, "Authentication required for following feed");
    }
    const activeSubs = await Subscription.find({
      subscriber: req.user._id,
      status: "active",
    }).select("channel");
    matchStage.owner = {
      $in: activeSubs.map((s) => s.channel),
    };
  }

  const aggregate = Video.aggregate([
    { $match: matchStage },
    { $sort: { [safeSortBy]: sortOrder } },
    {
      $lookup: {
        from: "users",
        localField: "owner",
        foreignField: "_id",
        as: "owner",
        pipeline: [
          {
            $project: {
              username: 1,
              fullName: 1,
              avatar: 1,
            },
          },
        ],
      },
    },
    {
      $addFields: {
        owner: { $first: "$owner" },
      },
    },
  ]);

  const result = await Video.aggregatePaginate(aggregate, {
    page: pageNum,
    limit: limitNum,
  });

  const sanitizedDocs = await Promise.all(
    result.docs.map(async (videoDoc) => {
      const { allowed } = await canAccessVideo({
        viewer: req.user,
        video: videoDoc,
      });
      return sanitizeVideoForResponse(videoDoc, { allowed });
    })
  );

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { ...result, docs: sanitizedDocs },
        "Videos fetched successfully"
      )
    );
});

/** Fetches a single video by ID, enforcing visibility and membership tier entitlement. */
const getVideoById = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  ensureValidObjectId(videoId, "video ID");

  const video = await Video.findById(videoId).populate(
    "owner",
    "username fullName avatar"
  );

  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  const { allowed, reason } = await canAccessVideo({
    viewer: req.user,
    video,
  });

  if (!allowed) {
    return res.status(403).json(
      new ApiResponse(
        403,
        {
          video: sanitizeVideoForResponse(video, { allowed: false }),
          reason,
        },
        "Access restricted for this video"
      )
    );
  }

  let watchProgress = null;
  if (req.user?._id) {
    watchProgress = await WatchProgress.findOne({
      user: req.user._id,
      video: video._id,
    }).select("watchedSeconds completed lastWatchedAt");
  }

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        video: sanitizeVideoForResponse(video, {
          allowed: true,
          signPlaybackUrl: (publicId, fallbackUrl) =>
            createSignedVideoUrl(publicId, fallbackUrl, 3600),
        }),
        watchProgress,
      },
      "Video fetched successfully"
    )
  );
});

/** Updates metadata, visibility, or thumbnail for an owned video. */
const updateVideo = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  ensureValidObjectId(videoId, "video ID");

  const video = await Video.findById(videoId);
  if (!video) {
    removeTempFile(req.file?.path);
    throw new ApiError(404, "Video not found");
  }

  ensureVideoOwnerOrAdmin(video, req.user);

  const { title, description, visibility, requiredTierLevel, isPublished } =
    req.body || {};

  const updates = {};
  if (title !== undefined) updates.title = String(title).trim();
  if (description !== undefined)
    updates.description = String(description).trim();
  if (visibility !== undefined) {
    if (!ALLOWED_VISIBILITIES.has(visibility)) {
      removeTempFile(req.file?.path);
      throw new ApiError(400, "Invalid visibility option");
    }
    updates.visibility = visibility;
  }
  if (requiredTierLevel !== undefined) {
    updates.requiredTierLevel = Math.max(0, Number(requiredTierLevel) || 0);
  }
  if (isPublished !== undefined) {
    updates.isPublished =
      typeof isPublished === "string"
        ? isPublished !== "false"
        : Boolean(isPublished);
  }

  const nextVisibility = updates.visibility ?? video.visibility;
  const nextTier = updates.requiredTierLevel ?? video.requiredTierLevel;
  if (nextVisibility === "tier_locked" && nextTier < 1) {
    removeTempFile(req.file?.path);
    throw new ApiError(
      400,
      "requiredTierLevel must be at least 1 for tier_locked videos"
    );
  }

  let newThumbnail = null;
  const oldThumbnailPublicId = video.thumbnail?.publicId;

  if (req.file?.path) {
    newThumbnail = await uploadMediaAsset(req.file.path);
    if (!newThumbnail) {
      throw new ApiError(500, "Failed to upload thumbnail");
    }
    updates.thumbnail = {
      url: newThumbnail.url,
      publicId: newThumbnail.publicId,
    };
  }

  try {
    const updated = await Video.findByIdAndUpdate(
      videoId,
      { $set: updates },
      { new: true }
    );

    if (newThumbnail && oldThumbnailPublicId) {
      await deleteMediaAsset(oldThumbnailPublicId, "image");
    }

    return res
      .status(200)
      .json(new ApiResponse(200, updated, "Video updated successfully"));
  } catch (error) {
    if (newThumbnail?.publicId) {
      await deleteMediaAsset(newThumbnail.publicId, "image");
    }
    throw error;
  }
});

/** Deletes an owned video and cleans up its video and thumbnail assets. */
const deleteVideo = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  ensureValidObjectId(videoId, "video ID");

  const video = await Video.findById(videoId);
  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  ensureVideoOwnerOrAdmin(video, req.user);

  await Video.findByIdAndDelete(videoId);
  await Promise.allSettled([
    deleteMediaAsset(video.videoFile?.publicId, "video"),
    deleteMediaAsset(video.thumbnail?.publicId, "image"),
  ]);

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "Video deleted successfully"));
});

/** Upserts resumable watch progress for an authenticated, entitled viewer. */
const updateWatchProgress = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  ensureValidObjectId(videoId, "video ID");

  const { watchedSeconds, completed } = req.body || {};
  const seconds = Number(watchedSeconds);

  if (Number.isNaN(seconds) || seconds < 0) {
    throw new ApiError(400, "Valid watchedSeconds is required");
  }

  const video = await Video.findById(videoId);
  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  const { allowed } = await canAccessVideo({ viewer: req.user, video });
  if (!allowed) {
    throw new ApiError(403, "Not entitled to record progress for this video");
  }

  const clampedSeconds =
    video.duration > 0 ? Math.min(seconds, video.duration) : seconds;

  const progress = await WatchProgress.findOneAndUpdate(
    { user: req.user._id, video: video._id },
    {
      $set: {
        watchedSeconds: clampedSeconds,
        completed: Boolean(completed),
        lastWatchedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  );

  return res
    .status(200)
    .json(new ApiResponse(200, progress, "Watch progress saved"));
});

/** Increments the view counter for an entitled video playback. */
const recordVideoView = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  ensureValidObjectId(videoId, "video ID");

  const video = await Video.findById(videoId);
  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  const { allowed } = await canAccessVideo({ viewer: req.user, video });
  if (!allowed) {
    throw new ApiError(403, "Access restricted for this video");
  }

  const updated = await Video.findByIdAndUpdate(
    videoId,
    { $inc: { views: 1 } },
    { new: true }
  ).select("views");

  return res
    .status(200)
    .json(new ApiResponse(200, updated, "Video view recorded"));
});

/** Issues a signed direct-to-Cloudinary upload payload for large creator videos. */
const getDirectUploadSignature = asyncHandler(async (req, res) => {
  const resourceType = req.body?.resourceType === "image" ? "image" : "video";
  const folder =
    resourceType === "image" ? "streamforge/thumbnails" : "streamforge/videos";

  const payload = createDirectUploadSignature({ folder, resourceType });
  if (!payload) {
    throw new ApiError(500, "Cloudinary credentials are not configured");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, payload, "Upload signature generated"));
});

/** Issues a signed direct-to-Cloudinary upload payload for large creator videos. */
const getDirectUploadSignature = asyncHandler(async (req, res) => {
  const resourceType = req.body?.resourceType === "image" ? "image" : "video";
  const folder =
    resourceType === "image"
      ? "streamforge/thumbnails"
      : "streamforge/videos";

  const payload = createDirectUploadSignature({ folder, resourceType });
  if (!payload) {
    throw new ApiError(500, "Cloudinary credentials are not configured");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, payload, "Upload signature generated"));
});

export {
  publishVideo,
  getAllVideos,
  getVideoById,
  updateVideo,
  deleteVideo,
  updateWatchProgress,
  recordVideoView,
  getDirectUploadSignature,
};
