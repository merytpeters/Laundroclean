import { apiRequest } from "./requests";
import { buildApiUrl } from "./requests";
import { LoginPayload, RegisterPayload, ForgotPasswordPayload, ResetPasswordPayload, VerifyEmailPayload, ResendVerificationPayload } from "src/types/auth/auth";
import { LoginResponseDto, AuthResponseDto, RefreshTokenResponseDto } from "src/types/auth/auth.dto";

export const authApi = {
    googleAuthUrl: () => buildApiUrl("/auth/google"),

    registerUser: (payload: RegisterPayload) =>
        apiRequest<AuthResponseDto>("/auth/client/register", {
            method: "POST",
            body: JSON.stringify(payload),
        }),

    loginUser: (payload: LoginPayload) =>
        apiRequest<LoginResponseDto>("/auth/login", {
            method: "POST",
            body: JSON.stringify(payload),
        }),

    forgotPassword: (payload: ForgotPasswordPayload) =>
        apiRequest<string>("/auth/forgot-password", {
            method: "POST",
            body: JSON.stringify(payload),
        }),
    
    resetPassword: (payload: ResetPasswordPayload) =>
        apiRequest<string>("/auth/reset-password", {
            method: "POST",
            body: JSON.stringify(payload),
        }),
    
    verifyEmail: (payload: VerifyEmailPayload) =>
        apiRequest<string>("/auth/verify-email", {
            method: "POST",
            body: JSON.stringify(payload),
        }),

    resendVerification: (payload: ResendVerificationPayload) =>
        apiRequest<string>("/auth/resend-verification", {
            method: "POST",
            body: JSON.stringify(payload),
        }),

    logout: () =>
        apiRequest<string>("auth/logout", {
            method: "POST"
        }),

    refreshToken: () =>
        apiRequest<RefreshTokenResponseDto>("/auth/refresh", {
            method: "POST",
        })
};