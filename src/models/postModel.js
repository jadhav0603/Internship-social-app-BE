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

const POST_TYPES = ["text", "image", "video"];
const textPostStyleSchema = new mongoose.Schema(
  {
    backgroundColor: {
      type: String,
      trim: true,
      default: "",
    },
    textColor: {
      type: String,
      trim: true,
      default: "",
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
    postType: {
      type: String,
      enum: POST_TYPES,
      required: true,
      index: true,
    },
    privacy: {
      type: String,
      enum: ["public", "friends", "private"],
      default: "public",
    },
    media: {
      type: mediaSchema,
      default: null,
    },
    textStyle: {
      type: textPostStyleSchema,
      default: null,
    },
    likesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    likedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    commentsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    savesCount: {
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

postSchema.pre("validate", function validatePostContent() {
  const caption = typeof this.caption === "string" ? this.caption.trim() : "";
  const hasMedia = Boolean(this.media?.resourceType && this.media?.secureUrl);

  if (!caption && !hasMedia) {
    throw new Error("Post cannot be empty.");
  }

  if (this.postType === "text") {
    if (hasMedia) {
      throw new Error("Text posts cannot include media.");
    }

    return;
  }

  if (this.textStyle) {
    throw new Error("Only text posts can include text styling.");
  }

  if (!hasMedia) {
    throw new Error(`${this.postType} posts must include media.`);
  }

  if (this.media.resourceType !== this.postType) {
    throw new Error("postType must match media.resourceType.");
  }
});

postSchema.index({ createdAt: -1 });

const Post = mongoose.models.Post || mongoose.model("Post", postSchema);

export default Post;
