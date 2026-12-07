import dotenv from "dotenv";
import { app } from "./app.js";
import connectDB from "./db/index.js";
dotenv.config({
  path: "./.env",
});

connectDB()
  .then(() => {
    app.listen(process.env.PORT, () => {
      console.log(`Server is running at http://localhost:${process.env.PORT}`);
    })
  })
  .catch((err) => {
    console.log("Mongo DB Connection failed with error: ", err);
  })
const port = process.env.PORT || 8000;


