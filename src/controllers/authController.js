import {
  getUserProfileByFirebaseUid,
  syncFirebaseUser,
  updateUserFcmToken,
} from "../services/authService.js";
import {
  resendSignupOtp,
  startSignupOtpFlow,
  verifySignupOtp,
} from "../services/signupOtpService.js";
import {
  resendPasswordResetOtp,
  startPasswordResetOtp,
  verifyPasswordResetOtp,
} from "../services/passwordResetService.js";

const getErrorStatusCode = (error) => error?.statusCode || 500;

const getErrorPayload = (error, fallbackMessage) => {
  const payload = {
    success: false,
    message: error.message || fallbackMessage,
  };

  if (typeof error?.resendAvailableInSeconds === "number") {
    payload.resendAvailableInSeconds = error.resendAvailableInSeconds;
  }

  return payload;
};

export const startSignup = async (req, res) => {
  try {
    const signupState = await startSignupOtpFlow({
      displayName: req.body?.displayName,
      email: req.body?.email,
      password: req.body?.password,
    });

    return res.status(200).json({
      success: true,
      message: "OTP sent to your email address.",
      data: signupState,
    });
  } catch (error) {
    return res
      .status(getErrorStatusCode(error))
      .json(getErrorPayload(error, "Failed to start sign-up."));
  }
};

export const resendSignupVerificationOtp = async (req, res) => {
  try {
    const signupState = await resendSignupOtp({
      email: req.body?.email,
    });

    return res.status(200).json({
      success: true,
      message: "A new OTP has been sent to your email address.",
      data: signupState,
    });
  } catch (error) {
    return res
      .status(getErrorStatusCode(error))
      .json(getErrorPayload(error, "Failed to resend OTP."));
  }
};

export const verifySignup = async (req, res) => {
  try {
    const verificationResult = await verifySignupOtp({
      email: req.body?.email,
      otp: req.body?.otp,
    });

    return res.status(201).json({
      success: true,
      message: "OTP verified successfully.",
      data: verificationResult,
    });
  } catch (error) {
    return res
      .status(getErrorStatusCode(error))
      .json(getErrorPayload(error, "Failed to verify OTP."));
  }
};

export const startForgotPassword = async (req, res) => {
  try {
    const resetState = await startPasswordResetOtp({
      email: req.body?.email,
    });

    return res.status(200).json({
      success: true,
      message: "OTP sent to your email address.",
      data: resetState,
    });
  } catch (error) {
    return res
      .status(getErrorStatusCode(error))
      .json(getErrorPayload(error, "Failed to start password reset."));
  }
};

export const resendForgotPasswordOtp = async (req, res) => {
  try {
    const resetState = await resendPasswordResetOtp({
      email: req.body?.email,
    });

    return res.status(200).json({
      success: true,
      message: "A new OTP has been sent to your email address.",
      data: resetState,
    });
  } catch (error) {
    return res
      .status(getErrorStatusCode(error))
      .json(getErrorPayload(error, "Failed to resend password reset OTP."));
  }
};

export const verifyForgotPassword = async (req, res) => {
  try {
    const result = await verifyPasswordResetOtp({
      email: req.body?.email,
      otp: req.body?.otp,
      newPassword: req.body?.newPassword,
    });

    return res.status(200).json({
      success: true,
      message: "Password updated successfully.",
      data: result,
    });
  } catch (error) {
    return res
      .status(getErrorStatusCode(error))
      .json(getErrorPayload(error, "Failed to verify password reset OTP."));
  }
};

export const syncAuthenticatedUser = async (req, res) => {
  try {
    const user = await syncFirebaseUser(req.authUser, {
      displayName: req.body?.displayName,
      fcmToken: req.body?.fcmToken,
    });

    return res.status(200).json({
      success: true,
      message: "User synced successfully.",
      data: user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to sync user.",
    });
  }
};

export const updateAuthenticatedUserFcmToken = async (req, res) => {
  try {
    const user = await updateUserFcmToken(req.authUser.uid, req.body?.fcmToken);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User profile not found in database.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "FCM token updated successfully.",
      data: user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update FCM token.",
    });
  }
};

export const getAuthenticatedUser = async (req, res) => {
  try {
    const user = await getUserProfileByFirebaseUid(req.authUser.uid);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User profile not found in database.",
      });
    }

    return res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch user profile.",
    });
  }
};
