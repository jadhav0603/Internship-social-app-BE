import mongoose from "mongoose";

const { Schema } = mongoose;

const participantStateSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isVisible: {
      type: Boolean,
      default: true,
    },
    clearedAt: {
      type: Date,
      default: null,
    },
    unreadCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastReadMessageAt: {
      type: Date,
      default: null,
    },
    lastDeliveredMessageAt: {
      type: Date,
      default: null,
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    isMutedMessages: {
      type: Boolean,
      default: false,
    },
    isMutedCalls: {
      type: Boolean,
      default: false,
    },
  },
  {
    _id: false,
  },
);

const lastMessageSchema = new Schema(
  {
    messageId: {
      type: Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: "ChatSession",
      default: null,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    type: {
      type: String,
      default: "",
      trim: true,
    },
    textPreview: {
      type: String,
      default: "",
      trim: true,
    },
    createdAt: {
      type: Date,
      default: null,
    },
  },
  {
    _id: false,
  },
);

const conversationSchema = new Schema(
  {
    conversationKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    participants: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
      ],
      validate: {
        validator(value) {
          return Array.isArray(value) && value.length === 2;
        },
        message: "A conversation must have exactly two participants.",
      },
    },
    participantStates: {
      type: [participantStateSchema],
      validate: {
        validator(value) {
          return Array.isArray(value) && value.length === 2;
        },
        message: "A conversation must have exactly two participant states.",
      },
    },
    lastMessage: {
      type: lastMessageSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  },
);

conversationSchema.index({ participants: 1 });
conversationSchema.index({ "participantStates.userId": 1, updatedAt: -1 });
conversationSchema.index({ "participantStates.userId": 1, "participantStates.isVisible": 1, updatedAt: -1 });

const Conversation =
  mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);

export default Conversation;
