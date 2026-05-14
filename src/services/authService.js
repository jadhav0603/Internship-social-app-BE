import { ensureDatabaseConnection, isDatabaseReady } from "../config/database.js";
import User from "../models/userModel.js";
import UserSettings from "../models/userSettingsModel.js";

const DEFAULT_AVATAR_URL =
  "https://res.cloudinary.com/dkrmoi6r8/image/upload/v1778671126/image-Photoroom_cw8izx.png";

const normalizePhotoUrl = (photoURL) => (typeof photoURL === "string" ? photoURL.trim() : "");
const normalizeCoverTheme = (coverTheme) =>
  typeof coverTheme === "string" ? coverTheme.trim() : "";

const getResolvedProfileImage = (user) =>
  normalizePhotoUrl(user?.profileImage);

const getResolvedGooglePhotoUrl = (user) =>
  normalizePhotoUrl(user?.googlePhotoURL);

const getResolvedDisplayPhotoUrl = (user) =>
  getResolvedProfileImage(user) ||
  normalizePhotoUrl(user?.googlePhotoURL) ||
  normalizePhotoUrl(user?.photoURL) ||
  DEFAULT_AVATAR_URL;

const getPrimaryProvider = (firebaseUser = {}) => {
  const signInProvider = firebaseUser.firebase?.sign_in_provider;
  if (signInProvider) {
    return signInProvider;
  }

  return Array.isArray(firebaseUser.providerData) && firebaseUser.providerData.length > 0
    ? firebaseUser.providerData[0].providerId || "password"
    : "password";
};

const toUserResponse = (user) => ({
  id: user._id.toString(),
  firebaseUid: user.firebaseUid,
  email: user.email,
  displayName: user.displayName,
  photoURL: getResolvedDisplayPhotoUrl(user),
  coverImg: normalizePhotoUrl(user.coverImg),
  coverTheme: normalizeCoverTheme(user.coverTheme),
  googlePhotoURL: getResolvedGooglePhotoUrl(user),
  bio: user.bio || "",
  about: user.bio || "",
  fcmToken: user.fcmToken,
  provider: user.provider,
  emailVerified: user.emailVerified,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const normalizeFcmToken = (fcmToken) => (typeof fcmToken === "string" ? fcmToken.trim() : "");
const normalizeDisplayName = (displayName) =>
  typeof displayName === "string" ? displayName.trim() : "";

const getEmailVerifiedValue = (firebaseUser = {}) => {
  if (typeof firebaseUser.email_verified === "boolean") {
    return firebaseUser.email_verified;
  }

  if (typeof firebaseUser.emailVerified === "boolean") {
    return firebaseUser.emailVerified;
  }

  return false;
};

const getDisplayName = (firebaseUser = {}) =>
  firebaseUser.name || firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "";

export const syncFirebaseUser = async (firebaseUser, options = {}) => {
  if (!isDatabaseReady()) {
    await ensureDatabaseConnection();
  }

  const existingUser = await User.findOne({ firebaseUid: firebaseUser.uid });
  const requestedDisplayName = normalizeDisplayName(options.displayName);
  const existingDisplayName = normalizeDisplayName(existingUser?.displayName);
  const firebaseDisplayName = normalizeDisplayName(getDisplayName(firebaseUser));
  const nextGooglePhotoURL = normalizePhotoUrl(firebaseUser.picture || existingUser?.googlePhotoURL || "");
  const nextProfileImage = normalizePhotoUrl(existingUser?.profileImage || "");
  const nextPhotoURL =
    nextProfileImage ||
    nextGooglePhotoURL ||
    normalizePhotoUrl(existingUser?.photoURL) ||
    DEFAULT_AVATAR_URL;
  const update = {
    firebaseUid: firebaseUser.uid,
    email: firebaseUser.email || "",
    // Keep MongoDB profile edits stable across app reloads unless client sends an explicit new name.
    displayName: requestedDisplayName || existingDisplayName || firebaseDisplayName,
    googlePhotoURL: nextGooglePhotoURL,
    profileImage: nextProfileImage,
    photoURL: nextPhotoURL,
    provider: getPrimaryProvider(firebaseUser),
    emailVerified: getEmailVerifiedValue(firebaseUser),
    lastLoginAt: new Date(),
  };

  if (typeof options.fcmToken === "string") {
    update.fcmToken = normalizeFcmToken(options.fcmToken);
  }

  const user = await User.findOneAndUpdate(
    { firebaseUid: firebaseUser.uid },
    { $set: update },
    {
      returnDocument: "after",
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );

  // Ensure settings document always exists for authenticated users.
  await UserSettings.findOneAndUpdate(
    { userId: user._id },
    { $setOnInsert: { userId: user._id } },
    {
      returnDocument: 'after',
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );

  return toUserResponse(user);
};

export const updateUserFcmToken = async (firebaseUid, fcmToken) => {
  if (!isDatabaseReady()) {
    await ensureDatabaseConnection();
  }

  const user = await User.findOneAndUpdate(
    { firebaseUid },
    { $set: { fcmToken: normalizeFcmToken(fcmToken) } },
    { returnDocument: "after" },
  );

  if (!user) {
    return null;
  }

  return toUserResponse(user);
};

export const getUserProfileByFirebaseUid = async (firebaseUid) => {
  if (!isDatabaseReady()) {
    await ensureDatabaseConnection();
  }

  const user = await User.findOne({ firebaseUid });

  if (!user) {
    return null;
  }

  return toUserResponse(user);
};
