import { Router } from "express";
import { validate } from "../../middlewares/validate.middleware.js";
import { authenticate } from "../../middlewares/authenticate.middleware.js";
import { emailVerificationLimiter, loginLimiter, registrationLimiter, resendVerificationLimiter } from "../../middlewares/rateLimit.middleware.js";
import { imageUpload } from "../../middlewares/upload.middleware.js";
import { authController } from "../../container/dependencies.js";
import { loginSchema } from "./auth.schema.js";

export const authRouter = Router();

authRouter.post("/register", registrationLimiter, imageUpload.single("profilePhoto"), authController.register);
authRouter.get("/verification-status", authenticate, emailVerificationLimiter, authController.getVerificationStatus);
authRouter.post("/verify-email", emailVerificationLimiter, authController.verifyEmail);
authRouter.post("/complete-initial-password-setup", emailVerificationLimiter, authController.completeInitialPasswordSetup);
authRouter.post("/resend-verification", resendVerificationLimiter, authController.resendVerificationOtp);
authRouter.post("/login", loginLimiter, validate(loginSchema), authController.login);
authRouter.post("/logout", authController.logout);
authRouter.get("/me", authenticate, authController.getCurrentUser);
