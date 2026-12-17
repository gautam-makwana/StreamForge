import { Router } from "express";
import {
  createCreatorTier,
  getCreatorDashboard,
  getCreatorMembers,
  getCreatorTiers,
  getCreatorVideos,
  onboardCreator,
  updateCreatorTier,
} from "../controllers/analytics.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/authorize.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/onboard").post(onboardCreator);

router.use(requireRole("creator", "admin"));

router.route("/dashboard").get(getCreatorDashboard);
router.route("/videos").get(getCreatorVideos);
router.route("/members").get(getCreatorMembers);
router.route("/tiers").get(getCreatorTiers).post(createCreatorTier);
router.route("/tiers/:tierLevel").patch(updateCreatorTier);

export default router;
