import {
  revokeFirebaseRefreshTokens,
  updateFirebaseUserPassword,
} from "../config/firebaseAdmin.js";
import User from "../models/userModel.js";
import UserSettings from "../models/userSettingsModel.js";

const USERNAME_REGEX = /^[a-z0-9._]{3,30}$/;
const WEBSITE_REGEX = /^https?:\/\/.+/i;
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  return user;
};

const ensureSettings = async (userId) => {
  const settings = await UserSettings.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  return settings;
};

const toSettingsResponse = (user, settings) => ({
  user: {
    id: user._id.toString(),
    firebaseUid: user.firebaseUid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    emailVerified: user.emailVerified,
  },
  settings: {
    profile: settings.profile,
    privacy: settings.privacy,
    preferences: settings.preferences,
    notifications: settings.notifications,
    security: settings.security,
    timeManagement: settings.timeManagement,
    timeUsage: {
      dailySeconds: Object.fromEntries(settings.timeUsage?.dailySeconds || []),
      updatedAt: settings.timeUsage?.updatedAt || null,
    },
    createdAt: settings.createdAt,
    updatedAt: settings.updatedAt,
  },
});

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

  if (payload.bio !== undefined) {
    settingsUpdate["profile.bio"] = sanitizeString(payload.bio, 160);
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

  if (payload.allowTagsFrom !== undefined) {
    updates["privacy.allowTagsFrom"] = ensureAllowedValue(
      payload.allowTagsFrom,
      ["everyone", "followers", "no_one"],
      "allowTagsFrom",
    );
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

const toDayKeyFromMs = (timeMs) => {
  const date = new Date(timeMs);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

const startOfNextDayMs = (timeMs) => {
  const date = new Date(timeMs);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
};

const addRangeToDailySeconds = (dailySeconds = {}, startedAtMs, endedAtMs) => {
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endedAtMs) || endedAtMs <= startedAtMs) {
    return dailySeconds;
  }

  const next = {...dailySeconds};
  let cursor = startedAtMs;

  while (cursor < endedAtMs) {
    const segmentEnd = Math.min(endedAtMs, startOfNextDayMs(cursor));
    const seconds = Math.max(1, Math.floor((segmentEnd - cursor) / 1000));
    const dayKey = toDayKeyFromMs(cursor);
    next[dayKey] = (next[dayKey] || 0) + seconds;
    cursor = segmentEnd;
  }

  return next;
};

const trimDailySecondsHistory = (dailySeconds = {}, keepDays = 60) => {
  const now = Date.now();
  const keepFrom = toDayKeyFromMs(now - (keepDays - 1) * 24 * 60 * 60 * 1000);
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

  const merged = addRangeToDailySeconds(dailySeconds, sessionStartMs, sessionEndMs);
  const trimmed = trimDailySecondsHistory(merged, 60);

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

  const user = await ensureUser(authUser);
  const settings = await ensureSettings(user._id);
  const existingDailySeconds = Object.fromEntries(settings.timeUsage?.dailySeconds || []);

  const merged = { ...existingDailySeconds };
  Object.entries(snapshot).forEach(([dayKey, seconds]) => {
    const current = Number(merged[dayKey] || 0);
    merged[dayKey] = Math.max(current, seconds);
  });

  const trimmed = trimDailySecondsHistory(merged, 60);

  settings.set("timeUsage.dailySeconds", new Map(Object.entries(trimmed)));
  settings.set("timeUsage.updatedAt", new Date());
  await settings.save();

  return {
    usageByDaySeconds: trimmed,
    usageUpdatedAt: settings.timeUsage?.updatedAt || new Date(),
  };
};

export const changePassword = async (authUser, payload = {}) => {
  const newPassword = payload?.newPassword;

  if (typeof newPassword !== "string" || newPassword.trim().length < 8) {
    throw httpError(400, "newPassword must be at least 8 characters long.");
  }

  if (!isRecentSignIn(authUser.auth_time)) {
    throw httpError(
      401,
      "Recent sign-in is required. Reauthenticate on client and try again.",
    );
  }

  await updateFirebaseUserPassword(authUser.uid, newPassword.trim());
  await revokeFirebaseRefreshTokens(authUser.uid);
};

export const logoutFromAllSessions = async (authUser) => {
  const user = await User.findOneAndUpdate(
    { firebaseUid: authUser.uid },
    { $set: { fcmToken: "" } },
    { new: true },
  );

  await revokeFirebaseRefreshTokens(authUser.uid);
  return user ? { id: user._id.toString(), firebaseUid: user.firebaseUid } : null;
};
