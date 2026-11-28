import { adminApi } from 'src/lib/api/adminApi';
import { authApi } from 'src/lib/api/authApi';
import { mapUser } from 'src/types/users/user.dto';
import { RegisterPayload, LoginPayload, AuthSession, ForgotPasswordPayload, ResetPasswordPayload, VerifyEmailPayload, ResendVerificationPayload } from 'src/types/auth/auth';
import { User } from 'src/types/users/user';

export async function registerUserService(payload: RegisterPayload): Promise<{
    user: User;
    message: string;
    warning?: string;
    defaultPassword?: string;
} | null> {
    const api =
        payload.type === "CLIENT"
            ? authApi
            : adminApi;

    const res = await api.registerUser(payload);

    if (!res.success) {
        throw new Error(res.message || 'Registration failed');
    }

    if (!res.data) return null;

    const user = mapUser(res.data.user);
    const message = res.message ?? 'Success';

    return {
        user,
        message,
        warning: res.warning,
        defaultPassword: res.data.defaultPassword,
    }
}

export async function loginUserService(payload: LoginPayload): Promise<{ user: AuthSession; message: string }| null> {
    const res = await authApi.loginUser(payload);

    if (!res.success) {
        const error = new Error(res.message || 'Login failed') as Error & { cause?: unknown };
        if (res.retryAfter !== undefined) {
            error.cause = {
                error: 'Too many requests',
                retryAfter: res.retryAfter,
            };
        }
        throw error;
    }

    if (!res.data) return null;
    const { user: authenticatedUser, accessToken } = res.data;
    const message = res.message ?? 'Success';


    const authSession: AuthSession = {
        user: mapUser(authenticatedUser),
        accessToken,
    };

    return {
        user: authSession,
        message,
    };
}

export async function forgotPasswordService(payload: ForgotPasswordPayload): Promise<{message: string}> {
    const res = await authApi.forgotPassword(payload);

    if (!res.success) {
        throw new Error(res.message || "Failed to send reset email");
    }

    const message = res.message ?? "Success"

    return {
        message
    }
}

export async function resetPasswordService(payload: ResetPasswordPayload): Promise<{message: string}> {
    const res = await authApi.resetPassword(payload);

    if (!res.success) {
        throw new Error(res.message || "Password reset failed");
    }

    const message = res.message ?? "Success"

    return {
        message
    }
}

export async function verifyEmailService(payload: VerifyEmailPayload): Promise<{ message: string }> {
    const res = await authApi.verifyEmail(payload);

    if (!res.success) {
        throw new Error(res.message || "Email verification failed");
    }

    return { message: res.message ?? "Email verified successfully" };
}

export async function resendVerificationService(payload: ResendVerificationPayload): Promise<{ message: string }> {
    const res = await authApi.resendVerification(payload);

    if (!res.success) {
        throw new Error(res.message || "Failed to resend verification email");
    }

    return { message: res.message ?? "Verification email sent" };
}

export async function logoutService(): Promise<string | null> {
    const res = await authApi.logout();

    if (!res.success) return null;

    return res.message ?? "Logged out Successfully"
}

export async function refreshSessionService(): Promise<{ accessToken: string } | null> {
    const res = await authApi.refreshToken();

    if (!res.success || !res.data?.accessToken) {
        throw new Error(res.message || "Session refresh failed");
    }

    return {
        accessToken: res.data.accessToken,
    };
}