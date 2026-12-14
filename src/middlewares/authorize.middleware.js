import { ApiError } from "../utils/apiError.js";

/**
 * Middleware factory that restricts a route to users with one of the allowed roles.
 * Must be placed after `verifyJWT` so `req.user` is already populated.
 */
export const requireRole = (...allowedRoles) => {
  return (req, _res, next) => {
    if (!req.user) {
      throw new ApiError(401, "Unauthorized request");
    }

    if (!allowedRoles.includes(req.user.role)) {
      throw new ApiError(
        403,
        "Forbidden: you do not have permission to perform this action"
      );
    }

    next();
  };
};
