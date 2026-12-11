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

export const revokeAllUserSessions = async (userId) => {
  await RefreshToken.updateMany(
    { user: userId, isRevoked: false },
    { $set: { isRevoked: true } }
  );
};
