import mongoose from "mongoose";

const { Schema } = mongoose;

const sessionVisibilitySchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    _id: false,
  },
);

const chatSessionSchema = new Schema(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: {
      type: String,
      trim: true,
      default: "",
    },
    visibility: {
      type: [sessionVisibilitySchema],
      default: [],
    },
    lastMessageAt: {
      type: Date,
      default: null,
    },
    lastMessageId: {
      type: Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    messageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

chatSessionSchema.index({ conversationId: 1, updatedAt: -1, _id: -1 });
chatSessionSchema.index({ conversationId: 1, "visibility.userId": 1, updatedAt: -1 });

const ChatSession =
  mongoose.models.ChatSession || mongoose.model("ChatSession", chatSessionSchema);

export default ChatSession;
