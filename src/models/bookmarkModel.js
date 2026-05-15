import mongoose from "mongoose";

const bookmarkSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: "bookmarks",
  },
);

bookmarkSchema.index({ postId: 1, userId: 1 }, { unique: true });
bookmarkSchema.index({ userId: 1, postId: 1 }, { name: "bookmark_user_posts_idx" });

const Bookmark = mongoose.models.Bookmark || mongoose.model("Bookmark", bookmarkSchema);

export default Bookmark;
