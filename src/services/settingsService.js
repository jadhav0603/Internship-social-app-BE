import mongoose from "mongoose";
import {
  getFirebaseUserAuthProviders,
  revokeFirebaseRefreshTokens,
  updateFirebaseUserDisplayName,
  updateFirebaseUserEmail,
  updateFirebaseUserPassword,
} from "../config/firebaseAdmin.js";
import Friendship from "../models/friendshipModel.js";
import User from "../models/userModel.js";
import UserSettings from "../models/userSettingsModel.js";

const USERNAME_REGEX = /^[a-z0-9._]{3,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WEBSITE_REGEX = /^https?:\/\/.+/i;
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ABOUT_MAX_LENGTH = 160;
const MIN_TIMEZONE_OFFSET_MINUTES = -840;
const MAX_TIMEZONE_OFFSET_MINUTES = 840;

const httpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const sanitizeString = (value, maxLength) => {
  if (typeof value !== "string") {
    throw httpError(400, "Invalid payload type.");
  }

  const cleaned = value.trim();
  if (maxLength && cleaned.length > maxLength) {
    throw httpError(400, `Maximum allowed length is ${maxLength} characters.`);
  }

  return cleaned;
};

const parseBoolean = (value, fieldName) => {
  if (typeof value !== "boolean") {
    throw httpError(400, `${fieldName} must be a boolean value.`);
  }
  return value;
};

const ensureAllowedValue = (value, allowedValues, fieldName) => {
  if (!allowedValues.includes(value)) {
    throw httpError(400, `${fieldName} has an unsupported value.`);
  }
  return value;
};

const getUserSeedFromFirebaseAuth = (authUser) => ({
  firebaseUid: authUser.uid,
  email: authUser.email || "",
  displayName: authUser.name || authUser.email?.split("@")[0] || "",
  photoURL: authUser.picture || "",
  provider: authUser.firebase?.sign_in_provider || "password",
  emailVerified: Boolean(authUser.email_verified),
  lastLoginAt: new Date(),
});

const ensureUser = async (authUser) => {
  const user = await User.findOneAndUpdate(
    { firebaseUid: authUser.uid },
    { $setOnInsert: getUserSeedFromFirebaseAuth(authUser) },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
  );

  return user;
};

const ensureSettings = async (userId) => {
  const settings = await UserSettings.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
  );

  return settings;
};

const toBlockedAccountsResponse = (blockedAccounts = []) =>
  blockedAccounts
    .map((entry) => ({
      id: entry?._id?.toString() || "",
      accountId: entry?.userId?.toString() || "",
      firebaseUid: entry?.firebaseUid || "",
      username: entry?.username || entry?.displayName || entry?.email || "",
      displayName: entry?.displayName || entry?.username || "",
      email: entry?.email || "",
      blockedAt: entry?.blockedAt || null,
    }))
    .filter((entry) => entry.id && entry.username);

const toFavouriteAccountsResponse = (favouriteAccounts = []) =>
  favouriteAccounts
    .map((entry) => ({
      id: entry?._id?.toString() || "",
      accountId: entry?.userId?.toString() || "",
      firebaseUid: entry?.firebaseUid || "",
      username: entry?.username || entry?.displayName || entry?.email || "",
      displayName: entry?.displayName || entry?.username || "",
      email: entry?.email || "",
      favouritedAt: entry?.favouritedAt || null,
    }))
    .filter((entry) => entry.id && entry.username);

const toSettingsResponse = (user, settings) => {
  const resolvedPhotoURL = user.photoURL || user.googlePhotoURL || "";
  const rawProfile = settings.profile?.toObject ? settings.profile.toObject() : settings.profile || {};
  const resolvedAbout = rawProfile.bio || user.bio || "";
  const resolvedProfile = {
    ...rawProfile,
    bio: resolvedAbout,
    about: resolvedAbout,
  };

  return {
    user: {
      id: user._id.toString(),
      firebaseUid: user.firebaseUid,
      email: user.email,
      displayName: user.displayName,
      photoURL: resolvedPhotoURL,
      bio: resolvedAbout,
      about: resolvedAbout,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt || null,
      updatedAt: user.updatedAt || null,
    },
    settings: {
      profile: resolvedProfile,
      privacy: settings.privacy,
      preferences: settings.preferences,
      notifications: settings.notifications,
      security: settings.security,
      timeManagement: settings.timeManagement,
      timeUsage: {
        dailySeconds: Object.fromEntries(settings.timeUsage?.dailySeconds || []),
        updatedAt: settings.timeUsage?.updatedAt || null,
      },
      blockedAccounts: toBlockedAccountsResponse(settings.blockedAccounts),
      favouriteAccounts: toFavouriteAccountsResponse(settings.favouriteAccounts),
      createdAt: settings.createdAt,
      updatedAt: settings.updatedAt,
    },
  };
};

const isRecentSignIn = (authTimeSeconds, maxAgeMinutes = 5) => {
  if (!authTimeSeconds) {
    return false;
  }

  const ageMs = Date.now() - Number(authTimeSeconds) * 1000;
  return ageMs <= maxAgeMinutes * 60 * 1000;
};

