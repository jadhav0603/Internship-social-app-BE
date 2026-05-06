import mongoose from "mongoose";

const { Schema } = mongoose;

const friendRequestSchema = new Schema(
  {
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    receiverId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected", "cancelled"],
      default: "pending",
      required: true,
    },
    respondedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "friend_requests",
  },
);

friendRequestSchema.pre("validate", function preValidate(next) {
  if (this.senderId && this.receiverId && this.senderId.equals(this.receiverId)) {
    return next(new Error("senderId and receiverId must be different."));
  }

  return next();
});

friendRequestSchema.index({ senderId: 1, receiverId: 1, status: 1 });
friendRequestSchema.index({ receiverId: 1, status: 1, createdAt: -1 });
friendRequestSchema.index({ senderId: 1, status: 1, createdAt: -1 });
friendRequestSchema.index(
  { senderId: 1, receiverId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
  },
);

const FriendRequest =
  mongoose.models.FriendRequest || mongoose.model("FriendRequest", friendRequestSchema);

export default FriendRequest;
