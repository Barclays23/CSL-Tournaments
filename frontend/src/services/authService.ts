import { USE_MOCK_API } from "@/config/env";
import { previewRepository } from "@/mocks/repository";
import { api, run } from "@/services/api";
import type { ApiResponse } from "@/types/api.types";
import type { AdminUser, RegistrationResponse, ResendVerificationResponse, VerificationStatus } from "@/types/auth.types";
import { ApiError } from "@/utils/errorHandler";

export function login(identifier: string, password: string): Promise<ApiResponse<AdminUser>> {
  return run(() =>
    USE_MOCK_API
      ? previewRepository.login(identifier, password)
      : api.post<ApiResponse<AdminUser>>("/auth/login", { identifier, password }).then((response) => response.data),
  );
}

export function register(formData: FormData): Promise<ApiResponse<RegistrationResponse>> {
  return run(() => {
    if (USE_MOCK_API) throw new ApiError(503, "Registration is unavailable in preview mode");
    return api.post<ApiResponse<RegistrationResponse>>("/auth/register", formData).then((response) => response.data);
  });
}

export function completeInitialPasswordSetup(token: string, password: string): Promise<ApiResponse<null>> {
  return run(() => api.post<ApiResponse<null>>("/auth/complete-initial-password-setup", { token, password }).then((response) => response.data));
}

export function getVerificationStatus(email: string): Promise<ApiResponse<VerificationStatus>> {
  return run(() => api.get<ApiResponse<VerificationStatus>>("/auth/verification-status", { params: { email } }).then((response) => response.data));
}

export function verifyEmail(email: string, otp: string): Promise<ApiResponse<AdminUser>> {
  return run(() => api.post<ApiResponse<AdminUser>>("/auth/verify-email", { email, otp }).then((response) => response.data));
}

export function resendVerificationOtp(email: string): Promise<ApiResponse<ResendVerificationResponse>> {
  return run(() => api.post<ApiResponse<ResendVerificationResponse>>("/auth/resend-verification", { email }).then((response) => response.data));
}

export function logout() {
  return run(() =>
    USE_MOCK_API
      ? previewRepository.logout()
      : api.post<ApiResponse<null>>("/auth/logout").then((response) => response.data),
  );
}

export function getCurrentUser(): Promise<ApiResponse<AdminUser | null>> {
  return run<ApiResponse<AdminUser | null>>(() =>
    USE_MOCK_API
      ? previewRepository.me()
      : api.get<ApiResponse<AdminUser | null>>("/auth/me").then((response) => response.data),
  );
}
