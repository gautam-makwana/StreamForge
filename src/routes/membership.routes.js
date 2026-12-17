import { Router } from "express";
import {
  cancelMembership,
  createMembershipCheckout,
} from "../controllers/subscription.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/checkout").post(createMembershipCheckout);
router.route("/:channelId/cancel").post(cancelMembership);

export default router;
