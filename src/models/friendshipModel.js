import mongoose from "mongoose";

const { Schema } = mongoose;

const friendshipSchema = new Schema(
  {
    userA: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userB: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: {
      createdAt: true,
      updatedAt: false,
    },
    collection: "friendships",
  },
);

friendshipSchema.pre("validate", function preValidate() {
  if (this.userA && this.userB && this.userA.equals(this.userB)) {
    throw new Error("userA and userB must be different.");
  }
});

friendshipSchema.index({ userA: 1, userB: 1 }, { unique: true });
friendshipSchema.index({ userA: 1 });
friendshipSchema.index({ userB: 1 });

const Friendship = mongoose.models.Friendship || mongoose.model("Friendship", friendshipSchema);

export default Friendship;
