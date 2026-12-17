import mongoose from "mongoose";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Playlist } from "../models/playlist.model.js";

const ensureValidObjectId = (id, label = "ID") => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, `Invalid ${label}`);
  }
};

const ensurePlaylistOwner = (playlist, user) => {
  if (String(playlist.owner) !== String(user?._id)) {
    throw new ApiError(403, "Forbidden: you do not own this playlist");
  }
};

/** Creates a playlist owned by the authenticated user. */
const createPlaylist = asyncHandler(async (req, res) => {
  const { name, description, visibility = "private" } = req.body || {};

  if (!name?.trim() || !description?.trim()) {
    throw new ApiError(400, "Playlist name and description are required");
  }

  if (!["private", "public"].includes(visibility)) {
    throw new ApiError(400, "Visibility must be private or public");
  }

  const playlist = await Playlist.create({
    name: name.trim(),
    description: description.trim(),
    visibility,
    owner: req.user._id,
  });

  return res
    .status(201)
    .json(new ApiResponse(201, playlist, "Playlist created successfully"));
});

/** Lists playlists owned by the authenticated user. */
const getMyPlaylists = asyncHandler(async (req, res) => {
  const playlists = await Playlist.find({ owner: req.user._id }).sort({
    updatedAt: -1,
  });

  return res
    .status(200)
    .json(new ApiResponse(200, playlists, "Playlists fetched successfully"));
});

/** Fetches a playlist by ID, enforcing private/public visibility. */
const getPlaylistById = asyncHandler(async (req, res) => {
  const { playlistId } = req.params;
  ensureValidObjectId(playlistId, "playlist ID");

  const playlist = await Playlist.findById(playlistId).populate({
    path: "videos",
    select: "title thumbnail duration visibility requiredTierLevel owner views",
  });

  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }

  const isOwner =
    req.user?._id && String(playlist.owner) === String(req.user._id);
  if (playlist.visibility === "private" && !isOwner) {
    throw new ApiError(403, "This playlist is private");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, playlist, "Playlist fetched successfully"));
});

/** Updates metadata or visibility of an owned playlist. */
const updatePlaylist = asyncHandler(async (req, res) => {
  const { playlistId } = req.params;
  ensureValidObjectId(playlistId, "playlist ID");

  const playlist = await Playlist.findById(playlistId);
  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }

  ensurePlaylistOwner(playlist, req.user);

  const { name, description, visibility } = req.body || {};
  if (name !== undefined) playlist.name = String(name).trim();
  if (description !== undefined)
    playlist.description = String(description).trim();
  if (visibility !== undefined) {
    if (!["private", "public"].includes(visibility)) {
      throw new ApiError(400, "Visibility must be private or public");
    }
    playlist.visibility = visibility;
  }

  await playlist.save();

  return res
    .status(200)
    .json(new ApiResponse(200, playlist, "Playlist updated successfully"));
});

/** Adds, removes, or reorders deduplicated video IDs in an owned playlist. */
const updatePlaylistVideos = asyncHandler(async (req, res) => {
  const { playlistId } = req.params;
  ensureValidObjectId(playlistId, "playlist ID");

  const playlist = await Playlist.findById(playlistId);
  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }

  ensurePlaylistOwner(playlist, req.user);

  const { action, videoId, videoIds } = req.body || {};

  if (Array.isArray(videoIds)) {
    const seen = new Set();
    const deduped = [];
    for (const id of videoIds) {
      ensureValidObjectId(id, "video ID");
      const str = String(id);
      if (!seen.has(str)) {
        seen.add(str);
        deduped.push(id);
      }
    }
    playlist.videos = deduped;
  } else if (action && videoId) {
    ensureValidObjectId(videoId, "video ID");
    const target = String(videoId);

    if (action === "add") {
      if (!playlist.videos.some((v) => String(v) === target)) {
        playlist.videos.push(videoId);
      }
    } else if (action === "remove") {
      playlist.videos = playlist.videos.filter((v) => String(v) !== target);
    } else {
      throw new ApiError(400, "Invalid action; use 'add' or 'remove'");
    }
  } else {
    throw new ApiError(
      400,
      "Provide either videoIds array or action ('add' | 'remove') with videoId"
    );
  }

  await playlist.save();

  return res
    .status(200)
    .json(new ApiResponse(200, playlist, "Playlist videos updated"));
});

/** Deletes an owned playlist. */
const deletePlaylist = asyncHandler(async (req, res) => {
  const { playlistId } = req.params;
  ensureValidObjectId(playlistId, "playlist ID");

  const playlist = await Playlist.findById(playlistId);
  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }

  ensurePlaylistOwner(playlist, req.user);
  await Playlist.findByIdAndDelete(playlistId);

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "Playlist deleted successfully"));
});

export {
  createPlaylist,
  getMyPlaylists,
  getPlaylistById,
  updatePlaylist,
  updatePlaylistVideos,
  deletePlaylist,
};
