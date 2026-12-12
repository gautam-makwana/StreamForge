import crypto from "node:crypto";
import { RefreshToken } from "../models/refreshToken.model.js";

const DEFAULT_REFRESH_MS = 10 * 24 * 60 * 60 * 1000;

const UNIT_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

export const hashToken = (token) => {
  return crypto.createHash("sha256").update(token).digest("hex");
};

export const parseExpiryToMs = (expiry = "10d") => {
  const match = String(expiry)
    .trim()
    .match(/^(\d+)([smhd])$/i);
  if (!match) return DEFAULT_REFRESH_MS;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  return amount * UNIT_MS[unit];
};

export const issueSessionTokens = async ({ user, userAgent, ipAddress }) => {
  const familyId = crypto.randomUUID();
  const accessToken = user.generateAccessToken();
  const refreshToken = user.generateRefreshToken(familyId);

  const expiresAt = new Date(
    Date.now() + parseExpiryToMs(process.env.REFRESH_TOKEN_EXPIRY)
  );

  await RefreshToken.create({
    user: user._id,
    familyId,
    tokenHash: hashToken(refreshToken),
    expiresAt,
    userAgent,
    ipAddress,
  });

  return { accessToken, refreshToken, familyId };
};

export const rotateSessionTokens = async ({
  user,
  rawRefreshToken,
  userAgent,
  ipAddress,
}) => {
  const incomingHash = hashToken(rawRefreshToken);
  const storedToken = await RefreshToken.findOne({ tokenHash: incomingHash });

  if (!storedToken) {
    return { status: "not_found" };
  }

  // Reuse detection: if a previously rotated/revoked token is replayed,
  // revoke the entire login session family so an attacker's newer token dies too.
  if (storedToken.isRevoked) {
    await RefreshToken.updateMany(
      { familyId: storedToken.familyId, isRevoked: false },
      { $set: { isRevoked: true } }
    );
    return { status: "reused", familyId: storedToken.familyId };
  }

  if (storedToken.expiresAt < new Date()) {
    return { status: "expired" };
  }

  const accessToken = user.generateAccessToken();
  const refreshToken = user.generateRefreshToken(storedToken.familyId);
  const newTokenHash = hashToken(refreshToken);

  const rotated = await RefreshToken.findOneAndUpdate(
    { _id: storedToken._id, isRevoked: false },
    {
      $set: {
        isRevoked: true,
        replacedByTokenHash: newTokenHash,
      },
    }
  );

  if (!rotated) {
    await RefreshToken.updateMany(
      { familyId: storedToken.familyId, isRevoked: false },
      { $set: { isRevoked: true } }
    );
    return { status: "reused", familyId: storedToken.familyId };
  }

  const expiresAt = new Date(
    Date.now() + parseExpiryToMs(process.env.REFRESH_TOKEN_EXPIRY)
  );

  await RefreshToken.create({
    user: user._id,
    familyId: storedToken.familyId,
    tokenHash: newTokenHash,
    expiresAt,
    userAgent,
    ipAddress,
  });

  return {
    status: "rotated",
    accessToken,
    refreshToken,
    familyId: storedToken.familyId,
  };
};

export const revokeTokenFamilyByToken = async (rawRefreshToken) => {
  if (!rawRefreshToken) return null;

  const existing = await RefreshToken.findOne({
    tokenHash: hashToken(rawRefreshToken),
  });

  if (!existing) return null;

  await RefreshToken.updateMany(
    { familyId: existing.familyId, isRevoked: false },
    { $set: { isRevoked: true } }
  );

  return existing.familyId;
};

/** Revokes all active refresh token sessions across every device for a user. */
export const revokeAllUserSessions = async (userId) => {
  await RefreshToken.updateMany(
    { user: userId, isRevoked: false },
    { $set: { isRevoked: true } }
  );
};

/** Lists active, non-expired sessions for a user without exposing token hashes. */
export const listActiveUserSessions = async (userId) => {
  return RefreshToken.find({
    user: userId,
    isRevoked: false,
    expiresAt: { $gt: new Date() },
  })
    .select("familyId userAgent ipAddress createdAt expiresAt -_id")
    .sort({ createdAt: -1 });
};

/** Revokes a single device session family owned by the given user. */
export const revokeUserSessionFamily = async ({ userId, familyId }) => {
  const result = await RefreshToken.updateMany(
    { user: userId, familyId, isRevoked: false },
    { $set: { isRevoked: true } }
  );
  return result.matchedCount > 0;
};
