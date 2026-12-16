import fs from "node:fs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { User } from "../models/user.model.js";
import { WatchProgress } from "../models/watchProgress.model.js";
import {
  uploadOnCloudinary,
  deleteFromCloudinary,
} from "../utils/cloudinary.js";
import {
  issueSessionTokens,
  rotateSessionTokens,
  revokeTokenFamilyByToken,
  revokeAllUserSessions,
  listActiveUserSessions,
  revokeUserSessionFamily,
} from "../services/token.service.js";

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
};

const removeTempFile = (filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
};

const registerUser = asyncHandler(async (req, res) => {
  const { fullName, email, username, password } = req.body || {};
  const avatarLocalPath = req.files?.avatar?.[0]?.path;
  const coverImageLocalPath = req.files?.coverImage?.[0]?.path;

  let uploadedAvatar = null;
  let uploadedCoverImage = null;

  try {
    if ([fullName, email, username, password].some((field) => !field?.trim())) {
      throw new ApiError(400, "All fields are required");
    }

    const normalizedUsername = username.trim().toLowerCase();
    const normalizedEmail = email.trim().toLowerCase();

    const existedUser = await User.findOne({
      $or: [{ username: normalizedUsername }, { email: normalizedEmail }],
    });

    if (existedUser) {
      throw new ApiError(409, "User with email or username already exists");
    }

    if (!avatarLocalPath) {
      throw new ApiError(400, "Avatar file is required");
    }

    uploadedAvatar = await uploadOnCloudinary(avatarLocalPath);
    if (!uploadedAvatar) {
      throw new ApiError(500, "Failed to upload avatar");
    }

    if (coverImageLocalPath) {
      uploadedCoverImage = await uploadOnCloudinary(coverImageLocalPath);
    }

    const user = await User.create({
      fullName: fullName.trim(),
      avatar: {
        url: uploadedAvatar.secure_url || uploadedAvatar.url,
        publicId: uploadedAvatar.public_id,
      },
      ...(uploadedCoverImage
        ? {
            coverImage: {
              url: uploadedCoverImage.secure_url || uploadedCoverImage.url,
              publicId: uploadedCoverImage.public_id,
            },
          }
        : {}),
      email: normalizedEmail,
      password,
      username: normalizedUsername,
    });

    const createdUser = await User.findById(user._id).select("-password");

    if (!createdUser) {
      throw new ApiError(
        500,
        "Something went wrong while registering the user"
      );
    }

    return res
      .status(201)
      .json(new ApiResponse(201, createdUser, "User registered successfully"));
  } catch (error) {
    removeTempFile(avatarLocalPath);
    removeTempFile(coverImageLocalPath);

    if (uploadedAvatar?.public_id) {
      await deleteFromCloudinary(uploadedAvatar.public_id, "image");
    }
    if (uploadedCoverImage?.public_id) {
      await deleteFromCloudinary(uploadedCoverImage.public_id, "image");
    }

    throw error;
  }
});

const loginUser = asyncHandler(async (req, res) => {
  const { email, username, password } = req.body || {};

  if (!username?.trim() && !email?.trim()) {
    throw new ApiError(400, "Username or email is required");
  }

  if (!password) {
    throw new ApiError(400, "Password is required");
  }

  const orConditions = [];
  if (username?.trim()) {
    orConditions.push({ username: username.trim().toLowerCase() });
  }
  if (email?.trim()) {
    orConditions.push({ email: email.trim().toLowerCase() });
  }

  const user = await User.findOne({ $or: orConditions });

  if (!user) {
    throw new ApiError(404, "User does not exist");
  }

  const isPasswordValid = await user.isPasswordCorrect(password);

  if (!isPasswordValid) {
    throw new ApiError(401, "Invalid user credentials");
  }

  const { accessToken, refreshToken } = await issueSessionTokens({
    user,
    userAgent: req.get("user-agent"),
    ipAddress: req.ip,
  });

  const loggedInUser = await User.findById(user._id).select("-password");

  return res
    .status(200)
    .cookie("accessToken", accessToken, cookieOptions)
    .cookie("refreshToken", refreshToken, cookieOptions)
    .json(
      new ApiResponse(
        200,
        {
          user: loggedInUser,
          accessToken,
          refreshToken,
        },
        "User logged in successfully"
      )
    );
});

const logoutUser = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.refreshToken || req.body?.refreshToken;

  if (rawRefreshToken) {
    await revokeTokenFamilyByToken(rawRefreshToken);
  }

  return res
    .status(200)
    .clearCookie("accessToken", cookieOptions)
    .clearCookie("refreshToken", cookieOptions)
    .json(new ApiResponse(200, {}, "User logged out"));
});

