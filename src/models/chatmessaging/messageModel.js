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
    url: {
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
      enum: ["text", "media", "system"],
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
  },
  {
    timestamps: true,
  },
);

messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ conversationId: 1, sessionId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ "visibility.userId": 1, createdAt: -1 });
messageSchema.index({ normalizedText: "text" });

const Message = mongoose.models.Message || mongoose.model("Message", messageSchema);

export default Message;
