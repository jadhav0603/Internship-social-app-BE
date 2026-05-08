// @ts-check

import mongoose from "mongoose";

const recentSearchSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    keyword: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    normalizedKeyword: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    searchedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

recentSearchSchema.index(
  { userId: 1, normalizedKeyword: 1 },
  {
    unique: true,
    name: "user_recent_search_unique_idx",
  },
);
recentSearchSchema.index({ userId: 1, searchedAt: -1 }, { name: "user_recent_search_feed_idx" });

const RecentSearch =
  mongoose.models.RecentSearch || mongoose.model("RecentSearch", recentSearchSchema);

export default RecentSearch;