const buildProfileUpdate = (payload = {}) => {
  const userUpdate = {};
  const settingsUpdate = {};

  if (payload.displayName !== undefined) {
    userUpdate.displayName = sanitizeString(payload.displayName, 80);
  }

  if (payload.email !== undefined) {
    const email = sanitizeString(payload.email, 320).toLowerCase();
    if (!email) {
      throw httpError(400, "email cannot be empty.");
    }
    if (!EMAIL_REGEX.test(email)) {
      throw httpError(400, "email must be a valid email address.");
    }
    userUpdate.email = email;
  }

  if (payload.photoURL !== undefined) {
    const photoURL = sanitizeString(payload.photoURL, 500);
    if (photoURL && !WEBSITE_REGEX.test(photoURL)) {
      throw httpError(400, "photoURL must be a valid http(s) URL.");
    }
    userUpdate.photoURL = photoURL;
  }

  if (payload.username !== undefined) {
    const username = sanitizeString(payload.username, 30).toLowerCase();
    if (username && !USERNAME_REGEX.test(username)) {
      throw httpError(
        400,
        "Username must be 3-30 characters and use letters, numbers, underscore, or dot.",
      );
    }
    settingsUpdate["profile.username"] = username;
  }

  const hasAboutUpdate = payload.about !== undefined || payload.bio !== undefined;
  if (hasAboutUpdate) {
    const nextAbout = sanitizeString(
      payload.about !== undefined ? payload.about : payload.bio,
      ABOUT_MAX_LENGTH,
    );
    settingsUpdate["profile.bio"] = nextAbout;
    userUpdate.bio = nextAbout;
  }

  if (payload.website !== undefined) {
    const website = sanitizeString(payload.website, 500);
    if (website && !WEBSITE_REGEX.test(website)) {
      throw httpError(400, "website must be a valid http(s) URL.");
    }
    settingsUpdate["profile.website"] = website;
  }

  if (payload.gender !== undefined) {
    settingsUpdate["profile.gender"] = ensureAllowedValue(
      payload.gender,
      ["", "female", "male", "non_binary", "prefer_not_to_say"],
      "gender",
    );
  }

  if (payload.dateOfBirth !== undefined) {
    if (payload.dateOfBirth === null || payload.dateOfBirth === "") {
      settingsUpdate["profile.dateOfBirth"] = null;
    } else {
      const dateOfBirth = new Date(payload.dateOfBirth);
      if (Number.isNaN(dateOfBirth.getTime())) {
        throw httpError(400, "dateOfBirth must be a valid date value.");
      }
      if (dateOfBirth > new Date()) {
        throw httpError(400, "dateOfBirth cannot be in the future.");
      }
      settingsUpdate["profile.dateOfBirth"] = dateOfBirth;
    }
  }

  return { userUpdate, settingsUpdate };
};

const buildPrivacyUpdate = (payload = {}) => {
  const updates = {};

  if (payload.privateAccount !== undefined) {
    const privateAccount = parseBoolean(payload.privateAccount, "privateAccount");
    updates["privacy.accountVisibility"] = privateAccount ? "private" : "public";
  }

  if (payload.accountVisibility !== undefined) {
    updates["privacy.accountVisibility"] = ensureAllowedValue(
      payload.accountVisibility,
      ["public", "private"],
      "accountVisibility",
    );
  }

  if (payload.showActivityStatus !== undefined) {
    updates["privacy.showActivityStatus"] = parseBoolean(
      payload.showActivityStatus,
      "showActivityStatus",
    );
  }

  if (payload.allowCommentsFrom !== undefined) {
    updates["privacy.allowCommentsFrom"] = ensureAllowedValue(
      payload.allowCommentsFrom,
      ["everyone", "followers", "no_one"],
      "allowCommentsFrom",
    );
  }

  if (payload.allowMentionsFrom !== undefined) {
    updates["privacy.allowMentionsFrom"] = ensureAllowedValue(
      payload.allowMentionsFrom,
      ["everyone", "followers", "no_one"],
      "allowMentionsFrom",
    );
  }

  if (payload.allowMentions !== undefined) {
    const allowMentions = parseBoolean(payload.allowMentions, "allowMentions");
    updates["privacy.allowMentionsFrom"] = allowMentions ? "everyone" : "no_one";
  }

  if (payload.allowTagsFrom !== undefined) {
    updates["privacy.allowTagsFrom"] = ensureAllowedValue(
      payload.allowTagsFrom,
      ["everyone", "followers", "no_one"],
      "allowTagsFrom",
    );
  }

  if (payload.personalizedAds !== undefined) {
    updates["privacy.personalizedAds"] = parseBoolean(payload.personalizedAds, "personalizedAds");
  }

  return updates;
};

const buildPreferencesUpdate = (payload = {}) => {
  const updates = {};

  if (payload.darkMode !== undefined) {
    updates["preferences.darkMode"] = parseBoolean(payload.darkMode, "darkMode");
  }

  if (payload.language !== undefined) {
    updates["preferences.language"] = sanitizeString(payload.language, 10).toLowerCase();
  }

  return updates;
};

