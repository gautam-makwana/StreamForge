import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middlewares/error.middleware.js";

const app = express();

app.use((req, res, next) => {
  const requestId = req.headers["x-request-id"] || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);
  next();
});

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "*",
    credentials: true,
  })
);

app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(express.static("public"));
app.use(cookieParser());

app.get("/", (req, res) => {
  res.send("StreamForge backend is running");
});

app.get("/api/v1/healthcheck", (req, res) => {
  res.json({
    status: "ok",
    service: "streamforge",
  });
});

// Sample endpoint demonstrating Video 3 (serving JSON to frontend via CORS / proxy)
app.get("/api/v1/videos", (req, res) => {
  const sampleVideos = [
    {
      id: 1,
      title: "Building StreamForge Backend Architecture",
      visibility: "public",
      requiredTierLevel: 0,
      views: 1240,
    },
    {
      id: 2,
      title: "Deep Dive: Mongoose Data Modelling",
      visibility: "subscribers_only",
      requiredTierLevel: 0,
      views: 860,
    },
    {
      id: 3,
      title: "Creator Membership Tiers & Webhooks",
      visibility: "tier_locked",
      requiredTierLevel: 1,
      views: 430,
    },
  ];

  res.json(sampleVideos);
});

app.use(errorHandler);

export { app };
