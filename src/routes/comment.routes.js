import { Router } from "express";
import {
  addVideoComment,
  deleteComment,
  getVideoComments,
  updateComment,
} from "../controllers/comment.controller.js";
import {
  optionalVerifyJWT,
  verifyJWT,
} from "../middlewares/auth.middleware.js";

const router = Router();

router
  .route("/videos/:videoId")
  .get(optionalVerifyJWT, getVideoComments)
  .post(verifyJWT, addVideoComment);

router
  .route("/:commentId")
  .patch(verifyJWT, updateComment)
  .delete(verifyJWT, deleteComment);

export default router;
