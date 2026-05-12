import mongoose from "mongoose";

const sharedAudienceEnum = ["everyone", "followers", "no_one"];

const notificationsSchema = new mongoose.Schema(
  {
    likes: { type: Boolean, default: true },
    comments: { type: Boolean, default: true },
    follows: { type: Boolean, default: true },
    messages: { type: Boolean, default: true },
    mentions: { type: Boolean, default: true },
  },
  { _id: false },
);

const timeManagementSchema = new mongoose.Schema(
  {
    dailyLimitMinutes: { type: Number, default: 120, min: 1, max: 1440 },
    reminderEveryMinutes: { type: Number, default: 30, min: 1, max: 720 },
    lockAtLimit: { type: Boolean, default: false },
    bedtimeMode: { type: Boolean, default: false },
    bedtimeStart: { type: String, default: "23:00" },
    bedtimeEnd: { type: String, default: "07:00" },
  },
  { _id: false },
);

const blockedAccountSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    firebaseUid: { type: String, trim: true, default: "" },
    displayName: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
    username: { type: String, required: true, trim: true },
    blockedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const favouriteAccountSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    firebaseUid: { type: String, trim: true, default: "" },
    displayName: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
    username: { type: String, required: true, trim: true },
    favouritedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const timeUsageSchema = new mongoose.Schema(
  {
    dailySeconds: {
      type: Map,
      of: Number,
      default: () => ({}),
    },
    updatedAt: { type: Date, default: null },
  },
  { _id: false },
);

const settingsSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    profile: {
      username: { type: String, trim: true, lowercase: true, default: "" },
      bio: { type: String, trim: true, default: "" },
      website: { type: String, trim: true, default: "" },
      gender: {
        type: String,
        enum: ["", "female", "male", "non_binary", "prefer_not_to_say"],
        default: "",
      },
      dateOfBirth: { type: Date, default: null },
    },
    privacy: {
      accountVisibility: { type: String, enum: ["public", "private"], default: "public" },
      showActivityStatus: { type: Boolean, default: true },
      allowCommentsFrom: { type: String, enum: sharedAudienceEnum, default: "everyone" },
      allowMentionsFrom: { type: String, enum: sharedAudienceEnum, default: "everyone" },
      allowTagsFrom: { type: String, enum: sharedAudienceEnum, default: "everyone" },
      personalizedAds: { type: Boolean, default: false },
    },
    preferences: {
      darkMode: { type: Boolean, default: false },
      language: { type: String, trim: true, lowercase: true, default: "en" },
    },
    notifications: {
      type: notificationsSchema,
      default: () => ({}),
    },
    security: {
      loginAlerts: { type: Boolean, default: true },
      twoFactorEnabled: { type: Boolean, default: false },
    },
    timeManagement: {
      type: timeManagementSchema,
      default: () => ({}),
    },
    timeUsage: {
      type: timeUsageSchema,
      default: () => ({}),
    },
    blockedAccounts: {
      type: [blockedAccountSchema],
      default: () => [],
    },
    favouriteAccounts: {
      type: [favouriteAccountSchema],
      default: () => [],
    },
  },
  {
    timestamps: true,
  },
);

settingsSchema.index(
  { "profile.username": 1 },
  {
    unique: true,
    partialFilterExpression: {
      "profile.username": { $type: "string", $ne: "" },
    },
  },
);
settingsSchema.index({ userId: 1, "blockedAccounts.userId": 1 }, { name: "user_blocked_user_idx" });
settingsSchema.index({ userId: 1, "favouriteAccounts.userId": 1 }, { name: "user_favourite_user_idx" });

const UserSettings =
  mongoose.models.UserSettings || mongoose.model("UserSettings", settingsSchema);

export default UserSettings;
