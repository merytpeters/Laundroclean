"use client";

import { Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FiCheckCircle } from "react-icons/fi";
import AuthForm from "src/components/ui/Forms/AuthForms";
import Button from "src/components/ui/Button/Button";
import styles from "../signup/signup.module.css";
import { useResendVerification, useVerifyEmail } from "src/hooks/auth/useAuth";

function VerifyEmailContent() {
    const searchParams = useSearchParams();
    const tokenFromUrl = searchParams.get("token") ?? "";
    const email = searchParams.get("email") ?? "";

    const verifyMutation = useVerifyEmail();
    const resendMutation = useResendVerification();
    const attempted = useRef(false);

    useEffect(() => {
        if (!tokenFromUrl || attempted.current) return;
        attempted.current = true;
        verifyMutation.mutate({ token: tokenFromUrl });
    }, [tokenFromUrl, verifyMutation]);

    if (verifyMutation.isSuccess) {
        return (
            <span className={styles.alertmessage}>
                <FiCheckCircle size={64} />
                <h3>Email Verified</h3>
                <p>Your email has been verified. You can now sign in.</p>
                <Link href="/login">Back to sign in</Link>
            </span>
        );
    }

    const onSubmit: NonNullable<React.ComponentPropsWithoutRef<"form">["onSubmit"]> = (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const token = String(data.get("token") ?? "").trim();
        if (!token) return;
        verifyMutation.mutate({ token });
    };

    return (
        <AuthForm
            title="Verify Your Email"
            subtitle="Use the verification token from your email"
            fields={[{
                label: "Verification token",
                inputProps: {
                    id: "token",
                    name: "token",
                    type: "text",
                    defaultValue: tokenFromUrl,
                    placeholder: "Paste your verification token",
                    required: true,
                },
            }]}
            onSubmit={onSubmit}
            actions={
                <>
                    <Button
                        type="submit"
                        text={verifyMutation.isPending ? "Verifying..." : "Verify Email"}
                        className={styles.signupbutton}
                    />
                    <Button
                        type="button"
                        disabled={!email || resendMutation.isPending}
                        text={resendMutation.isPending ? "Sending..." : "Resend verification email"}
                        className={styles.googlebutton}
                        onClick={() => resendMutation.mutate({ email })}
                    />
                    <Link href="/login">Back to sign in</Link>
                </>
            }
        />
    );
}

export default function VerifyEmailPage() {
    return (
        <Suspense fallback={<p>Loading...</p>}>
            <VerifyEmailContent />
        </Suspense>
    );
}
