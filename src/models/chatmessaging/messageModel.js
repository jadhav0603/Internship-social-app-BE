import mongoose from "mongoose";

const { Schema } = mongoose;

const messageVisibilitySchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    deletedForSelfAt: {
      type: Date,
      default: null,
    },
  },
  {
    _id: false,
  },
);

const attachmentSchema = new Schema(
  {
    kind: {
      type: String,
      enum: ["image", "video", "file"],
      default: "image",
    },
    url: {
      type: String,
      trim: true,
      default: "",
    },
    thumbnailUrl: {
      type: String,
      trim: true,
      default: "",
    },
    mimeType: {
      type: String,
      trim: true,
      default: "",
    },
    fileName: {
      type: String,
      trim: true,
      default: "",
    },
    size: {
      type: Number,
      default: 0,
      min: 0,
    },
    width: {
      type: Number,
      default: null,
      min: 0,
    },
    height: {
      type: Number,
      default: null,
      min: 0,
    },
    duration: {
      type: Number,
      default: null,
      min: 0,
    },
    publicId: {
      type: String,
      trim: true,
      default: "",
    },
    resourceType: {
      type: String,
      trim: true,
      default: "image",
    },
  },
  {
    _id: false,
  },
);

const messageSchema = new Schema(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: "ChatSession",
      required: true,
      index: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["text", "media", "image", "emoji", "system", "shared_content"],
      default: "text",
    },
    text: {
      type: String,
      trim: true,
      default: "",
    },
    normalizedText: {
      type: String,
      trim: true,
      default: "",
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
    },
    editedAt: {
      type: Date,
      default: null,
    },
    deletedForEveryoneAt: {
      type: Date,
      default: null,
      index: true,
    },
    deletedForEveryoneBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    visibility: {
      type: [messageVisibilitySchema],
      default: [],
    },
    sharedContent: {
      type: new Schema(
        {
          contentType: {
            type: String,
            enum: ["post", "reel", "profile"],
            required: true,
          },
          postId: {
            type: Schema.Types.ObjectId,
            ref: "Post",
            default: null,
          },
          userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            default: null,
          },
          thumbnailUrl: { type: String, trim: true, default: "" },
          mediaUrl: { type: String, trim: true, default: "" },
          caption: { type: String, trim: true, default: "" },
          authorName: { type: String, trim: true, default: "" },
          authorAvatar: { type: String, trim: true, default: "" },
          authorId: { type: String, trim: true, default: "" },
          username: { type: String, trim: true, default: "" },
          name: { type: String, trim: true, default: "" },
          profilePhoto: { type: String, trim: true, default: "" },
          bio: { type: String, trim: true, default: "" },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ conversationId: 1, sessionId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ "visibility.userId": 1, createdAt: -1 });
messageSchema.index({ normalizedText: "text" });

const Message =
  mongoose.models.Message || mongoose.model("Message", messageSchema);

export default Message;