const buildNotificationsUpdate = (payload = {}) => {
  const updates = {};

  if (payload.likes !== undefined) {
    updates["notifications.likes"] = parseBoolean(payload.likes, "likes");
  }
  if (payload.comments !== undefined) {
    updates["notifications.comments"] = parseBoolean(payload.comments, "comments");
  }
  if (payload.follows !== undefined) {
    updates["notifications.follows"] = parseBoolean(payload.follows, "follows");
  }
  if (payload.messages !== undefined) {
    updates["notifications.messages"] = parseBoolean(payload.messages, "messages");
  }
  if (payload.mentions !== undefined) {
    updates["notifications.mentions"] = parseBoolean(payload.mentions, "mentions");
  }

  return updates;
};

const parseIntegerInRange = (value, min, max, fieldName) => {
  if (!Number.isFinite(value)) {
    throw httpError(400, `${fieldName} must be a number.`);
  }

  const rounded = Math.round(value);
  if (rounded < min || rounded > max) {
    throw httpError(400, `${fieldName} must be between ${min} and ${max}.`);
  }

  return rounded;
};

const parseTimezoneOffsetMinutes = (value, fieldName = "timezoneOffsetMinutes") => {
  if (value === undefined || value === null || value === "") {
    return 0;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    throw httpError(400, `${fieldName} must be a number.`);
  }

  const rounded = Math.round(numeric);
  if (rounded < MIN_TIMEZONE_OFFSET_MINUTES || rounded > MAX_TIMEZONE_OFFSET_MINUTES) {
    throw httpError(
      400,
      `${fieldName} must be between ${MIN_TIMEZONE_OFFSET_MINUTES} and ${MAX_TIMEZONE_OFFSET_MINUTES}.`,
    );
  }

  return rounded;
};

const parseTimeHHMM = (value, fieldName) => {
  if (typeof value !== "string") {
    throw httpError(400, `${fieldName} must be a string in HH:MM format.`);
  }

  const cleaned = value.trim();
  if (!TIME_HH_MM_REGEX.test(cleaned)) {
    throw httpError(400, `${fieldName} must be in HH:MM format.`);
  }
  return cleaned;
};

const buildTimeManagementUpdate = (payload = {}) => {
  const updates = {};

  if (payload.dailyLimitMinutes !== undefined) {
    updates["timeManagement.dailyLimitMinutes"] = parseIntegerInRange(
      Number(payload.dailyLimitMinutes),
      1,
      1440,
      "dailyLimitMinutes",
    );
  }

  if (payload.reminderEveryMinutes !== undefined) {
    updates["timeManagement.reminderEveryMinutes"] = parseIntegerInRange(
      Number(payload.reminderEveryMinutes),
      1,
      720,
      "reminderEveryMinutes",
    );
  }

  if (payload.lockAtLimit !== undefined) {
    updates["timeManagement.lockAtLimit"] = parseBoolean(payload.lockAtLimit, "lockAtLimit");
  }

  if (payload.bedtimeMode !== undefined) {
    updates["timeManagement.bedtimeMode"] = parseBoolean(payload.bedtimeMode, "bedtimeMode");
  }

  if (payload.bedtimeStart !== undefined) {
    updates["timeManagement.bedtimeStart"] = parseTimeHHMM(payload.bedtimeStart, "bedtimeStart");
  }

  if (payload.bedtimeEnd !== undefined) {
    updates["timeManagement.bedtimeEnd"] = parseTimeHHMM(payload.bedtimeEnd, "bedtimeEnd");
  }

  return updates;
};

const getTimezoneOffsetMs = (timezoneOffsetMinutes = 0) =>
  Math.round(timezoneOffsetMinutes) * 60 * 1000;

const toDayKeyFromMs = (timeMs, timezoneOffsetMinutes = 0) => {
  const timezoneOffsetMs = getTimezoneOffsetMs(timezoneOffsetMinutes);
  const shiftedDate = new Date(timeMs - timezoneOffsetMs);
  const month = String(shiftedDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shiftedDate.getUTCDate()).padStart(2, "0");
  return `${shiftedDate.getUTCFullYear()}-${month}-${day}`;
};

const startOfNextDayMs = (timeMs, timezoneOffsetMinutes = 0) => {
  const timezoneOffsetMs = getTimezoneOffsetMs(timezoneOffsetMinutes);
  const shiftedDate = new Date(timeMs - timezoneOffsetMs);
  const nextShiftedDayStartMs = Date.UTC(
    shiftedDate.getUTCFullYear(),
    shiftedDate.getUTCMonth(),
    shiftedDate.getUTCDate() + 1,
  );
  return nextShiftedDayStartMs + timezoneOffsetMs;
};

