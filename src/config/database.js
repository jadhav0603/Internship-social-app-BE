import mongoose from "mongoose";
import env from "./env.js";
import Post from "../models/postModel.js";
import RecentSearch from "../models/recentSearchModel.js";
import TrendingSearch from "../models/trendingSearchModel.js";
import User from "../models/userModel.js";

let isDatabaseConnected = false;

export const connectDatabase = async () => {
  if (!env.mongoUri || isDatabaseConnected) {
    return;
  }

  await mongoose.connect(env.mongoUri);
  await Promise.all([
    User.createIndexes(),
    Post.createIndexes(),
    RecentSearch.createIndexes(),
    TrendingSearch.createIndexes(),
  ]);
  isDatabaseConnected = true;
  console.log("MongoDB connected");
};
