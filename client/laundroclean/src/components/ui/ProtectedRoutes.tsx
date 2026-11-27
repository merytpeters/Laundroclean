"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "src/context/AuthContext";

export default function ProtectedRoute({
    children,
}: {
    children: React.ReactNode
}) {
    const { isAuthenticated, authUser } = useAuth();

    const router = useRouter();
    const pathname = usePathname();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!mounted || !isAuthenticated) return;

        if (authUser?.mustChangePassword && pathname !== "/change-password") {
            router.replace("/change-password");
            return;
        }

        if (authUser?.type === "CLIENT" && authUser.isVerified === false && pathname !== "/verify-email") {
            router.replace(`/verify-email?email=${encodeURIComponent(authUser.email)}`);
        }
    }, [mounted, isAuthenticated, authUser, pathname, router]);

    useEffect(() => {
        if (mounted && !isAuthenticated) {
            router.replace("/login");
        }
    }, [mounted, isAuthenticated, router]);

    if (!mounted || !isAuthenticated) {
        return null;
    }

    return children;
}