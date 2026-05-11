// @ts-check

import mongoose from "mongoose";

const trendingSearchSchema = new mongoose.Schema(
  {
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
      unique: true,
    },
    count: {
      type: Number,
      default: 1,
      min: 1,
    },
  },
  {
    timestamps: true,
  },
);

trendingSearchSchema.index({ count: -1, updatedAt: -1 }, { name: "trending_search_rank_idx" });

const TrendingSearch =
  mongoose.models.TrendingSearch || mongoose.model("TrendingSearch", trendingSearchSchema);

export default TrendingSearch;
