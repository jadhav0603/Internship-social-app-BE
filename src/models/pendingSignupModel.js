import mongoose from "mongoose";

const pendingSignupSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
    },
    encryptedPassword: {
      type: String,
      required: true,
      trim: true,
    },
    passwordIv: {
      type: String,
      required: true,
      trim: true,
    },
    passwordAuthTag: {
      type: String,
      required: true,
      trim: true,
    },
    otpHash: {
      type: String,
      required: true,
      trim: true,
    },
    otpExpiresAt: {
      type: Date,
      required: true,
    },
    resendAvailableAt: {
      type: Date,
      required: true,
    },
    otpSentAt: {
      type: Date,
      required: true,
    },
    verificationAttempts: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

pendingSignupSchema.index({ otpExpiresAt: 1 });

const PendingSignup =
  mongoose.models.PendingSignup || mongoose.model("PendingSignup", pendingSignupSchema);

export default PendingSignup;
