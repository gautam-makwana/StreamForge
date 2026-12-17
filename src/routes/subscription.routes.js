import { Router } from "express";
import {
  getChannelSubscriptionStatus,
  getMySubscriptions,
  toggleSubscription,
} from "../controllers/subscription.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/me").get(getMySubscriptions);
router.route("/channels/:channelId").get(getChannelSubscriptionStatus);
router.route("/channels/:channelId/toggle").post(toggleSubscription);

export default router;
