import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    firebaseUid: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    displayName: {
      type: String,
      trim: true,
      default: "",
    },
    photoURL: {
      type: String,
      trim: true,
      default: "",
    },
    profileImage: {
      type: String,
      trim: true,
      default: "",
    },
    coverImg: {
      type: String,
      trim: true,
      default: "",
    },
    coverTheme: {
      type: String,
      trim: true,
      default: "",
    },
    googlePhotoURL: {
      type: String,
      trim: true,
      default: "",
    },
    bio: {
      type: String,
      trim: true,
      default: "",
      maxlength: 160,
    },
    fcmToken: {
      type: String,
      trim: true,
      default: "",
    },
    provider: {
      type: String,
      trim: true,
      default: "password",
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    lastLoginAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

userSchema.index({ fcmToken: 1 });
userSchema.index({ email: 1 });
userSchema.index({ displayName: 1 }, { name: "user_display_name_idx" });
userSchema.index({ bio: 1 }, { name: "user_bio_idx" });
userSchema.index(
  { displayName: "text", bio: "text" },
  {
    name: "user_text_search_idx",
    weights: {
      displayName: 5,
      bio: 2,
    },
  },
);

const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
