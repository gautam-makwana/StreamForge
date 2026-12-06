import mongoose, { Schema } from "mongoose";

const mediaAssetSchema = new Schema(
  {
    url: {
      type: String,
      required: true,
    },
    publicId: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

const videoSchema = new Schema(
  {
    videoFile: {
      type: mediaAssetSchema,
      required: true,
    },
    thumbnail: {
      type: mediaAssetSchema,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      index: "text",
    },
    description: {
      type: String,
      required: true,
    },
    duration: {
      type: Number,
      required: true,
    },
    visibility: {
      type: String,
      enum: ["public", "subscribers_only", "tier_locked"],
      default: "public",
    },
    requiredTierLevel: {
      type: Number,
      default: 0,
      min: 0,
    },
    views: {
      type: Number,
      default: 0,
    },
    isPublished: {
      type: Boolean,
      default: true,
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Video = mongoose.model("Video", videoSchema);
