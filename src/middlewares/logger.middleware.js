/**
 * Structured JSON request logger emitted when the response finishes.
 * Correlates every log line with `req.requestId` (`x-request-id`).
 */
export const requestLogger = (req, res, next) => {
  const start = process.hrtime.bigint();

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const entry = {
      level: res.statusCode >= 500 ? "error" : "info",
      timestamp: new Date().toISOString(),
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
      ip: req.ip,
    };
    console.log(JSON.stringify(entry));
  });

  next();
};
