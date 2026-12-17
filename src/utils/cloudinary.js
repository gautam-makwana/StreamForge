import { v2 as cloudinary } from "cloudinary";
import fs from "node:fs";

const configureCloudinary = () => {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
};

const removeLocalFile = (localFilePath) => {
  if (localFilePath && fs.existsSync(localFilePath)) {
    fs.unlinkSync(localFilePath);
  }
};

const uploadOnCloudinary = async (localFilePath) => {
  try {
    if (!localFilePath) return null;
    configureCloudinary();

    const response = await cloudinary.uploader.upload(localFilePath, {
      resource_type: "auto",
    });

    return response;
  } catch (error) {
    console.error("Cloudinary upload error:", error?.message || error);
    return null;
  } finally {
    removeLocalFile(localFilePath);
  }
};

const deleteFromCloudinary = async (publicId, resourceType = "image") => {
  try {
    if (!publicId) return null;
    configureCloudinary();

    return await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
  } catch (error) {
    console.error("Cloudinary delete error:", error?.message || error);
    return null;
  }
};

/** Generates a short-lived signed Cloudinary URL for protected video playback. */
const createSignedVideoUrl = (
  publicId,
  fallbackUrl,
  expiresInSeconds = 3600
) => {
  if (
    !publicId ||
    !process.env.CLOUDINARY_CLOUD_NAME ||
    !process.env.CLOUDINARY_API_SECRET
  ) {
    return fallbackUrl;
  }

  configureCloudinary();
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;

  return cloudinary.url(publicId, {
    resource_type: "video",
    secure: true,
    sign_url: true,
    expires_at: expiresAt,
  });
};

/** Creates a signed parameter payload so clients can upload large videos directly to Cloudinary. */
const createDirectUploadSignature = ({
  folder = "streamforge/videos",
  resourceType = "video",
} = {}) => {
  if (!process.env.CLOUDINARY_API_SECRET || !process.env.CLOUDINARY_API_KEY) {
    return null;
  }

  configureCloudinary();
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    { timestamp, folder },
    process.env.CLOUDINARY_API_SECRET
  );

  return {
    timestamp,
    signature,
    folder,
    resourceType,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
  };
};

export {
  uploadOnCloudinary,
  deleteFromCloudinary,
  createSignedVideoUrl,
  createDirectUploadSignature,
};
