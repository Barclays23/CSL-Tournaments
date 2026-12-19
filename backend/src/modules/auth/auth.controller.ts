import type { Request, Response, NextFunction } from "express";
import { ApiResponse } from "../../utils/apiResponse.utils.js";
import { HTTP_STATUS } from "../../shared/constants/http-status.constants.js";
import { AUTH_MESSAGES } from "../../shared/constants/messages.constants.js";
import { AUTH_COOKIE_NAME } from "../../shared/constants/app.constants.js";
import { appConfig } from "../../config/env.config.js";
import { AppError } from "../../shared/errors/appError.js";
import type { IAuthController, IAuthService } from "./auth.interfaces.js";
import type { AuthSessionDTO, RegistrationDto } from "./auth.types.js";
import type { AdminUserDTO } from "../users/user.types.js";
import type { ImageUploadFile } from "../uploads/upload.types.js";
import { loginSchema, registrationSchema, verifyEmailSchema, verificationEmailSchema, initialPasswordSetupSchema } from "./auth.schema.js";
import { getCookieMaxAge } from "../../utils/cookie.utils.js";

export class AuthController implements IAuthController {
  constructor(private readonly _authService: IAuthService) {}

  login = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const credentials = loginSchema.parse(request.body);
      const session: AuthSessionDTO = await this._authService.login(credentials);
      this.setSessionCookie(response, session.token);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success<AdminUserDTO>(AUTH_MESSAGES.LOGIN_SUCCESS, session.user));
    } catch (error) {
      next(error);
    }
  };

  register = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = registrationSchema.parse(request.body);
      const input: RegistrationDto = {
        name: parsed.name,
        email: parsed.email,
        mobile: parsed.mobile,
        password: parsed.password,
      };
      if (!request.file) {
        throw new AppError("A profile photo is required. And the photo should contain your clear face.", HTTP_STATUS.BAD_REQUEST, "PROFILE_PHOTO_REQUIRED", { profilePhoto: "Upload a profile photo" });
      }
      const profilePhoto: ImageUploadFile = {
        buffer: request.file.buffer,
        mimetype: request.file.mimetype,
        size: request.file.size,
      };
      const result = await this._authService.register(input, profilePhoto);
      response.status(HTTP_STATUS.CREATED).json(ApiResponse.success("Registration started. Verify your email to activate the account.", result));
    } catch (error) {
      next(error);
    }
  };

  completeInitialPasswordSetup = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = initialPasswordSetupSchema.parse(request.body);
      await this._authService.completeInitialPasswordSetup(input);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Your password has been set. You can now sign in."));
    } catch (error) { next(error); }
  };

  verifyEmail = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = verifyEmailSchema.parse(request.body);
      const session = await this._authService.verifyEmail(input);
      this.setSessionCookie(response, session.token);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Email verified successfully. Your account is ready.", session.user));
    } catch (error) {
      next(error);
    }
  };

  resendVerificationOtp = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = verificationEmailSchema.parse(request.body);
      const result = await this._authService.resendVerificationOtp(input);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("If an unverified account exists, a new verification code has been sent.", result));
    } catch (error) {
      next(error);
    }
  };

  getVerificationStatus = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const input = verificationEmailSchema.parse(request.query);
      const result = await this._authService.getVerificationStatus(input);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success("Verification status fetched", result));
    } catch (error) {
      next(error);
    }
  };

  logout = async (_request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      response.clearCookie(AUTH_COOKIE_NAME, {
        httpOnly: true,
        secure: appConfig.COOKIE_SECURE,
        sameSite: appConfig.COOKIE_SAME_SITE,
        path: "/",
      });
      response.status(HTTP_STATUS.OK).json(ApiResponse.success<null>(AUTH_MESSAGES.LOGOUT_SUCCESS, null));
    } catch (error) {
      next(error);
    }
  };

  getCurrentUser = async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = request.user?.id ?? "";
      const user = await this._authService.getCurrentUser(userId);
      response.status(HTTP_STATUS.OK).json(ApiResponse.success<AdminUserDTO>("Current user fetched", user));
    } catch (error) {
      next(error);
    }
  };

  private setSessionCookie(response: Response, token: string): void {
    response.cookie(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: appConfig.COOKIE_SECURE,
      sameSite: appConfig.COOKIE_SAME_SITE,
      path: "/",
      maxAge: getCookieMaxAge(),
    });
  }
}
