import admin from "firebase-admin";
import env from "./env.js";
import { normalizeFirebaseToken } from "../utils/authToken.js";

const hasFirebaseConfig =
  Boolean(env.firebaseProjectId) &&
  Boolean(env.firebaseClientEmail) &&
  Boolean(env.firebasePrivateKey);

const getPrivateKey = () => env.firebasePrivateKey.replace(/\\n/g, "\n");

export const isFirebaseAdminConfigured = () => hasFirebaseConfig;

export const initializeFirebaseAdmin = () => {
  if (!hasFirebaseConfig || admin.apps.length > 0) {
    return;
  }

  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: env.firebaseProjectId,
      clientEmail: env.firebaseClientEmail,
      privateKey: getPrivateKey(),
    }),
  });
};

export const verifyFirebaseToken = async (token) => {
  if (!hasFirebaseConfig) {
    throw new Error("Firebase Admin is not configured on the backend.");
  }

  const normalizedToken = normalizeFirebaseToken(token);

  if (!normalizedToken) {
    throw new Error("Firebase ID token is empty after normalization.");
  }

  initializeFirebaseAdmin();
  return admin.auth().verifyIdToken(normalizedToken);
};

export const updateFirebaseUserPassword = async (firebaseUid, newPassword) => {
  if (!hasFirebaseConfig) {
    throw new Error("Firebase Admin is not configured on the backend.");
  }

  initializeFirebaseAdmin();
  return admin.auth().updateUser(firebaseUid, { password: newPassword });
};

export const updateFirebaseUserEmail = async (firebaseUid, email) => {
  if (!hasFirebaseConfig) {
    throw new Error("Firebase Admin is not configured on the backend.");
  }

  initializeFirebaseAdmin();
  return admin.auth().updateUser(firebaseUid, {
    email,
    emailVerified: false,
  });
};

export const updateFirebaseUserDisplayName = async (firebaseUid, displayName) => {
  if (!hasFirebaseConfig) {
    throw new Error("Firebase Admin is not configured on the backend.");
  }

  initializeFirebaseAdmin();
  return admin.auth().updateUser(firebaseUid, {
    displayName,
  });
};

export const revokeFirebaseRefreshTokens = async (firebaseUid) => {
  if (!hasFirebaseConfig) {
    throw new Error("Firebase Admin is not configured on the backend.");
  }

  initializeFirebaseAdmin();
  await admin.auth().revokeRefreshTokens(firebaseUid);
};

export const getFirebaseUserAuthProviders = async (firebaseUid) => {
  if (!hasFirebaseConfig) {
    throw new Error("Firebase Admin is not configured on the backend.");
  }

  initializeFirebaseAdmin();
  const userRecord = await admin.auth().getUser(firebaseUid);
  return (userRecord.providerData || []).map((entry) => entry.providerId).filter(Boolean);
};
