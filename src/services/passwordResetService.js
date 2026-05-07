import crypto from "crypto";
import admin from "firebase-admin";
import env from "../config/env.js";
import { initializeFirebaseAdmin, isFirebaseAdminConfigured } from "../config/firebaseAdmin.js";
import PendingPasswordReset from "../models/pendingPasswordResetModel.js";
import User from "../models/userModel.js";
import { sendPasswordResetOtpEmail } from "./emailService.js";

const EMAIL_REGEX = /\S+@\S+\.\S+/;
const OTP_LENGTH = 6;
const OTP_HASH_ALGORITHM = "sha256";
const PASSWORD_POLICY_REGEX =
  /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const ensureResetConfig = () => {
  if (!env.signupOtpSecret) {
    throw new Error("SIGNUP_OTP_SECRET is not configured on the backend.");
  }

  if (!isFirebaseAdminConfigured()) {
    throw new Error("Firebase Admin is not configured on the backend.");
  }
};

const normalizeEmail = (email = "") => email.trim().toLowerCase();

const ensureEmail = (email = "") => {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    throw new Error("Email is required.");
  }

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    throw new Error("Enter a valid email address.");
  }

  return normalizedEmail;
};

const ensureOtp = (otp = "") => {
  const normalizedOtp = typeof otp === "string" ? otp.trim() : "";

  if (!/^\d{6}$/.test(normalizedOtp)) {
    throw new Error("Enter the 6-digit OTP.");
  }

  return normalizedOtp;
};

const ensurePassword = (password = "") => {
  if (!password) {
    throw new Error("Password is required.");
  }

  if (!PASSWORD_POLICY_REGEX.test(password)) {
    throw new Error(
      "Password must be at least 8 characters and include uppercase, lowercase, number, and special character.",
    );
  }

  return password;
};

const getAuth = () => {
  ensureResetConfig();
  initializeFirebaseAdmin();
  return admin.auth();
};

const hashOtp = (otpCode) =>
  crypto.createHmac(OTP_HASH_ALGORITHM, env.signupOtpSecret).update(otpCode).digest("hex");

const generateOtpCode = () =>
  crypto.randomInt(10 ** (OTP_LENGTH - 1), 10 ** OTP_LENGTH).toString();

const getOtpExpiryDate = () =>
  new Date(Date.now() + env.signupOtpExpiresMinutes * 60 * 1000);

const getResendAvailableDate = () =>
  new Date(Date.now() + env.signupOtpResendCooldownSeconds * 1000);

const getResendAvailableInSeconds = (resendAvailableAt) =>
  Math.max(0, Math.ceil((new Date(resendAvailableAt).getTime() - Date.now()) / 1000));

const getOtpExpiresInSeconds = (otpExpiresAt) =>
  Math.max(0, Math.ceil((new Date(otpExpiresAt).getTime() - Date.now()) / 1000));

const getResetRecipient = async (email) => {
  const auth = getAuth();
  const firebaseUser = await auth.getUserByEmail(email).catch((error) => {
    if (error?.code === "auth/user-not-found") {
      throw new Error("No account was found for that email.");
    }

    throw error;
  });

  const profile = await User.findOne({ email });

  return {
    firebaseUser,
    displayName:
      profile?.displayName ||
      firebaseUser.displayName ||
      firebaseUser.email?.split("@")[0] ||
      "",
  };
};

const sendOtpAndBuildResponse = async (pendingReset, displayName, otpCode) => {
  await sendPasswordResetOtpEmail({
    displayName,
    email: pendingReset.email,
    otpCode,
    expiresInMinutes: env.signupOtpExpiresMinutes,
  });

  return {
    email: pendingReset.email,
    resendAvailableInSeconds: getResendAvailableInSeconds(pendingReset.resendAvailableAt),
    otpExpiresInSeconds: getOtpExpiresInSeconds(pendingReset.otpExpiresAt),
  };
};

