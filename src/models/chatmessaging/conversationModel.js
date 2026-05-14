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

const messageVisibilitySchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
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

const embeddedSessionSchema = new Schema(
  {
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

const embeddedMessageSchema = new Schema(
  {
    sessionId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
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
    isActive: {
      type: Boolean,
      default: true,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    deletedForEveryoneAt: {
      type: Date,
      default: null,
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
          thumbnailUrl: {
            type: String,
            trim: true,
            default: "",
          },
          mediaUrl: {
            type: String,
            trim: true,
            default: "",
          },
          caption: {
            type: String,
            trim: true,
            default: "",
          },
          authorName: {
            type: String,
            trim: true,
            default: "",
          },
          authorAvatar: {
            type: String,
            trim: true,
            default: "",
          },
          authorId: {
            type: String,
            trim: true,
            default: "",
          },
          username: {
            type: String,
            trim: true,
            default: "",
          },
          name: {
            type: String,
            trim: true,
            default: "",
          },
          profilePhoto: {
            type: String,
            trim: true,
            default: "",
          },
          bio: {
            type: String,
            trim: true,
            default: "",
          },
          postUrl: {
            type: String,
            trim: true,
            default: "",
          },
          deepLink: {
            type: String,
            trim: true,
            default: "",
          },
        },
        {
          _id: false,
        },
      ),
      default: null,
    },
  },
  {
    timestamps: true,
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
          type: String,
          trim: true,
          lowercase: true,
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
    sessions: {
      type: [embeddedSessionSchema],
      default: () => [],
    },
    messages: {
      type: [embeddedMessageSchema],
      default: () => [],
    },
  },
  {
    timestamps: true,
  },
);

conversationSchema.index({ participants: 1 });
conversationSchema.index({ "participantStates.userId": 1, updatedAt: -1 });
conversationSchema.index({ "participantStates.userId": 1, "participantStates.isVisible": 1, updatedAt: -1 });
conversationSchema.index({ "messages._id": 1 });
conversationSchema.index({ "messages.senderId": 1 });
conversationSchema.index({ "messages.normalizedText": "text" });

const Conversation =
  mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);

export default Conversation;
