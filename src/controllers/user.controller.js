import fs from "node:fs";
import jwt from "jsonwebtoken";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { User } from "../models/user.model.js";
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

const changeCurrentPassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body

  const user = await User.findById(req.user?._id)
  const isPasswordCorrect = await user.isPasswordCorrect(oldPassword)

  if (!isPasswordCorrect) {
    throw new ApiError(400, "Invalid Password")
  }

  user.password = newPassword;
  await user.save({ validateBeforeSave: false })

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "Password changed successfully"))
})

const getCurrentUser = asyncHandler(async (req, res) => {
  return res
    .status(200)
    .json(200, req.user, "Current User fetched Successfully")
})

const updateAccountDetails = asyncHandler(async (req, res) => {
  const { fullName, email } = req.body

  if (!fullName || !email) {
    throw new ApiError(400, "All fields are required")

    const user = User.findByIdAndUpdate(
      req.user?._id,
      {
        $set: {
          fullName,
          email
        }
      },
      { new: true }
    ).select("-password")

    return res
      .status(200)
      .json(new ApiResponse(200, user, "Account details updated successfully"))
  }
})

const updateUserAvatar = asyncHandler(async (req, res) => {
  const avatarLocalPath = req.file?.path

  if (!avatarLocalPath) {
    throw new ApiError(400, "Avatar file is missing")
  }

  const avatar = await uploadOnCloudinary(avatarLocalPath)

  if (!avatar.url) {
    throw new ApiError(200, "Error while uploading the avatar")
  }

  const user = await User.findByIdAndUpdate(req.user?._id, {
    $set: {
      avatar: avatar.url
    }
  }).select("-password")

  return res
    .status(200)
    .json(
      new ApiResponse(200, user, "Avatar updated Successfully")
    )
})

const updateUserCoverImage = asyncHandler(async (req, res) => {
  const coverImageLocalPath = req.file?.path

  if (!coverImageLocalPath) {
    throw new ApiError(400, "Cover Image file is missing")
  }

  const coverImage = await uploadOnCloudinary(coverImageLocalPath)

  if (!coverImage.url) {
    throw new ApiError(200, "Error while uploading the Cover Image")
  }

  const user = await User.findByIdAndUpdate(req.user?._id, {
    $set: {
      coverImage: coverImage.url
    },
  }, { new: true }).select("-password")

  return res
    .status(200)
    .json(
      new ApiResponse(200, user, "Cover Image Updated Successfully")
    )
})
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
  updateUserCoverImage
};