export const startPasswordResetOtp = async ({ email }) => {
  ensureResetConfig();

  const normalizedEmail = ensureEmail(email);
  const { displayName } = await getResetRecipient(normalizedEmail);
  const existingPendingReset = await PendingPasswordReset.findOne({ email: normalizedEmail });
  const canResend =
    !existingPendingReset ||
    getResendAvailableInSeconds(existingPendingReset.resendAvailableAt) === 0;

  if (!canResend) {
    const error = new Error("Please wait before requesting another OTP.");
    error.statusCode = 429;
    error.resendAvailableInSeconds = getResendAvailableInSeconds(
      existingPendingReset.resendAvailableAt,
    );
    throw error;
  }

  const otpCode = generateOtpCode();
  const pendingReset = await PendingPasswordReset.findOneAndUpdate(
    { email: normalizedEmail },
    {
      $set: {
        email: normalizedEmail,
        otpHash: hashOtp(otpCode),
        otpExpiresAt: getOtpExpiryDate(),
        otpSentAt: new Date(),
        resendAvailableAt: getResendAvailableDate(),
        verificationAttempts: 0,
      },
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );

  return sendOtpAndBuildResponse(pendingReset, displayName, otpCode);
};

export const resendPasswordResetOtp = async ({ email }) => {
  ensureResetConfig();

  const normalizedEmail = ensureEmail(email);
  const { displayName } = await getResetRecipient(normalizedEmail);
  const pendingReset = await PendingPasswordReset.findOne({ email: normalizedEmail });

  if (!pendingReset) {
    const error = new Error("Start the password reset flow again.");
    error.statusCode = 404;
    throw error;
  }

  if (pendingReset.otpExpiresAt.getTime() <= Date.now()) {
    await PendingPasswordReset.deleteOne({ _id: pendingReset._id });
    const error = new Error("Your OTP expired. Start the password reset flow again.");
    error.statusCode = 410;
    throw error;
  }

  const resendAvailableInSeconds = getResendAvailableInSeconds(pendingReset.resendAvailableAt);
  if (resendAvailableInSeconds > 0) {
    const error = new Error("Please wait before requesting another OTP.");
    error.statusCode = 429;
    error.resendAvailableInSeconds = resendAvailableInSeconds;
    throw error;
  }

  const otpCode = generateOtpCode();
  pendingReset.otpHash = hashOtp(otpCode);
  pendingReset.otpExpiresAt = getOtpExpiryDate();
  pendingReset.otpSentAt = new Date();
  pendingReset.resendAvailableAt = getResendAvailableDate();
  pendingReset.verificationAttempts = 0;
  await pendingReset.save();

  return sendOtpAndBuildResponse(pendingReset, displayName, otpCode);
};

export const verifyPasswordResetOtp = async ({ email, otp, newPassword }) => {
  ensureResetConfig();

  const normalizedEmail = ensureEmail(email);
  const normalizedOtp = ensureOtp(otp);
  const validPassword = ensurePassword(newPassword);
  const pendingReset = await PendingPasswordReset.findOne({ email: normalizedEmail });

  if (!pendingReset) {
    const error = new Error("No pending password reset was found for that email.");
    error.statusCode = 404;
    throw error;
  }

  if (pendingReset.otpExpiresAt.getTime() <= Date.now()) {
    await PendingPasswordReset.deleteOne({ _id: pendingReset._id });
    const error = new Error("The OTP has expired. Start the password reset flow again.");
    error.statusCode = 410;
    throw error;
  }

  if (pendingReset.verificationAttempts >= env.signupOtpMaxAttempts) {
    await PendingPasswordReset.deleteOne({ _id: pendingReset._id });
    const error = new Error("Too many incorrect OTP attempts. Start the password reset flow again.");
    error.statusCode = 429;
    throw error;
  }

  if (pendingReset.otpHash !== hashOtp(normalizedOtp)) {
    pendingReset.verificationAttempts += 1;
    await pendingReset.save();
    const error = new Error("Invalid OTP. Please try again.");
    error.statusCode = 400;
    throw error;
  }

  const auth = getAuth();
  const firebaseUser = await auth.getUserByEmail(normalizedEmail).catch((error) => {
    if (error?.code === "auth/user-not-found") {
      throw new Error("No account was found for that email.");
    }

    throw error;
  });

  await auth.updateUser(firebaseUser.uid, {
    password: validPassword,
  });

  await PendingPasswordReset.deleteOne({ _id: pendingReset._id });

  return {
    email: normalizedEmail,
  };
};
