import "dotenv/config";
import mongoose from "mongoose";
import { app } from "./app.js";
import connectDB from "./db/index.js";

const port = process.env.PORT || 8000;

connectDB()
  .then(() => {
    app.on("error", (error) => {
      console.error("Express app error:", error);
      throw error;
    });

    const server = app.listen(port, () => {
      console.log(`Server is running at http://localhost:${port}`);
    });

    const shutdown = async (signal) => {
      console.log(`${signal} received: shutting down gracefully...`);
      const forceTimer = setTimeout(() => {
        console.error("Forced shutdown after timeout");
        process.exit(1);
      }, 10000);
      forceTimer.unref();

      server.close(async () => {
        await mongoose.connection.close();
        clearTimeout(forceTimer);
        process.exit(0);
      });
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  })
  .catch((err) => {
    console.log("Mongo DB Connection failed with error: ", err);
  });
