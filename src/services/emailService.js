import nodemailer from "nodemailer";
import env from "../config/env.js";

let transporter;

const ensureMailerConfig = () => {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass || !env.smtpFrom) {
    throw new Error("SMTP is not configured for OTP emails.");
  }
};

const getTransporter = () => {
  ensureMailerConfig();

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }

  return transporter;
};

export const sendSignupOtpEmail = async ({ displayName, email, otpCode, expiresInMinutes }) => {
  const greetingName = displayName.trim().split(" ").filter(Boolean)[0] || "there";
  const mailer = getTransporter();

  await mailer.sendMail({
    from: env.smtpFrom,
    to: email,
    subject: "Verify your Social App account",
    text: [
      `Hi ${greetingName},`,
      "",
      `Your Social App verification code is ${otpCode}.`,
      `It expires in ${expiresInMinutes} minute${expiresInMinutes === 1 ? "" : "s"}.`,
      "",
      "If you did not request this code, you can ignore this email.",
    ].join("\n"),
    html: `
      <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.6;">
        <p>Hi ${greetingName},</p>
        <p>Your Social App verification code is:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 6px; margin: 24px 0;">
          ${otpCode}
        </p>
        <p>
          This code expires in ${expiresInMinutes} minute${expiresInMinutes === 1 ? "" : "s"}.
        </p>
        <p>If you did not request this code, you can ignore this email.</p>
      </div>
    `,
  });
};

export const sendPasswordResetOtpEmail = async ({ displayName, email, otpCode, expiresInMinutes }) => {
  const greetingName = displayName.trim().split(" ").filter(Boolean)[0] || "there";
  const mailer = getTransporter();

  await mailer.sendMail({
    from: env.smtpFrom,
    to: email,
    subject: "Reset your Social App password",
    text: [
      `Hi ${greetingName},`,
      "",
      `Your Social App password reset code is ${otpCode}.`,
      `It expires in ${expiresInMinutes} minute${expiresInMinutes === 1 ? "" : "s"}.`,
      "",
      "If you did not request a password reset, you can ignore this email.",
    ].join("\n"),
    html: `
      <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.6;">
        <p>Hi ${greetingName},</p>
        <p>Your Social App password reset code is:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 6px; margin: 24px 0;">
          ${otpCode}
        </p>
        <p>
          This code expires in ${expiresInMinutes} minute${expiresInMinutes === 1 ? "" : "s"}.
        </p>
        <p>If you did not request a password reset, you can ignore this email.</p>
      </div>
    `,
  });
};
