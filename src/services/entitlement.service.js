import { Subscription } from "../models/subscription.model.js";

/**
 * Evaluates whether `viewer` (or null for guest) is entitled to play `video`.
 * Returns `{ allowed: boolean, reason: string }`.
 */
export const canAccessVideo = async ({ viewer, video }) => {
  if (!video) {
    return { allowed: false, reason: "not_found" };
  }

  const ownerId = video.owner?._id || video.owner;
  const isOwner =
    viewer?._id && ownerId && String(viewer._id) === String(ownerId);
  const isAdmin = viewer?.role === "admin";

  if (isOwner || isAdmin) {
    return { allowed: true, reason: "owner_or_admin" };
  }

  if (!video.isPublished) {
    return { allowed: false, reason: "unpublished" };
  }

  if (video.visibility === "public") {
    return { allowed: true, reason: "public" };
  }

  if (!viewer?._id) {
    return { allowed: false, reason: "authentication_required" };
  }

  const subscription = await Subscription.findOne({
    subscriber: viewer._id,
    channel: ownerId,
    status: "active",
  });

  if (!subscription) {
    return { allowed: false, reason: "subscription_required" };
  }

  if (video.visibility === "subscribers_only") {
    return { allowed: true, reason: "subscriber" };
  }

  const requiredTier = Number(video.requiredTierLevel || 0);
  const isPeriodValid =
    !subscription.currentPeriodEnd ||
    subscription.currentPeriodEnd > new Date();

  if (subscription.tierLevel >= requiredTier && isPeriodValid) {
    return { allowed: true, reason: "tier_entitled" };
  }

  return { allowed: false, reason: "tier_upgrade_required" };
};

/** Strips `videoFile` playback URLs from locked video payloads, or attaches signed playback URL when allowed. */
export const sanitizeVideoForResponse = (
  videoDoc,
  { allowed, signPlaybackUrl }
) => {
  const plain =
    typeof videoDoc?.toObject === "function"
      ? videoDoc.toObject()
      : { ...videoDoc };

  if (!allowed) {
    delete plain.videoFile;
  } else if (
    typeof signPlaybackUrl === "function" &&
    plain.videoFile?.publicId
  ) {
    plain.videoFile = {
      ...plain.videoFile,
      url: signPlaybackUrl(plain.videoFile.publicId, plain.videoFile.url),
    };
  }

  return {
    ...plain,
    isLocked: !allowed,
  };
};
