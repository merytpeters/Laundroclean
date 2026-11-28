"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import AuthForm from "src/components/ui/Forms/AuthForms";
import Button from "src/components/ui/Button/Button";
import styles from "../signup/signup.module.css";
import { useAuth } from "src/context/AuthContext";
import { useChangePassword } from "src/hooks/profile/useProfile";
import { clearAccessToken } from "src/lib/api/auth-store";
import { validatePassword } from "src/utils/validatePassword";

export default function ChangePasswordPage() {
    const router = useRouter();
    const { authUser, isLoading, setAuthUser, setAuthProfile } = useAuth();
    const changePasswordMutation = useChangePassword();

    useEffect(() => {
        if (!isLoading && !authUser) {
            router.replace("/login");
        }
    }, [authUser, isLoading, router]);

    const onSubmit: NonNullable<React.ComponentPropsWithoutRef<"form">["onSubmit"]> = (event) => {
        event.preventDefault();

        const data = new FormData(event.currentTarget);
        const currentPassword = String(data.get("currentPassword") ?? "");
        const newPassword = String(data.get("newPassword") ?? "");
        const confirmPassword = String(data.get("confirmPassword") ?? "");

        const passwordError = validatePassword(newPassword);
        if (passwordError) {
            toast.error(passwordError);
            return;
        }
        if (newPassword !== confirmPassword) {
            toast.error("Passwords do not match");
            return;
        }

        changePasswordMutation.mutate(
            { currentPassword, newPassword },
            {
                onSuccess() {
                    clearAccessToken();
                    setAuthUser(null);
                    setAuthProfile(null);
                    router.replace("/login");
                },
            }
        );
    };

    return (
        <AuthForm
            title="Update Your Password"
            subtitle="Choose a new password to continue"
            fields={[
                {
                    label: "Current Password",
                    inputProps: {
                        id: "currentPassword",
                        name: "currentPassword",
                        type: "password",
                        placeholder: "Enter your current password",
                        required: true,
                    },
                },
                {
                    label: "New Password",
                    inputProps: {
                        id: "newPassword",
                        name: "newPassword",
                        type: "password",
                        placeholder: "Enter your new password",
                        required: true,
                    },
                },
                {
                    label: "Confirm New Password",
                    inputProps: {
                        id: "confirmPassword",
                        name: "confirmPassword",
                        type: "password",
                        placeholder: "Re-enter your new password",
                        required: true,
                    },
                },
            ]}
            onSubmit={onSubmit}
            actions={
                <Button
                    type="submit"
                    text={changePasswordMutation.isPending ? "Updating..." : "Update Password"}
                    className={styles.signupbutton}
                />
            }
        />
    );
}
