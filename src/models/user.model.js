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

const creatorTierPlanSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    priceInPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    billingCycle: {
      type: String,
      enum: ["monthly", "yearly"],
      default: "monthly",
    },
    benefits: [
      {
        type: String,
        trim: true,
      },
    ],
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    avatar: {
      type: mediaAssetSchema,
      required: true,
    },
    coverImage: {
      type: mediaAssetSchema,
    },
    role: {
      type: String,
      enum: ["viewer", "creator", "admin"],
      default: "viewer",
    },
    creatorTierPlans: [creatorTierPlanSchema],
    password: {
      type: String,
      required: [true, "Password is required"],
    },
  },
  {
    timestamps: true,
  }
);

export const User = mongoose.model("User", userSchema);
