import type { LoginCredentials, AuthSessionDTO, RegistrationDto, RegistrationResponseDTO, VerifyEmailDto, VerificationEmailDto, VerificationStatusDTO, ResendVerificationDTO, InitialPasswordSetupDto } from "./auth.types.js";
import type { AdminUserDTO } from "../users/user.types.js";
import type { ControllerMethod } from "../../shared/types/common.types.js";
import type { ImageUploadFile } from "../uploads/upload.types.js";

export interface IAuthService {
  login(credentials: LoginCredentials): Promise<AuthSessionDTO>;
  completeInitialPasswordSetup(input: InitialPasswordSetupDto): Promise<void>;
  register(input: RegistrationDto, profilePhoto: ImageUploadFile): Promise<RegistrationResponseDTO>;
  verifyEmail(input: VerifyEmailDto): Promise<AuthSessionDTO>;
  resendVerificationOtp(input: VerificationEmailDto): Promise<ResendVerificationDTO>;
  getVerificationStatus(input: VerificationEmailDto): Promise<VerificationStatusDTO>;
  getCurrentUser(userId: string): Promise<AdminUserDTO>;
}
export interface IAuthController {
  login: ControllerMethod;
  completeInitialPasswordSetup: ControllerMethod;
  register: ControllerMethod;
  verifyEmail: ControllerMethod;
  resendVerificationOtp: ControllerMethod;
  getVerificationStatus: ControllerMethod;
  logout: ControllerMethod;
  getCurrentUser: ControllerMethod;
}