const addRangeToDailySeconds = (
  dailySeconds = {},
  startedAtMs,
  endedAtMs,
  timezoneOffsetMinutes = 0,
) => {
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endedAtMs) || endedAtMs <= startedAtMs) {
    return dailySeconds;
  }

  const next = {...dailySeconds};
  let cursor = startedAtMs;

  while (cursor < endedAtMs) {
    const segmentEnd = Math.min(endedAtMs, startOfNextDayMs(cursor, timezoneOffsetMinutes));
    const seconds = Math.max(1, Math.floor((segmentEnd - cursor) / 1000));
    const dayKey = toDayKeyFromMs(cursor, timezoneOffsetMinutes);
    next[dayKey] = (next[dayKey] || 0) + seconds;
    cursor = segmentEnd;
  }

  return next;
};

const trimDailySecondsHistory = (
  dailySeconds = {},
  keepDays = 60,
  timezoneOffsetMinutes = 0,
) => {
  const now = Date.now();
  const keepFrom = toDayKeyFromMs(
    now - (keepDays - 1) * 24 * 60 * 60 * 1000,
    timezoneOffsetMinutes,
  );
  const trimmed = {};

  Object.entries(dailySeconds).forEach(([dayKey, value]) => {
    if (dayKey >= keepFrom) {
      trimmed[dayKey] = value;
    }
  });

  return trimmed;
};

const sanitizeUsageByDaySeconds = (usageByDaySeconds) => {
  if (
    !usageByDaySeconds ||
    typeof usageByDaySeconds !== "object" ||
    Array.isArray(usageByDaySeconds)
  ) {
    throw httpError(400, "usageByDaySeconds must be an object map.");
  }

  const sanitized = {};

  Object.entries(usageByDaySeconds).forEach(([dayKey, value]) => {
    if (!DAY_KEY_REGEX.test(dayKey)) {
      return;
    }

    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds < 0) {
      return;
    }

    sanitized[dayKey] = Math.round(seconds);
  });

  return sanitized;
};

const escapeRegex = (value = "") => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalizeLower = (value) => String(value || "").trim().toLowerCase();

const getFriendIdSet = async (userId) => {
  const friendships = await Friendship.find({
    $or: [{ userA: userId }, { userB: userId }],
  }).select("userA userB");

  const friendIds = new Set();
  friendships.forEach((row) => {
    const friendId = row.userA.equals(userId) ? row.userB.toString() : row.userA.toString();
    friendIds.add(friendId);
  });

  return friendIds;
};

const normalizeBlockedName = (name) => {
  if (typeof name !== "string") {
    throw httpError(400, "name must be a string.");
  }

  const cleaned = name.trim().replace(/^@+/, "");
  if (!cleaned) {
    throw httpError(400, "name is required.");
  }

  if (cleaned.length > 80) {
    throw httpError(400, "name must be at most 80 characters.");
  }

  return cleaned;
};

const normalizeFavouriteName = (name) => normalizeBlockedName(name);

const findUserByBlockName = async (requestedName) => {
  const requestedNameRegex = new RegExp(`^${escapeRegex(requestedName)}$`, "i");
  const requestedEmail = requestedName.toLowerCase();
  const requestedNameLower = requestedName.toLowerCase();
  const matchedUsers = await User.find({
    $or: [{ displayName: requestedNameRegex }, { email: requestedEmail }],
  })
    .limit(5)
    .sort({ createdAt: 1 });

  if (!matchedUsers || matchedUsers.length === 0) {
    throw httpError(404, "No account found with that name.");
  }

  const emailMatch = matchedUsers.find(
    (entry) => (entry.email || "").trim().toLowerCase() === requestedEmail,
  );

  const displayNameMatches = matchedUsers.filter(
    (entry) => (entry.displayName || "").trim().toLowerCase() === requestedNameLower,
  );

  if (!emailMatch && displayNameMatches.length > 1) {
    throw httpError(409, "Multiple accounts found with that name. Use email to block exact account.");
  }

  const matchedUser = emailMatch || displayNameMatches[0];
  if (!matchedUser) {
    throw httpError(404, "No account found with that name.");
  }

  return matchedUser;
};

const findUserByFavouriteName = async (requestedName) => findUserByBlockName(requestedName);

const findUserByBlockAccountId = async (accountIdRaw) => {
  if (typeof accountIdRaw !== "string" || !accountIdRaw.trim()) {
    throw httpError(400, "accountId is required.");
  }

  const accountId = accountIdRaw.trim();
  if (!mongoose.Types.ObjectId.isValid(accountId)) {
    throw httpError(400, "accountId is invalid.");
  }

  const matchedUser = await User.findById(accountId);
  if (!matchedUser) {
    throw httpError(404, "No account found with that id.");
  }

  return matchedUser;
};

const findUserByFavouriteAccountId = async (accountIdRaw) => findUserByBlockAccountId(accountIdRaw);

