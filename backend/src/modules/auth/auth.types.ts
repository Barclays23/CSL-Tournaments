import type { AuthSessionDTO, LoginInput, LoginCredentials, RegistrationDto, RegistrationResponseDTO, VerifyEmailDto, VerificationEmailDto, VerificationStatusDTO, ResendVerificationDTO, InitialPasswordSetupDto } from "./auth.dto.js";
import type { AdminUserDTO } from "../users/user.types.js";

export interface JwtAdminPayload {
  sub: string;
  email: string;
  role: "user" | "admin";
  iat?: number;
  exp?: number;
}

export type JwtAuthPayload = JwtAdminPayload;
export type { AuthSessionDTO, LoginInput, LoginCredentials, RegistrationDto, RegistrationResponseDTO, VerifyEmailDto, VerificationEmailDto, VerificationStatusDTO, ResendVerificationDTO, InitialPasswordSetupDto, AdminUserDTO };
