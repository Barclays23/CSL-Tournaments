import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { appConfig } from "../../config/env.config.js";
import { AppError } from "../../shared/errors/appError.js";
import { normalizeEmail } from "../../shared/utils/normalizeInput.js";
import type { IUserRepository } from "../users/user.interfaces.js";
import type { SafeUserEntity, UserEntity } from "../users/user.types.js";
import type { AdminUserDTO } from "../users/user.dto.js";
import type { IUploadService } from "../uploads/upload.interfaces.js";
import type { ImageUploadFile } from "../uploads/upload.types.js";
import type { IAuthService } from "./auth.interfaces.js";
import type {
  AuthSessionDTO,
  LoginCredentials,
  RegistrationDto,
  RegistrationResponseDTO,
  VerifyEmailDto,
  VerificationEmailDto,
  VerificationStatusDTO,
  ResendVerificationDTO,
  InitialPasswordSetupDto,
} from "./auth.types.js";
import { EmailService } from "./email.service.js";
import { EmailVerificationStore } from "./emailVerification.store.js";

type ParsedIdentifier =
  | { type: "email"; value: string }
  | { type: "mobile"; value: string }
  | { type: "username"; value: string };

function hasVerifiedEmail(user: { emailVerified?: boolean; emailVerifiedAt?: Date | null }): boolean {
  return user.emailVerified === true && user.emailVerifiedAt instanceof Date;
}

export class AuthService implements IAuthService {
  constructor(
    private readonly _userRepository: IUserRepository,
    private readonly _uploadService: IUploadService,
    private readonly _emailService: EmailService,
    private readonly _verificationStore: EmailVerificationStore,
  ) {}

