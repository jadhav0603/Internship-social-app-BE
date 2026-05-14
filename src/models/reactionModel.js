import mongoose from "mongoose";

const reactionSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: ["post", "comment"],
      required: true,
      index: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: "likes",
  },
);

reactionSchema.index({ targetType: 1, targetId: 1, userId: 1 }, { unique: true });
reactionSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
reactionSchema.index({ userId: 1, targetType: 1, targetId: 1 }, { name: "like_user_targets_idx" });

const Like = mongoose.models.Like || mongoose.model("Like", reactionSchema);

const OBSOLETE_LIKE_INDEXES = [
  "targetType_1_targetId_1_actor.actorId_1",
  "post_1",
  "user_1",
  "firebaseUid_1",
  "post_1_user_1",
];

export const ensureLikeIndexes = async () => {
  const existingIndexes = await Like.collection.indexes();
  const existingIndexNames = new Set(existingIndexes.map((index) => index.name));

  for (const indexName of OBSOLETE_LIKE_INDEXES) {
    if (!existingIndexNames.has(indexName)) {
      continue;
    }

    await Like.collection.dropIndex(indexName);
  }

  await Like.syncIndexes();
};

export default Like;
