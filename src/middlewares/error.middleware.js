import { ApiError } from "../utils/apiError.js";

const errorHandler = (err, req, res, _next) => {
  let error = err;

  if (!(error instanceof ApiError)) {
    const statusCode = error?.statusCode || 500;
    const message = error?.message || "Something went wrong";
    error = new ApiError(
      statusCode,
      message,
      error?.errors || [],
      error?.stack
    );
  }

  const response = {
    success: false,
    statusCode: error.statusCode,
    message: error.message,
    errors: error.errors,
    requestId: req.requestId,
    ...(process.env.NODE_ENV === "development" ? { stack: error.stack } : {}),
  };

  return res.status(error.statusCode).json(response);
};

export { errorHandler };
export default errorHandler;