  async login(credentials: LoginCredentials): Promise<AuthSessionDTO> {
    const rawIdentifier = credentials.identifier?.trim();
    const password = credentials.password;
    if (!rawIdentifier || !password) throw new AppError("Credentials and password are required", 400, "VALIDATION_ERROR");

    const parsed = this.parseIdentifier(rawIdentifier);
    const user = await this.findUserByIdentifier(parsed);
    if (!user) {
      const labelMap: Record<ParsedIdentifier["type"], string> = {
        email: "email address", mobile: "mobile number", username: "username",
      };
      throw new AppError(`No account found with this ${labelMap[parsed.type]}`, 404, "USER_NOT_FOUND");
    }
    if (user.status !== "active") throw new AppError("Your account is inactive. Please contact an administrator", 403, "ACCOUNT_INACTIVE");

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) throw new AppError("Incorrect password", 401, "INVALID_CREDENTIALS");
    await this._userRepository.updateLastLoginAt(String(user._id), new Date());
    return this.createSession(user);
  }

  async completeInitialPasswordSetup(input: InitialPasswordSetupDto): Promise<void> {
    const tokenHash = createHash("sha256").update(input.token).digest("hex");
    const passwordHash = await bcrypt.hash(input.password, 12);
    const completed = await this._userRepository.completeInitialPasswordSetup(tokenHash, passwordHash, new Date());
    if (!completed) {
      throw new AppError("This password setup link is invalid, expired, or has already been used.", 400, "INITIAL_PASSWORD_SETUP_INVALID");
    }
  }

  async register(input: RegistrationDto, profilePhoto: ImageUploadFile): Promise<RegistrationResponseDTO> {
    this._verificationStore.assertConfigured();
    this._emailService.assertConfigured();

    const email = normalizeEmail(input.email)!;
    const mobile = input.mobile.trim().replace(/^\+?91(?=\d{10}$)/, "");
    const [existingEmail, existingMobile] = await Promise.all([
      this._userRepository.findUserByEmail(email),
      this._userRepository.findUserByMobile(mobile),
    ]);
    if (existingEmail) throw new AppError("This email address is already registered", 409, "DUPLICATE_EMAIL", { email: "Email already registered" });
    if (existingMobile) throw new AppError("This mobile number is already registered", 409, "DUPLICATE_MOBILE", { mobile: "Mobile number already registered" });

    let uploadedProfile: { url: string; publicId: string } | null = null;
    let createdUser: SafeUserEntity | null = null;
    try {
      uploadedProfile = await this._uploadService.uploadImage(profilePhoto, "user-profile");
      const passwordHash = await bcrypt.hash(input.password, 12);
      createdUser = await this._userRepository.createRegisteredUser({
        name: input.name.trim(),
        email,
        mobile,
        dateOfBirth: input.dateOfBirth,
        passwordHash,
        profilePic: uploadedProfile,
      });
      await this.issueVerificationCode(email);
      return { email, expiresInSeconds: appConfig.EMAIL_OTP_TTL_SECONDS };
    } catch (error) {
      if (createdUser) {
        await this._userRepository.deleteUser(String(createdUser._id)).catch(() => false);
      }
      if (uploadedProfile) {
        await this._uploadService.deleteUploadedImage(uploadedProfile.publicId).catch(() => undefined);
      }
      this.rethrowRegistrationDuplicate(error);
    }
  }

  async verifyEmail(input: VerifyEmailDto): Promise<AuthSessionDTO> {
    this._verificationStore.assertConfigured();
    const email = normalizeEmail(input.email)!;
    const user = await this._userRepository.findUserByEmail(email);
    if (!user || hasVerifiedEmail(user)) throw new AppError("The verification code is invalid or expired", 400, "INVALID_OTP");

    const attempts = await this._verificationStore.incrementAttempts(email);
    if (attempts > 6) {
      throw new AppError("The verification code is invalid or expired", 400, "INVALID_OTP");
    }

    const storedHash = await this._verificationStore.getOtpHash(email);
    if (!storedHash) throw new AppError("The verification code is invalid or expired", 400, "INVALID_OTP");

    const expectedHash = this.hashOtp(email, input.otp);
    const expectedBuffer = Buffer.from(expectedHash, "hex");
    const storedBuffer = Buffer.from(storedHash, "hex");
    if (expectedBuffer.length !== storedBuffer.length || !timingSafeEqual(expectedBuffer, storedBuffer)) {
      throw new AppError("The verification code is invalid or expired", 400, "INVALID_OTP");
    }

    const verifiedUser = await this._userRepository.markEmailVerified(email, new Date());
    if (!verifiedUser) throw new AppError("The verification code is invalid or expired", 400, "INVALID_OTP");
    await this._verificationStore.clearVerification(email);
    await this._userRepository.updateLastLoginAt(String(verifiedUser._id), new Date());

    try {
      await this._emailService.sendWelcomeEmail(verifiedUser.email, verifiedUser.name);
    } catch (error) {
      console.error("[EMAIL_WELCOME_SEND_FAILED]", error);
    }
    return this.createSession(verifiedUser);
  }

  async resendVerificationOtp(input: VerificationEmailDto): Promise<ResendVerificationDTO> {
    this._verificationStore.assertConfigured();
    this._emailService.assertConfigured();
    const email = normalizeEmail(input.email)!;
    const user = await this._userRepository.findUserByEmail(email);

    if (user && !hasVerifiedEmail(user)) {
      try {
        const cooldownStarted = await this._verificationStore.tryStartResendCooldown(email);
        if (cooldownStarted) await this.issueVerificationCode(email, true);
      } catch (error) {
        // Public resend responses must not disclose whether an account exists or
        // whether delivery/storage succeeded. Operational detail stays server-side.
        console.error("[AUTH_OTP_RESEND_FAILED]", {
          errorName: error instanceof Error ? error.name : "UnknownError",
          errorCode: error instanceof AppError ? error.errorCode : undefined,
        });
      }
    }

    return { email, resendAfterSeconds: appConfig.EMAIL_OTP_RESEND_SECONDS };
  }

  async getVerificationStatus(userId: string): Promise<VerificationStatusDTO> {
    this._verificationStore.assertConfigured();
    if (!userId?.trim()) throw new AppError("Authentication required", 401, "UNAUTHENTICATED");
    const user = await this._userRepository.findUserById(userId);
    if (!user || user.status !== "active") throw new AppError("User account is unavailable", 403, "ACCOUNT_INACTIVE");
    const email = user.email;
    if (hasVerifiedEmail(user)) {
      return { email, isVerified: true, otpExpiresInSeconds: 0, resendAfterSeconds: 0 };
    }
    const [otpExpiresInSeconds, resendAfterSeconds] = await Promise.all([
      this._verificationStore.getOtpTtl(email),
      this._verificationStore.getResendCooldown(email),
    ]);
    return { email, isVerified: false, otpExpiresInSeconds, resendAfterSeconds };
  }

  async getCurrentUser(userId: string): Promise<AdminUserDTO> {
    if (!userId?.trim()) throw new AppError("Authentication required", 401, "UNAUTHENTICATED");
    const user = await this._userRepository.findUserById(userId);
    if (!user) throw new AppError("User account not found", 404, "USER_NOT_FOUND");
    if (user.status !== "active") throw new AppError("User account is inactive", 403, "ACCOUNT_INACTIVE");
    return this.toAuthUserDTO(user);
  }

  private async issueVerificationCode(email: string, cooldownAlreadyStarted = false): Promise<void> {
    const otp = String(randomInt(0, 1_000_000)).padStart(6, "0");

    try {
      await this._verificationStore.resetAttempts(email);
      await this._verificationStore.saveOtpHash(email, this.hashOtp(email, otp));
      if (!cooldownAlreadyStarted) await this._verificationStore.startResendCooldown(email);
    } catch (error) {
      await this.clearVerificationAfterFailure(email, "redis");
      if (error instanceof AppError) throw error;
      throw new AppError(
        "Email verification storage is temporarily unavailable. Please try again.",
        503,
        "VERIFICATION_STORAGE_UNAVAILABLE",
      );
    }

    try {
      await this._emailService.sendVerificationEmail(email, otp);
    } catch (error) {
      console.error("[AUTH_OTP_EMAIL_DELIVERY_FAILED]", {
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorCode: error instanceof AppError ? error.errorCode : undefined,
      });
      await this.clearVerificationAfterFailure(email, "email");
      throw new AppError(
        "We could not send the verification email. Please try again.",
        503,
        "EMAIL_DELIVERY_FAILED",
      );
    }
  }

  private async clearVerificationAfterFailure(email: string, failedStage: "redis" | "email"): Promise<void> {
    try {
      await this._verificationStore.clearVerification(email);
    } catch (error) {
      console.error("[AUTH_OTP_CLEANUP_FAILED]", {
        failedStage,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }

  private hashOtp(email: string, otp: string): string {
    return createHmac("sha256", appConfig.JWT_SECRET).update(`${email}:${otp}`).digest("hex");
  }

  private createSession(user: UserEntity): AuthSessionDTO {
    const token = jwt.sign(
      { role: user.role, email: user.email },
      appConfig.JWT_SECRET,
      { subject: String(user._id), expiresIn: appConfig.JWT_EXPIRES_IN },
    );
    return { token, user: this.toAuthUserDTO(user) };
  }

  private parseIdentifier(raw: string): ParsedIdentifier {
    if (raw.includes("@")) return { type: "email", value: raw.toLowerCase() };
    const compactPhone = raw.replace(/[\s()-]/g, "");
    if (/^(?:\+91)?[6-9]\d{9}$/.test(compactPhone)) {
      return { type: "mobile", value: compactPhone.startsWith("+91") ? compactPhone.slice(3) : compactPhone };
    }
    return { type: "username", value: raw.toLowerCase() };
  }

  private findUserByIdentifier(parsed: ParsedIdentifier): Promise<UserEntity | null> {
    switch (parsed.type) {
      case "email": return this._userRepository.findUserByEmail(parsed.value);
      case "mobile": return this._userRepository.findUserByMobile(parsed.value);
      case "username": return this._userRepository.findUserByUsername(parsed.value);
    }
  }

  private toAuthUserDTO(user: SafeUserEntity | UserEntity): AdminUserDTO {
    return {
      _id: String(user._id), name: user.name, email: user.email,
      mobile: user.mobile ?? null, username: user.username ?? null,
      dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      role: user.role, isSuperAdmin: user.isSuperAdmin === true, status: user.status, profilePic: user.profilePic ?? null,
      emailVerified: hasVerifiedEmail(user),
    };
  }

  private rethrowRegistrationDuplicate(error: unknown): never {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: number }).code === 11000) {
      const keyPattern = "keyPattern" in error ? (error as { keyPattern?: Record<string, unknown> }).keyPattern : undefined;
      if (keyPattern?.mobile) throw new AppError("This mobile number is already registered", 409, "DUPLICATE_MOBILE", { mobile: "Mobile number already registered" });
      throw new AppError("This email address is already registered", 409, "DUPLICATE_EMAIL", { email: "Email already registered" });
    }
    throw error;
  }
}
