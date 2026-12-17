import { Router } from "express";
import {
  deleteVideo,
  getAllVideos,
  getDirectUploadSignature,
  getVideoById,
  publishVideo,
  recordVideoView,
  updateVideo,
  updateWatchProgress,
} from "../controllers/video.controller.js";
import {
  optionalVerifyJWT,
  verifyJWT,
} from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/authorize.middleware.js";
import { upload } from "../middlewares/multer.middleware.js";

const router = Router();

router
  .route("/")
  .get(optionalVerifyJWT, getAllVideos)
  .post(
    verifyJWT,
    requireRole("creator", "admin"),
    upload.fields([
      { name: "videoFile", maxCount: 1 },
      { name: "thumbnail", maxCount: 1 },
    ]),
    publishVideo
  );

router
  .route("/upload-signature")
  .post(verifyJWT, requireRole("creator", "admin"), getDirectUploadSignature);

router
  .route("/:videoId")
  .get(optionalVerifyJWT, getVideoById)
  .patch(verifyJWT, upload.single("thumbnail"), updateVideo)
  .delete(verifyJWT, deleteVideo);

router.route("/:videoId/progress").patch(verifyJWT, updateWatchProgress);
router.route("/:videoId/views").post(optionalVerifyJWT, recordVideoView);

export default router;
