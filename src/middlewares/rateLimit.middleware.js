import { rateLimit } from "express-rate-limit";
import { ApiError } from "../utils/apiError.js";

/**
 * Factory for creating route-specific rate limiters.
 * Uses standard `RateLimit-*` headers and forwards an `ApiError(429)` to `errorHandler`.
 */
export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 20,
  message = "Too many requests, please try again later",
} = {}) => {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new ApiError(429, message));
    },
  });
};

/** Limits brute-force attempts on auth routes (20 requests per 15 minutes per IP). */
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many authentication attempts, please try again later",
});
