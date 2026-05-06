import crypto from "crypto";
import admin from "firebase-admin";
import env from "../config/env.js";
import { initializeFirebaseAdmin, isFirebaseAdminConfigured } from "../config/firebaseAdmin.js";
import PendingSignup from "../models/pendingSignupModel.js";
import User from "../models/userModel.js";
import { sendSignupOtpEmail } from "./emailService.js";
import { syncFirebaseUser } from "./authService.js";

const EMAIL_REGEX = /\S+@\S+\.\S+/;
const OTP_LENGTH = 6;
const OTP_HASH_ALGORITHM = "sha256";
const ENCRYPTION_ALGORITHM = "aes-256-gcm";
const PASSWORD_POLICY_REGEX =
  /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const ensureOtpConfig = () => {
  if (!env.signupOtpSecret) {
    throw new Error("SIGNUP_OTP_SECRET is not configured on the backend.");
  }

  if (!isFirebaseAdminConfigured()) {
    throw new Error("Firebase Admin is not configured on the backend.");
  }
};

const normalizeEmail = (email = "") => email.trim().toLowerCase();

const normalizeDisplayName = (displayName = "") => displayName.trim();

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

const ensureDisplayName = (displayName = "") => {
  const normalizedDisplayName = normalizeDisplayName(displayName);

  if (!normalizedDisplayName) {
    throw new Error("Name is required.");
  }

  return normalizedDisplayName;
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

const ensureOtp = (otp = "") => {
  const normalizedOtp = typeof otp === "string" ? otp.trim() : "";

  if (!/^\d{6}$/.test(normalizedOtp)) {
    throw new Error("Enter the 6-digit OTP.");
  }

  return normalizedOtp;
};

const getAuth = () => {
  ensureOtpConfig();
  initializeFirebaseAdmin();
  return admin.auth();
};

const getSecretKey = () =>
  crypto.createHash("sha256").update(env.signupOtpSecret).digest();

const hashOtp = (otpCode) =>
  crypto.createHmac(OTP_HASH_ALGORITHM, env.signupOtpSecret).update(otpCode).digest("hex");

const encryptPassword = (password) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, getSecretKey(), iv);
  const encryptedPassword = Buffer.concat([
    cipher.update(password, "utf8"),
    cipher.final(),
  ]);

  return {
    encryptedPassword: encryptedPassword.toString("hex"),
    passwordIv: iv.toString("hex"),
    passwordAuthTag: cipher.getAuthTag().toString("hex"),
  };
};

const decryptPassword = ({ encryptedPassword, passwordIv, passwordAuthTag }) => {
  const decipher = crypto.createDecipheriv(
    ENCRYPTION_ALGORITHM,
    getSecretKey(),
    Buffer.from(passwordIv, "hex"),
  );
  decipher.setAuthTag(Buffer.from(passwordAuthTag, "hex"));

  const decryptedPassword = Buffer.concat([
    decipher.update(Buffer.from(encryptedPassword, "hex")),
    decipher.final(),
  ]);

  return decryptedPassword.toString("utf8");
};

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

const ensureEmailDoesNotExist = async (email) => {
  const auth = getAuth();

  try {
    await auth.getUserByEmail(email);
    throw new Error("That email address is already in use.");
  } catch (error) {
    if (error?.code !== "auth/user-not-found") {
      throw error;
    }
  }

  const existingProfile = await User.findOne({ email });
  if (existingProfile) {
    throw new Error("That email address is already in use.");
  }
};

const sendOtpAndBuildResponse = async (pendingSignup, otpCode) => {
  await sendSignupOtpEmail({
    displayName: pendingSignup.displayName,
    email: pendingSignup.email,
    otpCode,
    expiresInMinutes: env.signupOtpExpiresMinutes,
  });

  return {
    email: pendingSignup.email,
    resendAvailableInSeconds: getResendAvailableInSeconds(pendingSignup.resendAvailableAt),
    otpExpiresInSeconds: getOtpExpiresInSeconds(pendingSignup.otpExpiresAt),
  };
};

