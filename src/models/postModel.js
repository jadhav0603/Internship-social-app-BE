import mongoose from "mongoose";

const normalizeText = (value = "") => String(value ?? "").trim();

const normalizeHashtag = (value = "") => {
  const normalizedValue = normalizeText(value).replace(/^#+/, "").toLowerCase();

  if (!normalizedValue) {
    return "";
  }

  return `#${normalizedValue.replace(/[^a-z0-9_]+/g, "")}`;
};

const normalizeHashtags = (values = []) =>
  Array.from(
    new Set((Array.isArray(values) ? values : []).map(normalizeHashtag).filter(Boolean)),
  );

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
    fontStyle: {
      type: String,
      enum: ["normal", "italic"],
      default: "",
    },
    fontWeight: {
      type: String,
      enum: ["400", "500", "600", "700"],
      default: "",
    },
    fontSize: {
      type: Number,
      default: 0,
    },
  },
  {
    _id: false,
  },
);

const POST_TYPES = ["text", "image", "video"];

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
    hashtags: {
      type: [String],
      default: [],
      index: true,
      set: normalizeHashtags,
    },
    postType: {
      type: String,
      trim: true,
      default: "",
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

  if (!hasMedia) {
    throw new Error(`${this.postType} posts must include media.`);
  }

  if (this.media.resourceType !== this.postType) {
    throw new Error("postType must match media.resourceType.");
  }
});

postSchema.index({ isActive: 1, createdAt: -1, _id: -1 }, { name: "post_feed_page_idx" });
postSchema.index({ createdAt: -1 });
postSchema.index({ isActive: 1, createdAt: -1, _id: -1 }, { name: "post_feed_page_idx" });
postSchema.index({ firebaseUid: 1, isActive: 1, createdAt: -1 }, { name: "post_firebase_profile_idx" });
postSchema.index({ author: 1, isActive: 1, createdAt: -1 }, { name: "post_author_profile_idx" });
postSchema.index({ caption: 1 }, { name: "post_caption_idx" });
postSchema.index({ location: 1 }, { name: "post_location_idx" });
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
