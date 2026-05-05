import mongoose from "mongoose";
import env from "./env.js";

let isDatabaseConnected = false;

export const connectDatabase = async () => {
  if (!env.mongoUri || isDatabaseConnected) {
    return;
  }

  await mongoose.connect(env.mongoUri);
  isDatabaseConnected = true;
  console.log("MongoDB connected");
};