const refreshAccessToken = asyncHandler(async (req, res) => {
  const incomingRefreshToken =
    req.cookies?.refreshToken || req.body?.refreshToken;

  if (!incomingRefreshToken) {
    throw new ApiError(401, "Unauthorized request");
  }

  try {
    const decodedToken = jwt.verify(
      incomingRefreshToken,
      process.env.REFRESH_TOKEN_SECRET
    );

    const user = await User.findById(decodedToken?._id);

    if (!user) {
      throw new ApiError(401, "Invalid refresh token");
    }

    const result = await rotateSessionTokens({
      user,
      rawRefreshToken: incomingRefreshToken,
      userAgent: req.get("user-agent"),
      ipAddress: req.ip,
    });

    if (result.status !== "rotated") {
      const message =
        result.status === "reused"
          ? "Refresh token reuse detected. Session revoked."
          : "Refresh token is expired or used";
      throw new ApiError(401, message);
    }

    const { accessToken, refreshToken: newRefreshToken } = result;

    return res
      .status(200)
      .cookie("accessToken", accessToken, cookieOptions)
      .cookie("refreshToken", newRefreshToken, cookieOptions)
      .json(
        new ApiResponse(
          200,
          { accessToken, refreshToken: newRefreshToken },
          "Access token refreshed"
        )
      );
  } catch (error) {
    throw new ApiError(401, error?.message || "Invalid refresh token");
  }
});

/** Logs the user out from all active devices by revoking every token family. */
const logoutAll = asyncHandler(async (req, res) => {
  await revokeAllUserSessions(req.user._id);

  return res
    .status(200)
    .clearCookie("accessToken", cookieOptions)
    .clearCookie("refreshToken", cookieOptions)
    .json(new ApiResponse(200, {}, "Logged out from all devices"));
});

/** Returns active login sessions (device metadata only) for the signed-in user. */
const getActiveSessions = asyncHandler(async (req, res) => {
  const sessions = await listActiveUserSessions(req.user._id);

  return res
    .status(200)
    .json(new ApiResponse(200, sessions, "Active sessions fetched"));
});

/** Revokes a specific device session by familyId for the signed-in user. */
const revokeSession = asyncHandler(async (req, res) => {
  const { familyId } = req.params;

  if (!familyId?.trim()) {
    throw new ApiError(400, "Session familyId is required");
  }

  const revoked = await revokeUserSessionFamily({
    userId: req.user._id,
    familyId: familyId.trim(),
  });

  if (!revoked) {
    throw new ApiError(404, "Active session not found");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "Session revoked successfully"));
});

/** Changes the authenticated user's password and revokes active sessions. */
const changeCurrentPassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};

  if (!oldPassword || !newPassword) {
    throw new ApiError(400, "Old password and new password are required");
  }

  const user = await User.findById(req.user?._id);
  const isPasswordCorrect = await user.isPasswordCorrect(oldPassword);

  if (!isPasswordCorrect) {
    throw new ApiError(400, "Invalid old password");
  }

  user.password = newPassword;
  await user.save({ validateBeforeSave: false });
  await revokeAllUserSessions(user._id);

  return res
    .status(200)
    .clearCookie("accessToken", cookieOptions)
    .clearCookie("refreshToken", cookieOptions)
    .json(new ApiResponse(200, {}, "Password changed successfully"));
});

/** Returns the currently authenticated user's profile. */
const getCurrentUser = asyncHandler(async (req, res) => {
  return res
    .status(200)
    .json(new ApiResponse(200, req.user, "Current user fetched successfully"));
});

/** Updates the authenticated user's fullName and email. */
const updateAccountDetails = asyncHandler(async (req, res) => {
  const { fullName, email } = req.body || {};

  if (!fullName?.trim() || !email?.trim()) {
    throw new ApiError(400, "Full name and email are required");
  }

  const normalizedEmail = email.trim().toLowerCase();

  const existingWithEmail = await User.findOne({
    email: normalizedEmail,
    _id: { $ne: req.user?._id },
  });

  if (existingWithEmail) {
    throw new ApiError(409, "Email is already in use");
  }

  const user = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        fullName: fullName.trim(),
        email: normalizedEmail,
      },
    },
    { new: true }
  ).select("-password");

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Account details updated successfully"));
});

