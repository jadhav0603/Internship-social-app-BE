import mongoose from "mongoose";
import env from "./env.js";
import Post from "../models/postModel.js";
import RecentSearch from "../models/recentSearchModel.js";
import TrendingSearch from "../models/trendingSearchModel.js";
import User from "../models/userModel.js";

let isDatabaseConnected = false;
let connectionPromise = null;

const updateConnectionState = () => {
  isDatabaseConnected = mongoose.connection.readyState === 1;
};

mongoose.connection.on("connected", updateConnectionState);
mongoose.connection.on("disconnected", updateConnectionState);
mongoose.connection.on("error", updateConnectionState);

export const connectDatabase = async () => {
  if (!env.mongoUri) {
    throw new Error("MONGO_URI is not configured.");
  }

  if (isDatabaseConnected || mongoose.connection.readyState === 1) {
    isDatabaseConnected = true;
    return;
  }

  if (connectionPromise) {
    await connectionPromise;
    return;
  }

  connectionPromise = mongoose
    .connect(env.mongoUri, {
      serverSelectionTimeoutMS: 10000,
    })
    .then(async() => {
  await Promise.all([
    User.createIndexes(),
    Post.createIndexes(),
    RecentSearch.createIndexes(),
    TrendingSearch.createIndexes(),
  ]);
      isDatabaseConnected = true;
      connectionPromise = null;
    })
    .catch((error) => {
      isDatabaseConnected = false;
      connectionPromise = null;
      throw error;
    });

  await connectionPromise;
  console.log("MongoDB connected");
};

export const isDatabaseReady = () =>
  isDatabaseConnected || mongoose.connection.readyState === 1;

export const ensureDatabaseConnection = async () => {
  if (isDatabaseReady()) {
    return;
  }

  await connectDatabase();
};
