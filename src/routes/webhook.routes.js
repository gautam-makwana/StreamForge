import { Router } from "express";
import { handlePaymentWebhook } from "../controllers/webhook.controller.js";

const router = Router();

router.route("/payments").post(handlePaymentWebhook);

export default router;
