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
