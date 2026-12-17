import test from "node:test";
import assert from "node:assert/strict";
import {
  canAccessVideo,
  sanitizeVideoForResponse,
} from "../src/services/entitlement.service.js";

test("canAccessVideo allows owner and admin even when unpublished or locked", async () => {
  const video = {
    owner: "creator-1",
    isPublished: false,
    visibility: "tier_locked",
    requiredTierLevel: 2,
  };

  const ownerRes = await canAccessVideo({
    viewer: { _id: "creator-1", role: "creator" },
    video,
  });
  assert.equal(ownerRes.allowed, true);

  const adminRes = await canAccessVideo({
    viewer: { _id: "admin-1", role: "admin" },
    video,
  });
  assert.equal(adminRes.allowed, true);
});

test("canAccessVideo allows guests on public published videos and blocks locked ones", async () => {
  const publicRes = await canAccessVideo({
    viewer: null,
    video: { owner: "c1", isPublished: true, visibility: "public" },
  });
  assert.equal(publicRes.allowed, true);

  const lockedRes = await canAccessVideo({
    viewer: null,
    video: {
      owner: "c1",
      isPublished: true,
      visibility: "tier_locked",
      requiredTierLevel: 1,
    },
  });
  assert.equal(lockedRes.allowed, false);
  assert.equal(lockedRes.reason, "authentication_required");
});

test("sanitizeVideoForResponse strips videoFile when locked", () => {
  const sanitized = sanitizeVideoForResponse(
    {
      title: "Secret Deep Dive",
      videoFile: { url: "https://cdn.example/secret.mp4", publicId: "v1" },
    },
    { allowed: false }
  );

  assert.equal(sanitized.videoFile, undefined);
  assert.equal(sanitized.isLocked, true);
});
