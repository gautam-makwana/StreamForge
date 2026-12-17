import { Router } from "express";
import {
  createTweet,
  deleteTweet,
  getChannelTweets,
  updateTweet,
} from "../controllers/tweet.controller.js";
import {
  optionalVerifyJWT,
  verifyJWT,
} from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/authorize.middleware.js";

const router = Router();

router
  .route("/")
  .get(optionalVerifyJWT, getChannelTweets)
  .post(verifyJWT, requireRole("creator", "admin"), createTweet);

router
  .route("/:tweetId")
  .patch(verifyJWT, updateTweet)
  .delete(verifyJWT, deleteTweet);

export default router;
