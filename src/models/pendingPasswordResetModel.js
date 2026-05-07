import mongoose from "mongoose";

const pendingPasswordResetSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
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

pendingPasswordResetSchema.index({ otpExpiresAt: 1 });

const PendingPasswordReset =
  mongoose.models.PendingPasswordReset ||
  mongoose.model("PendingPasswordReset", pendingPasswordResetSchema);

export default PendingPasswordReset;
