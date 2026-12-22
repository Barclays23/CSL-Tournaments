import type { Asset } from "@/types/api.types";

export type AuthRole = "user" | "admin";

export interface AdminUser {
  _id: string;
  name: string;
  email: string;
  mobile?: string | null;
  dateOfBirth?: string | null;
  username?: string | null;
  role: AuthRole;
  isSuperAdmin?: boolean;
  status: "active" | "blocked";
  profilePic?: Asset | null;
  emailVerified?: boolean;
}

export interface RegistrationResponse {
  email: string;
  expiresInSeconds: number;
}

export interface VerificationStatus {
  email: string;
  isVerified: boolean;
  otpExpiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface ResendVerificationResponse {
  email: string;
  resendAfterSeconds: number;
}

// Email verification client contracts.
