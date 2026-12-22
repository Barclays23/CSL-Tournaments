import type { AdminUserDTO } from "../users/user.types.js";
import type { Asset } from "../../shared/types/common.types.js";

/** Validated login payload. */
export interface LoginDto {
  identifier: string;
  password: string;
}
export type LoginInput = LoginDto;
export type LoginCredentials = LoginDto;

export interface AuthSessionDTO {
  token: string;
  user: AdminUserDTO;
}

export interface RegistrationDto {
  name: string;
  email: string;
  mobile: string;
  dateOfBirth: Date;
  password: string;
}

export interface RegistrationResponseDTO {
  email: string;
  expiresInSeconds: number;
}

export interface VerifyEmailDto {
  email: string;
  otp: string;
}

export interface VerificationEmailDto {
  email: string;
}

export interface VerificationStatusDTO {
  email: string;
  isVerified: boolean;
  otpExpiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface ResendVerificationDTO {
  email: string;
  resendAfterSeconds: number;
}

export interface InitialPasswordSetupDto {
  token: string;
  password: string;
}

export interface RegisteredProfile {
  profilePic: Asset;
}
