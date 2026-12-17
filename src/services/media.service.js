import {
  uploadOnCloudinary,
  deleteFromCloudinary,
} from "../utils/cloudinary.js";

/** Uploads a local temp file to Cloudinary and normalizes it for `mediaAssetSchema`. */
export const uploadMediaAsset = async (localFilePath) => {
  if (!localFilePath) return null;

  const response = await uploadOnCloudinary(localFilePath);
  if (!response?.public_id) return null;

  return {
    url: response.secure_url || response.url,
    publicId: response.public_id,
    duration: typeof response.duration === "number" ? response.duration : 0,
  };
};

/** Deletes a single Cloudinary asset by publicId and resourceType ("image" | "video"). */
export const deleteMediaAsset = async (publicId, resourceType = "image") => {
  if (!publicId) return null;
  return deleteFromCloudinary(publicId, resourceType);
};

/** Rolls back uploaded Cloudinary assets when a subsequent DB write fails. */
export const rollbackMediaAssets = async (assets = []) => {
  const deletions = assets
    .filter((asset) => asset?.publicId)
    .map((asset) =>
      deleteFromCloudinary(asset.publicId, asset.resourceType || "image")
    );

  await Promise.allSettled(deletions);
};