const isAlreadyBlocked = (blockedAccounts = [], matchedUser) => {
  const matchedUserId = matchedUser._id.toString();
  const matchedFirebaseUid = String(matchedUser.firebaseUid || "").trim();
  const matchedEmail = normalizeLower(matchedUser.email);
  const matchedDisplayName = normalizeLower(matchedUser.displayName);

  return blockedAccounts.some((entry) => {
    const blockedUserId = entry?.userId?.toString() || "";
    const blockedFirebaseUid = String(entry?.firebaseUid || "").trim();
    const blockedEmail = normalizeLower(entry?.email);
    const blockedUsername = normalizeLower(entry?.username);
    const blockedDisplayName = normalizeLower(entry?.displayName);

    return (
      (blockedUserId && blockedUserId === matchedUserId) ||
      (blockedFirebaseUid && blockedFirebaseUid === matchedFirebaseUid) ||
      (blockedEmail && blockedEmail === matchedEmail) ||
      (blockedUsername && (blockedUsername === matchedDisplayName || blockedUsername === matchedEmail)) ||
      (blockedDisplayName && blockedDisplayName === matchedDisplayName)
    );
  });
};

const isAlreadyFavourited = (favouriteAccounts = [], matchedUser) => {
  const matchedUserId = matchedUser._id.toString();
  const matchedFirebaseUid = String(matchedUser.firebaseUid || "").trim();
  const matchedEmail = normalizeLower(matchedUser.email);

  return favouriteAccounts.some((entry) => {
    const favouriteUserId = entry?.userId?.toString() || "";
    const favouriteFirebaseUid = String(entry?.firebaseUid || "").trim();
    const favouriteEmail = normalizeLower(entry?.email);

    return (
      (favouriteUserId && favouriteUserId === matchedUserId) ||
      (favouriteFirebaseUid && favouriteFirebaseUid === matchedFirebaseUid) ||
      (favouriteEmail && favouriteEmail === matchedEmail)
    );
  });
};

const toBlockSuggestion = (user, friendIdSet) => ({
  id: user._id.toString(),
  displayName: user.displayName || user.email?.split("@")[0] || "User",
  username: user.displayName || user.email?.split("@")[0] || "user",
  email: user.email || "",
  photoURL: user.photoURL || user.googlePhotoURL || "",
  isFriend: friendIdSet.has(user._id.toString()),
});

const toFavouriteSuggestion = (user, friendIdSet) => toBlockSuggestion(user, friendIdSet);

const toCandidateScore = (candidate, normalizedQuery) => {
  const displayName = normalizeLower(candidate.displayName);
  const email = normalizeLower(candidate.email);
  const startsWithMatch = displayName.startsWith(normalizedQuery) || email.startsWith(normalizedQuery);

  if (candidate.isFriend && startsWithMatch) {
    return 0;
  }
  if (candidate.isFriend) {
    return 1;
  }
  if (startsWithMatch) {
    return 2;
  }
  return 3;
};

const applySettingsUpdate = async (authUser, buildUpdate, payload) => {
  const user = await ensureUser(authUser);
  await ensureSettings(user._id);

  const update = buildUpdate(payload);
  if (Object.keys(update).length > 0) {
    try {
      await UserSettings.updateOne(
        { userId: user._id },
        { $set: update },
        { runValidators: true },
      );
    } catch (error) {
      if (error?.code === 11000) {
        throw httpError(409, "This username is already taken.");
      }
      throw error;
    }
  }

  const settings = await UserSettings.findOne({ userId: user._id });
  return toSettingsResponse(user, settings);
};

export const getMySettings = async (authUser) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  return toSettingsResponse(user, settings);
};

export const updateProfileSettings = async (authUser, payload = {}) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);

  const { userUpdate, settingsUpdate } = buildProfileUpdate(payload);
  const hasDisplayNameUpdate =
    Object.prototype.hasOwnProperty.call(userUpdate, "displayName") &&
    userUpdate.displayName !== user.displayName;

  if (
    Object.prototype.hasOwnProperty.call(userUpdate, "email") &&
    userUpdate.email !== user.email
  ) {
    await updateFirebaseUserEmail(authUser.uid, userUpdate.email);
    userUpdate.emailVerified = false;
  }

  if (hasDisplayNameUpdate) {
    await updateFirebaseUserDisplayName(authUser.uid, userUpdate.displayName);
  }

  let latestUser = user;
  if (Object.keys(userUpdate).length > 0) {
    latestUser = await User.findByIdAndUpdate(
      user._id,
      { $set: userUpdate },
      { new: true, runValidators: true },
    );
  }

  if (Object.keys(settingsUpdate).length > 0) {
    try {
      await UserSettings.updateOne(
        { userId: user._id },
        { $set: settingsUpdate },
        { runValidators: true },
      );
    } catch (error) {
      if (error?.code === 11000) {
        throw httpError(409, "This username is already taken.");
      }
      throw error;
    }
  }

  const latestSettings = await UserSettings.findById(settings._id);
  return toSettingsResponse(latestUser, latestSettings);
};

export const updatePrivacySettings = async (authUser, payload = {}) =>
  applySettingsUpdate(authUser, buildPrivacyUpdate, payload);

export const updatePreferenceSettings = async (authUser, payload = {}) =>
  applySettingsUpdate(authUser, buildPreferencesUpdate, payload);

export const updateNotificationSettings = async (authUser, payload = {}) =>
  applySettingsUpdate(authUser, buildNotificationsUpdate, payload);

