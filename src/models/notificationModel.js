import mongoose from "mongoose";

const { Schema } = mongoose;

const NOTIFICATION_TYPES = [
  "like_post",
  "like_comment",
  "comment",
  "comment_reply",
  "comment_mention",
  "friend_request",
  "friend_accepted",
];

const notificationSchema = new Schema(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    postId: {
      type: Schema.Types.ObjectId,
      ref: "Post",
      default: null,
    },
    commentId: {
      type: Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
    },
    requestId: {
      type: Schema.Types.ObjectId,
      ref: "FriendRequest",
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    // TTL field — MongoDB will auto-delete documents 25 days after createdAt
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
    },
  },
  {
    timestamps: true,
    collection: "notifications",
  },
);

// TTL index: auto-delete 25 days after creation
notificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Fast lookup for a user's notifications list
notificationSchema.index({ recipientId: 1, createdAt: -1 });

// Fast unread count
notificationSchema.index({ recipientId: 1, isRead: 1 });

export const NOTIFICATION_TYPE = Object.freeze({
  LIKE_POST: "like_post",
  LIKE_COMMENT: "like_comment",
  COMMENT: "comment",
  COMMENT_REPLY: "comment_reply",
  COMMENT_MENTION: "comment_mention",
  FRIEND_REQUEST: "friend_request",
  FRIEND_ACCEPTED: "friend_accepted",
});

const Notification =
  mongoose.models.Notification ||
  mongoose.model("Notification", notificationSchema);

export default Notification;
