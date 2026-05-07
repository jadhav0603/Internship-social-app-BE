import mongoose from "mongoose";
import Post from "../src/models/postModel.js";
import User from "../src/models/userModel.js";
import dotenv from "dotenv";

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/socialApp";

const SAMPLE_REELS = [
  {
    caption: "Ocean waves relaxation 🌊 #nature #ocean",
    mediaUrl: "https://res.cloudinary.com/demo/video/upload/v1642500000/docs/video-player/wave.mp4",
    thumbnailUrl: "https://res.cloudinary.com/demo/video/upload/v1642500000/docs/video-player/wave.jpg",
    publicId: "sample_reel_ocean",
    likesCount: 1240,
    commentsCount: 56,
  },
  {
    caption: "Mountain peak view 🏔️ #climbing #view",
    mediaUrl: "https://res.cloudinary.com/demo/video/upload/v1642500000/docs/video-player/mountain.mp4",
    thumbnailUrl: "https://res.cloudinary.com/demo/video/upload/v1642500000/docs/video-player/mountain.jpg",
    publicId: "sample_reel_mountain",
    likesCount: 890,
    commentsCount: 32,
  },
  {
    caption: "Golden hour field 🌾 #sunset #peace",
    mediaUrl: "https://res.cloudinary.com/demo/video/upload/v1642500000/docs/video-player/field.mp4",
    thumbnailUrl: "https://res.cloudinary.com/demo/video/upload/v1642500000/docs/video-player/field.jpg",
    publicId: "sample_reel_field",
    likesCount: 2100,
    commentsCount: 120,
  }
];

async function seedReels() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("✅ Connected to MongoDB");

    const user = await User.findOne();
    if (!user) {
      console.log("❌ No user found.");
      process.exit(1);
    }

    for (const reel of SAMPLE_REELS) {
      await Post.findOneAndUpdate(
        { "media.publicId": reel.publicId },
        {
          author: user._id,
          userId: user.firebaseUid,
          firebaseUid: user.firebaseUid,
          caption: reel.caption,
          mediaUrl: reel.mediaUrl,
          mediaType: "video",
          postType: "reel",
          isActive: true,
          media: {
            secureUrl: reel.mediaUrl,
            resourceType: "video",
            publicId: reel.publicId,
            thumbnailUrl: reel.thumbnailUrl,
          },
          likesCount: reel.likesCount,
          commentsCount: reel.commentsCount,
        },
        { upsert: true }
      );
      console.log(`✅ Synced reel: ${reel.publicId}`);
    }

    console.log("\n🎬 Done! Switched to ultra-reliable Cloudinary links.");
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error("❌ Error:", error.message);
    process.exit(1);
  }
}

seedReels();