export const getTimeManagementData = async (authUser) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);

  return {
    timeManagement: settings.timeManagement,
    usageByDaySeconds: Object.fromEntries(settings.timeUsage?.dailySeconds || []),
    usageUpdatedAt: settings.timeUsage?.updatedAt || null,
  };
};

export const updateTimeManagementSettings = async (authUser, payload = {}) =>
  applySettingsUpdate(authUser, buildTimeManagementUpdate, payload);

export const syncTimeUsageSession = async (authUser, payload = {}) => {
  const sessionStartMs = Number(payload.sessionStartMs);
  const sessionEndMs = Number(payload.sessionEndMs);
  const timezoneOffsetMinutes = parseTimezoneOffsetMinutes(payload.timezoneOffsetMinutes);

  if (!Number.isFinite(sessionStartMs) || !Number.isFinite(sessionEndMs)) {
    throw httpError(400, "sessionStartMs and sessionEndMs must be valid numbers.");
  }

  if (sessionEndMs <= sessionStartMs) {
    throw httpError(400, "sessionEndMs must be greater than sessionStartMs.");
  }

  const sessionDurationMs = sessionEndMs - sessionStartMs;
  const maxSessionDurationMs = 24 * 60 * 60 * 1000;
  if (sessionDurationMs > maxSessionDurationMs) {
    throw httpError(400, "Session duration is too long.");
  }

  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  const dailySeconds = Object.fromEntries(settings.timeUsage?.dailySeconds || []);

  const merged = addRangeToDailySeconds(
    dailySeconds,
    sessionStartMs,
    sessionEndMs,
    timezoneOffsetMinutes,
  );
  const trimmed = trimDailySecondsHistory(merged, 60, timezoneOffsetMinutes);

  settings.set("timeUsage.dailySeconds", new Map(Object.entries(trimmed)));
  settings.set("timeUsage.updatedAt", new Date());
  await settings.save();

  return {
    usageByDaySeconds: trimmed,
    usageUpdatedAt: settings.timeUsage?.updatedAt || new Date(),
  };
};

export const syncTimeUsageSnapshot = async (authUser, payload = {}) => {
  const snapshot = sanitizeUsageByDaySeconds(payload.usageByDaySeconds);
  const timezoneOffsetMinutes = parseTimezoneOffsetMinutes(payload.timezoneOffsetMinutes);

  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  const existingDailySeconds = Object.fromEntries(settings.timeUsage?.dailySeconds || []);

  const merged = { ...existingDailySeconds };
  Object.entries(snapshot).forEach(([dayKey, seconds]) => {
    const current = Number(merged[dayKey] || 0);
    merged[dayKey] = Math.max(current, seconds);
  });

  const trimmed = trimDailySecondsHistory(merged, 60, timezoneOffsetMinutes);

  settings.set("timeUsage.dailySeconds", new Map(Object.entries(trimmed)));
  settings.set("timeUsage.updatedAt", new Date());
  await settings.save();

  return {
    usageByDaySeconds: trimmed,
    usageUpdatedAt: settings.timeUsage?.updatedAt || new Date(),
  };
};

export const getBlockedAccounts = async (authUser) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  return toBlockedAccountsResponse(settings.blockedAccounts);
};

export const getBlockAccountSuggestions = async (authUser, payload = {}) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);

  const normalizedQuery = typeof payload.q === "string" ? payload.q.trim() : "";
  const parsedLimit = Number(payload.limit);
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(Math.floor(parsedLimit), 1), 25) : 12;

  const [friendIdSet, blockedAccounts] = await Promise.all([
    getFriendIdSet(user._id),
    Promise.resolve(settings.blockedAccounts || []),
  ]);

  const blockedUserIdSet = new Set(
    blockedAccounts
      .map((entry) => entry?.userId?.toString())
      .filter(Boolean),
  );
  const excludedUserIds = [user._id.toString(), ...Array.from(blockedUserIdSet)];
  const excludedObjectIds = excludedUserIds
    .filter((entry) => mongoose.Types.ObjectId.isValid(entry))
    .map((entry) => new mongoose.Types.ObjectId(entry));

  const baseMatch = {
    _id: { $nin: excludedObjectIds },
  };

  let users = [];

  if (!normalizedQuery) {
    const friendObjectIds = Array.from(friendIdSet)
      .filter((entry) => mongoose.Types.ObjectId.isValid(entry))
      .map((entry) => new mongoose.Types.ObjectId(entry));

    if (friendObjectIds.length === 0) {
      return [];
    }

    users = await User.find({
      ...baseMatch,
      _id: { $in: friendObjectIds, $nin: excludedObjectIds },
    })
      .select("displayName email photoURL googlePhotoURL")
      .sort({ displayName: 1, email: 1 })
      .limit(limit);

    return users.map((entry) => toBlockSuggestion(entry, friendIdSet));
  }

  const queryRegex = new RegExp(escapeRegex(normalizedQuery), "i");
  users = await User.find({
    ...baseMatch,
    $or: [{ displayName: queryRegex }, { email: queryRegex }],
  })
    .select("displayName email photoURL googlePhotoURL")
    .limit(Math.max(limit * 6, 40));

  const rankedCandidates = users
    .map((entry) => toBlockSuggestion(entry, friendIdSet))
    .sort((left, right) => {
      const leftScore = toCandidateScore(left, normalizeLower(normalizedQuery));
      const rightScore = toCandidateScore(right, normalizeLower(normalizedQuery));
      if (leftScore !== rightScore) {
        return leftScore - rightScore;
      }

      const leftName = normalizeLower(left.displayName);
      const rightName = normalizeLower(right.displayName);
      if (leftName !== rightName) {
        return leftName.localeCompare(rightName);
      }

      return normalizeLower(left.email).localeCompare(normalizeLower(right.email));
    })
    .slice(0, limit);

  return rankedCandidates;
};