/** Uploads a new media asset, updates the user field, and deletes the old asset. */
const replaceUserMedia = async ({
  userId,
  fieldName,
  localFilePath,
  missingMessage,
  failMessage,
}) => {
  if (!localFilePath) {
    throw new ApiError(400, missingMessage);
  }

  const existingUser = await User.findById(userId).select(fieldName);
  const oldPublicId = existingUser?.[fieldName]?.publicId;

  const uploaded = await uploadOnCloudinary(localFilePath);
  if (!uploaded?.public_id) {
    removeTempFile(localFilePath);
    throw new ApiError(500, failMessage);
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    {
      $set: {
        [fieldName]: {
          url: uploaded.secure_url || uploaded.url,
          publicId: uploaded.public_id,
        },
      },
    },
    { new: true }
  ).select("-password");

  if (!updatedUser) {
    await deleteFromCloudinary(uploaded.public_id, "image");
    throw new ApiError(500, "Failed to update user media");
  }

  if (oldPublicId && oldPublicId !== uploaded.public_id) {
    await deleteFromCloudinary(oldPublicId, "image");
  }

  return updatedUser;
};

/** Replaces the authenticated user's avatar image. */
const updateUserAvatar = asyncHandler(async (req, res) => {
  const user = await replaceUserMedia({
    userId: req.user?._id,
    fieldName: "avatar",
    localFilePath: req.file?.path,
    missingMessage: "Avatar file is missing",
    failMessage: "Error while uploading the avatar",
  });

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Avatar updated successfully"));
});

/** Replaces the authenticated user's cover image. */
const updateUserCoverImage = asyncHandler(async (req, res) => {
  const user = await replaceUserMedia({
    userId: req.user?._id,
    fieldName: "coverImage",
    localFilePath: req.file?.path,
    missingMessage: "Cover image file is missing",
    failMessage: "Error while uploading the cover image",
  });

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Cover image updated successfully"));
});

/** Fetches a creator/user channel profile with active subscriber counts and tier plans. */
//AGGREGATION PIPELINES

const getUserChannelProfile = asyncHandler(async (req, res) => {
  const { username } = req.params;
  if (!username?.trim()) {
    throw new ApiError(400, "Username is missing");
  }

  const channel = await User.aggregate([
    {
      $match: {
        username: username.trim().toLowerCase(),
      },
    },
    {
      $lookup: {
        from: "subscriptions",
        let: { channelId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$channel", "$$channelId"] },
                  { $eq: ["$status", "active"] },
                ],
              },
            },
          },
        ],
        as: "subscribers",
      },
    },
    {
      $lookup: {
        from: "subscriptions",
        let: { subscriberId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$subscriber", "$$subscriberId"] },
                  { $eq: ["$status", "active"] },
                ],
              },
            },
          },
        ],
        as: "subscribedTo",
      },
    },
    {
      $addFields: {
        subscribersCount: {
          $size: "$subscribers",
        },
        subscribedToCount: {
          $size: "$subscribedTo",
        },
        isSubscribed: {
          $cond: {
            if: { $in: [req.user?._id, "$subscribers.subscriber"] },
            then: true,
            else: false,
          },
        },
      },
    },
    {
      $project: {
        fullName: 1,
        username: 1,
        subscribersCount: 1,
        subscribedToCount: 1,
        isSubscribed: 1,
        avatar: 1,
        coverImage: 1,
        creatorTierPlans: 1,
      },
    },
  ]);

  if (!channel?.length) {
    throw new ApiError(404, "Channel does not exist");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, channel[0], "User channel fetched successfully")
    );
});

const getWatchHistory = asyncHandler(async (req, res) => {
  const user = await User.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(req.user._id),
      },
    },
    {
      $lookup: {
        from: "videos",
        localField: "watchHistory",
        foreignField: "_id",
        as: "watchHistory",
        pipeline: [
          {
            $lookup: {
              from: "users",
              localField: "owner",
              foreignField: "_id",
              as: "owner",
              pipeline: [
                {
                  $project: {
                    fullName: 1,
                    username: 1,
                    avatar: 1,
                  },
                },
              ],
            },
          },
          {
            $addFields: {
              owner: {
                $first: "$owner",
              },
            },
          },
        ],
      },
    },
  ]);

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        user[0].watchHistory,
        "Watch history fetched successfully"
      )
    );
});

export {
  registerUser,
  loginUser,
  logoutUser,
  refreshAccessToken,
  logoutAll,
  getActiveSessions,
  revokeSession,
  changeCurrentPassword,
  getCurrentUser,
  updateAccountDetails,
  updateUserAvatar,
  updateUserCoverImage,
  getUserChannelProfile,
  getWatchHistory,
};
