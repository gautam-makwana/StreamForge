import { Router } from "express";
import {
  createPlaylist,
  deletePlaylist,
  getMyPlaylists,
  getPlaylistById,
  updatePlaylist,
  updatePlaylistVideos,
} from "../controllers/playlist.controller.js";
import {
  optionalVerifyJWT,
  verifyJWT,
} from "../middlewares/auth.middleware.js";

const router = Router();

router.route("/").post(verifyJWT, createPlaylist);
router.route("/me").get(verifyJWT, getMyPlaylists);

router
  .route("/:playlistId")
  .get(optionalVerifyJWT, getPlaylistById)
  .patch(verifyJWT, updatePlaylist)
  .delete(verifyJWT, deletePlaylist);

router.route("/:playlistId/videos").patch(verifyJWT, updatePlaylistVideos);

export default router;