export const blockAccount = async (authUser, payload = {}) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  const blockedAccounts = settings.blockedAccounts || [];
  const requestedAccountId = payload.accountId ?? payload.userId ?? payload.id;
  const matchedUser = requestedAccountId
    ? await findUserByBlockAccountId(requestedAccountId)
    : await findUserByBlockName(normalizeBlockedName(payload.name ?? payload.username ?? ""));

  if (matchedUser.firebaseUid === authUser.uid) {
    throw httpError(400, "You cannot block your own account.");
  }

  if (isAlreadyBlocked(blockedAccounts, matchedUser)) {
    throw httpError(409, "This account is already blocked.");
  }

  const blockedName = (
    matchedUser.displayName ||
    matchedUser.email?.split("@")[0] ||
    `user-${matchedUser._id.toString().slice(-6)}`
  ).trim();

  blockedAccounts.unshift({
    userId: matchedUser._id,
    firebaseUid: matchedUser.firebaseUid || "",
    displayName: matchedUser.displayName || blockedName,
    email: matchedUser.email || "",
    username: blockedName,
    blockedAt: new Date(),
  });

  settings.set("blockedAccounts", blockedAccounts);
  await settings.save();
  return toBlockedAccountsResponse(settings.blockedAccounts);
};

export const unblockAccount = async (authUser, blockedAccountId) => {
  if (typeof blockedAccountId !== "string" || !blockedAccountId.trim()) {
    throw httpError(400, "blockedAccountId is required.");
  }

  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  const currentBlocked = settings.blockedAccounts || [];
  const nextBlocked = currentBlocked.filter(
    (entry) => entry._id?.toString() !== blockedAccountId,
  );

  if (nextBlocked.length === currentBlocked.length) {
    throw httpError(404, "Blocked account not found.");
  }

  settings.set("blockedAccounts", nextBlocked);
  await settings.save();

  return toBlockedAccountsResponse(settings.blockedAccounts);
};

export const getFavouriteAccounts = async (authUser) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  return toFavouriteAccountsResponse(settings.favouriteAccounts);
};

export const getFavouriteAccountSuggestions = async (authUser, payload = {}) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);

  const normalizedQuery = typeof payload.q === "string" ? payload.q.trim() : "";
  const parsedLimit = Number(payload.limit);
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(Math.floor(parsedLimit), 1), 25) : 12;

  const [friendIdSet, favouriteAccounts] = await Promise.all([
    getFriendIdSet(user._id),
    Promise.resolve(settings.favouriteAccounts || []),
  ]);

  const favouriteUserIdSet = new Set(
    favouriteAccounts
      .map((entry) => entry?.userId?.toString())
      .filter(Boolean),
  );
  const excludedUserIds = [user._id.toString(), ...Array.from(favouriteUserIdSet)];
  const excludedObjectIds = excludedUserIds
    .filter((entry) => mongoose.Types.ObjectId.isValid(entry))
    .map((entry) => new mongoose.Types.ObjectId(entry));

  const baseMatch = {
    _id: { $nin: excludedObjectIds },
  };

  let users = [];

  if (!normalizedQuery) {
    const friendObjectIds = Array.from(friendIdSet)
      .filter((entry) => mongoose.Types.ObjectId.isValid(entry))
      .map((entry) => new mongoose.Types.ObjectId(entry));

    if (friendObjectIds.length === 0) {
      return [];
    }

    users = await User.find({
      ...baseMatch,
      _id: { $in: friendObjectIds, $nin: excludedObjectIds },
    })
      .select("displayName email photoURL profileImage googlePhotoURL")
      .sort({ displayName: 1, email: 1 })
      .limit(limit);

    return users.map((entry) => toFavouriteSuggestion(entry, friendIdSet));
  }

  const queryRegex = new RegExp(escapeRegex(normalizedQuery), "i");
  users = await User.find({
    ...baseMatch,
    $or: [{ displayName: queryRegex }, { email: queryRegex }],
  })
    .select("displayName email photoURL profileImage googlePhotoURL")
    .limit(Math.max(limit * 6, 40));

  const rankedCandidates = users
    .map((entry) => toFavouriteSuggestion(entry, friendIdSet))
    .sort((left, right) => {
      const leftScore = toCandidateScore(left, normalizeLower(normalizedQuery));
      const rightScore = toCandidateScore(right, normalizeLower(normalizedQuery));
      if (leftScore !== rightScore) {
        return leftScore - rightScore;
      }

      const leftName = normalizeLower(left.displayName);
      const rightName = normalizeLower(right.displayName);
      if (leftName !== rightName) {
        return leftName.localeCompare(rightName);
      }

      return normalizeLower(left.email).localeCompare(normalizeLower(right.email));
    })
    .slice(0, limit);

  return rankedCandidates;
};

