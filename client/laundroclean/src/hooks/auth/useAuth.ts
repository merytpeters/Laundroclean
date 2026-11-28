import { toast } from "sonner";
import { useMutation } from "@tanstack/react-query";
import { registerUserService, loginUserService, forgotPasswordService, resetPasswordService, logoutService, refreshSessionService, verifyEmailService, resendVerificationService } from "src/services/authService/auth.service";
import { useRouter } from "next/navigation";
import { clearAccessToken, setAccessToken } from "src/lib/api/auth-store";
import { useAuth } from "src/context/AuthContext";


export function useRegisterUser() {
    return useMutation({
        mutationFn: registerUserService,

        onError(error) {
            toast.error(error.message);
        }
    });
}

export function useLoginUser() {
    const { setAuthUser, setAuthProfile, refetch } = useAuth();
    const router = useRouter();
    return useMutation({
        mutationFn: loginUserService,

        async onSuccess(data) {
            setAccessToken(data?.user.accessToken ?? null);
            toast.success(data?.message);
            const user = data?.user.user;
            if (!user) return;
            setAuthUser(user);

            try {
                const result = await refetch();
                setAuthProfile(result.data?.profile ?? null);
            } catch {
                setAuthProfile(null);
            }

            if (user.mustChangePassword) {
                router.push("/change-password");
            } else if (user.type === "CLIENT" && user.isVerified === false) {
                router.push(`/verify-email?email=${encodeURIComponent(user.email)}`);
            } else if (user.type === "CLIENT") {
                router.push("/user/dashboard");
            } else if (user.uiRole === "ADMIN") {
                router.push("/admin/dashboard#overview");
            } else {
                router.push("/staff/dashboard#overview");
            }
        },
        onError(error) {
            const cause = error.cause as {
                error?: string;
                retryAfter?: number;
            } | undefined;

            if (cause?.error === "Too many requests") {
                const minutes = cause.retryAfter
                    ? Math.ceil(cause.retryAfter / 60)
                    : null;

                toast.error(
                    minutes
                        ? `Too many attempts. Please try again in ${minutes} minutes.`
                        : "Too many attempts. Please try again later."
                );

                return;
            }

            toast.error(
                error.message || "Login failed. Please try again."
            );
        }
    })
}

export function useForgotPassword() {
    return useMutation({
        mutationFn: forgotPasswordService,

        onSuccess(data) {
            toast.success(data.message);
        },
        onError(error) {
            toast.error(error.message);
        }
    })
}

export function useResetPassword() {
    return useMutation({
        mutationFn: resetPasswordService,

        onSuccess(data) {
            toast.success(data.message);
        },
        onError(error) {
            toast.error(error.message);
        }
    })
}

export function useVerifyEmail() {
    return useMutation({
        mutationFn: verifyEmailService,

        onSuccess(data) {
            toast.success(data.message);
        },
        onError(error) {
            toast.error(error.message);
        }
    })
}

export function useResendVerification() {
    return useMutation({
        mutationFn: resendVerificationService,

        onSuccess(data) {
            toast.success(data.message);
        },
        onError(error) {
            toast.error(error.message);
        }
    })
}

export function useLogout() {
    const { setAuthUser, setAuthProfile } = useAuth();
    const router = useRouter();
    return useMutation({
        mutationFn: logoutService,

        onSuccess(data) {
            clearAccessToken();
            setAuthUser(null);
            setAuthProfile(null);
            if (data) {
                toast.success(data);
            }
            router.push("/login");
        },

        onError(error) {
            toast.error(error.message);
        }
    })
}

export function useRefreshSession() {
    const { refetch, setAuthUser, setAuthProfile } = useAuth();

    return useMutation({
        mutationFn: refreshSessionService,

        async onSuccess(data) {
            setAccessToken(data?.accessToken ?? null);
            if (data?.accessToken) {
                await refetch();
            } else {
                clearAccessToken();
                setAuthUser(null);
                setAuthProfile(null);
            }
        },

        onError(error) {
            clearAccessToken();
            setAuthUser(null);
            setAuthProfile(null);
            toast.error(error.message);
        }
    });
}