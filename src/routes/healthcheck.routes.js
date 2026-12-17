import { Router } from "express";
import mongoose from "mongoose";
import { ApiResponse } from "../utils/apiResponse.js";

const router = Router();

/** Reports service health and MongoDB connection readiness (200 ok / 503 degraded). */
router.route("/").get((_req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  const statusCode = dbConnected ? 200 : 503;

  return res.status(statusCode).json(
    new ApiResponse(
      statusCode,
      {
        status: dbConnected ? "ok" : "degraded",
        db: dbConnected ? "connected" : "disconnected",
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      dbConnected ? "Service is healthy" : "Database connection is not ready"
    )
  );
});

export default router;