export const favouriteAccount = async (authUser, payload = {}) => {
  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  const favouriteAccounts = settings.favouriteAccounts || [];
  const requestedAccountId = payload.accountId ?? payload.userId ?? payload.id;
  const matchedUser = requestedAccountId
    ? await findUserByFavouriteAccountId(requestedAccountId)
    : await findUserByFavouriteName(normalizeFavouriteName(payload.name ?? payload.username ?? ""));

  if (matchedUser.firebaseUid === authUser.uid) {
    throw httpError(400, "You cannot favourite your own account.");
  }

  if (isAlreadyFavourited(favouriteAccounts, matchedUser)) {
    throw httpError(409, "This account is already in favourites.");
  }

  const favouriteName = (
    matchedUser.displayName ||
    matchedUser.email?.split("@")[0] ||
    `user-${matchedUser._id.toString().slice(-6)}`
  ).trim();

  favouriteAccounts.unshift({
    userId: matchedUser._id,
    firebaseUid: matchedUser.firebaseUid || "",
    displayName: matchedUser.displayName || favouriteName,
    email: matchedUser.email || "",
    username: favouriteName,
    favouritedAt: new Date(),
  });

  settings.set("favouriteAccounts", favouriteAccounts);
  await settings.save();
  return toFavouriteAccountsResponse(settings.favouriteAccounts);
};

export const unfavouriteAccount = async (authUser, favouriteAccountId) => {
  if (typeof favouriteAccountId !== "string" || !favouriteAccountId.trim()) {
    throw httpError(400, "favouriteAccountId is required.");
  }

  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  const currentFavourites = settings.favouriteAccounts || [];
  const nextFavourites = currentFavourites.filter(
    (entry) => entry._id?.toString() !== favouriteAccountId,
  );

  if (nextFavourites.length === currentFavourites.length) {
    throw httpError(404, "Favourite account not found.");
  }

  settings.set("favouriteAccounts", nextFavourites);
  await settings.save();

  return toFavouriteAccountsResponse(settings.favouriteAccounts);
};

export const changePassword = async (authUser, payload = {}) => {
  const currentPassword = payload?.currentPassword;
  const newPassword = payload?.newPassword;
  const confirmPassword = payload?.confirmPassword;

  if (typeof newPassword !== "string" || newPassword.trim().length < 8) {
    throw httpError(400, "newPassword must be at least 8 characters long.");
  }

  if (typeof confirmPassword !== "string" || !confirmPassword.trim()) {
    throw httpError(400, "confirmPassword is required.");
  }

  if (newPassword.trim() !== confirmPassword.trim()) {
    throw httpError(400, "newPassword and confirmPassword do not match.");
  }

  if (!isRecentSignIn(authUser.auth_time)) {
    throw httpError(
      401,
      "Recent sign-in is required. Reauthenticate on client and try again.",
    );
  }

  const passwordToSet = newPassword.trim();
  const normalizedCurrent = typeof currentPassword === "string" ? currentPassword.trim() : "";
  let allowCreateWithoutCurrent = false;
  const signInProvider = authUser?.firebase?.sign_in_provider || "";
  const isGoogleSession = signInProvider === "google.com" || signInProvider === "google";
  try {
    const linkedProviders = await getFirebaseUserAuthProviders(authUser.uid);
    const hasGoogleProvider = linkedProviders.includes("google.com");
    const hasPasswordProvider = linkedProviders.includes("password");
    allowCreateWithoutCurrent = (hasGoogleProvider && !hasPasswordProvider) || isGoogleSession;
  } catch (error) {
    allowCreateWithoutCurrent = isGoogleSession;
    console.warn(
      "Failed to inspect linked Firebase providers for password mode detection:",
      error?.message || error,
    );
  }

  const shouldRequireCurrent = !allowCreateWithoutCurrent;

  if (shouldRequireCurrent) {
    if (!normalizedCurrent) {
      throw httpError(400, "currentPassword is required.");
    }

    if (normalizedCurrent === passwordToSet) {
      throw httpError(400, "New password must be different from current password.");
    }
  }

  await updateFirebaseUserPassword(authUser.uid, passwordToSet);
  await revokeFirebaseRefreshTokens(authUser.uid);

  return {
    mode: allowCreateWithoutCurrent ? "created" : "changed",
  };
};

export const logoutFromAllSessions = async (authUser) => {
  const user = await User.findOneAndUpdate(
    { firebaseUid: authUser.uid },
    { $set: { fcmToken: "" } },
    { returnDocument: 'after' },
  );

  await revokeFirebaseRefreshTokens(authUser.uid);
  return user ? { id: user._id.toString(), firebaseUid: user.firebaseUid } : null;
};
