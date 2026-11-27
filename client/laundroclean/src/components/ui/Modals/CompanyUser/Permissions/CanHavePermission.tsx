"use client";

import type { ReactNode } from "react";

import { useAuth } from "src/context/AuthContext";
import { hasPermission, type Permission } from 'src/types/roles/permissions';

interface CanProps {
    permission?: Permission;
    children: ReactNode;
    fallback?: ReactNode;
}

/**
 * Mirrors the backend `requirePermission` guard for UI elements.
 * The backend remains authoritative — this only avoids showing actions a user cannot perform.
 */
export function Can({ permission, children, fallback = null }: CanProps) {
    const { authUser } = useAuth();

    if (!permission) return <>{children}</>;

    const allowed =
        authUser?.type === "COMPANYUSER" &&
        hasPermission(authUser.role?.permissions, permission);

    return <>{allowed ? children : fallback}</>;
}

export const CanHavePermission = Can;