export const startSignupOtpFlow = async ({ displayName, email, password }) => {
  ensureOtpConfig();

  const normalizedDisplayName = ensureDisplayName(displayName);
  const normalizedEmail = ensureEmail(email);
  const validPassword = ensurePassword(password);

  await ensureEmailDoesNotExist(normalizedEmail);

  const existingPendingSignup = await PendingSignup.findOne({ email: normalizedEmail });
  const canResend =
    !existingPendingSignup ||
    getResendAvailableInSeconds(existingPendingSignup.resendAvailableAt) === 0;

  if (!canResend) {
    const error = new Error("Please wait before requesting another OTP.");
    error.statusCode = 429;
    error.resendAvailableInSeconds = getResendAvailableInSeconds(
      existingPendingSignup.resendAvailableAt,
    );
    throw error;
  }

  const otpCode = generateOtpCode();
  const encryptedPasswordPayload = encryptPassword(validPassword);

  const pendingSignup = await PendingSignup.findOneAndUpdate(
    { email: normalizedEmail },
    {
      $set: {
        email: normalizedEmail,
        displayName: normalizedDisplayName,
        ...encryptedPasswordPayload,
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

  return sendOtpAndBuildResponse(pendingSignup, otpCode);
};

export const resendSignupOtp = async ({ email }) => {
  ensureOtpConfig();

  const normalizedEmail = ensureEmail(email);
  const pendingSignup = await PendingSignup.findOne({ email: normalizedEmail });

  if (!pendingSignup) {
    const error = new Error("Start sign-up again to request a new OTP.");
    error.statusCode = 404;
    throw error;
  }

  if (pendingSignup.otpExpiresAt.getTime() <= Date.now()) {
    await PendingSignup.deleteOne({ _id: pendingSignup._id });
    const error = new Error("Your OTP expired. Start sign-up again.");
    error.statusCode = 410;
    throw error;
  }

  const resendAvailableInSeconds = getResendAvailableInSeconds(pendingSignup.resendAvailableAt);
  if (resendAvailableInSeconds > 0) {
    const error = new Error("Please wait before requesting another OTP.");
    error.statusCode = 429;
    error.resendAvailableInSeconds = resendAvailableInSeconds;
    throw error;
  }

  const otpCode = generateOtpCode();
  pendingSignup.otpHash = hashOtp(otpCode);
  pendingSignup.otpExpiresAt = getOtpExpiryDate();
  pendingSignup.otpSentAt = new Date();
  pendingSignup.resendAvailableAt = getResendAvailableDate();
  pendingSignup.verificationAttempts = 0;
  await pendingSignup.save();

  return sendOtpAndBuildResponse(pendingSignup, otpCode);
};

export const verifySignupOtp = async ({ email, otp }) => {
  ensureOtpConfig();

  const normalizedEmail = ensureEmail(email);
  const normalizedOtp = ensureOtp(otp);
  const pendingSignup = await PendingSignup.findOne({ email: normalizedEmail });

  if (!pendingSignup) {
    const error = new Error("No pending sign-up was found for that email.");
    error.statusCode = 404;
    throw error;
  }

  if (pendingSignup.otpExpiresAt.getTime() <= Date.now()) {
    await PendingSignup.deleteOne({ _id: pendingSignup._id });
    const error = new Error("The OTP has expired. Start sign-up again.");
    error.statusCode = 410;
    throw error;
  }

  if (pendingSignup.verificationAttempts >= env.signupOtpMaxAttempts) {
    await PendingSignup.deleteOne({ _id: pendingSignup._id });
    const error = new Error("Too many incorrect OTP attempts. Start sign-up again.");
    error.statusCode = 429;
    throw error;
  }

  if (pendingSignup.otpHash !== hashOtp(normalizedOtp)) {
    pendingSignup.verificationAttempts += 1;
    await pendingSignup.save();
    const error = new Error("Invalid OTP. Please try again.");
    error.statusCode = 400;
    throw error;
  }

  await ensureEmailDoesNotExist(normalizedEmail);

  const auth = getAuth();
  const password = decryptPassword(pendingSignup);
  const firebaseUser = await auth.createUser({
    email: normalizedEmail,
    password,
    displayName: pendingSignup.displayName,
    emailVerified: true,
  });

  const syncedUser = await syncFirebaseUser({
    uid: firebaseUser.uid,
    email: firebaseUser.email,
    displayName: firebaseUser.displayName,
    picture: firebaseUser.photoURL,
    emailVerified: firebaseUser.emailVerified,
    providerData: firebaseUser.providerData,
  });

  await PendingSignup.deleteOne({ _id: pendingSignup._id });

  return {
    user: syncedUser,
    email: normalizedEmail,
  };
};
