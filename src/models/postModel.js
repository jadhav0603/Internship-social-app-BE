import mongoose from "mongoose";

const mediaSchema = new mongoose.Schema(
  {
    resourceType: {
      type: String,
      enum: ["image", "video"],
      required: true,
    },
    secureUrl: {
      type: String,
      required: true,
      trim: true,
    },
    publicId: {
      type: String,
      required: true,
      trim: true,
    },
    thumbnailUrl: {
      type: String,
      trim: true,
      default: "",
    },
    format: {
      type: String,
      trim: true,
      default: "",
    },
    width: {
      type: Number,
      default: 0,
    },
    height: {
      type: Number,
      default: 0,
    },
    duration: {
      type: Number,
      default: 0,
    },
    bytes: {
      type: Number,
      default: 0,
    },
    aspectRatio: {
      type: Number,
      default: 1,
    },
  },
  {
    _id: false,
  },
);

const postSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    userId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    firebaseUid: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    caption: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    location: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    hashtags: {
      type: [String],
      default: [],
      index: true,
    },
    mediaUrl: {
      type: String,
      trim: true,
      default: "",
    },
    mediaType: {
      type: String,
      enum: ["image", "video"],
    },
    privacy: {
      type: String,
      enum: ["public", "friends", "private"],
      default: "public",
    },
    media: {
      type: mediaSchema,
    },
    likesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    commentsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    sharesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

postSchema.index({ createdAt: -1 });
postSchema.index(
  { caption: "text", location: "text", hashtags: "text" },
  {
    name: "post_text_search_idx",
    weights: {
      caption: 5,
      location: 2,
      hashtags: 4,
    },
    partialFilterExpression: {
      isActive: true,
    },
  },
);

const Post = mongoose.models.Post || mongoose.model("Post", postSchema);

export default Post;
