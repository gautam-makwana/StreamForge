import { Router } from "express";
import {
  getLikedVideos,
  toggleCommentLike,
  toggleTweetLike,
  toggleVideoLike,
} from "../controllers/like.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/videos").get(getLikedVideos);
router.route("/videos/:videoId/toggle").post(toggleVideoLike);
router.route("/comments/:commentId/toggle").post(toggleCommentLike);
router.route("/tweets/:tweetId/toggle").post(toggleTweetLike);

export default router;
