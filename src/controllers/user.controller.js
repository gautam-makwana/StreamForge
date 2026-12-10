import fs from "node:fs";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { User } from "../models/user.model.js";
import {
  uploadOnCloudinary,
  deleteFromCloudinary,
} from "../utils/cloudinary.js";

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

export { registerUser };
