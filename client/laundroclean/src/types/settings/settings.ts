import type { UserDto } from "src/types/users/user.dto";

export type SettingsRole = "ADMIN" | "STAFF" | "CLIENT";

export type SettingsSectionId =
    | "general"
    | "profilesettings"
    | "security"
    | "addresses"
    | "paymentmethods";

export type AddressFormValues = {
    addressLine1: string;
    addressLine2: string;
    city: string;
    state: string;
    postalCode: string;
};

export type PasswordFormValues = {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
};

export type PasswordField = "currentPassword" | "newPassword" | "confirmPassword";

export function getSettingsRole(user: UserDto): SettingsRole {
    if (user.type === "CLIENT") return "CLIENT";
    return user.role?.title === "ADMIN" ? "ADMIN" : "STAFF";
}

export function getInitialSection(
    hash: string,
    role: SettingsRole,
    canViewPaymentMethods: boolean
): SettingsSectionId {
    const normalized = hash.replace(/^#/, "").toLowerCase();

    if (
        normalized === "profilesettings" ||
        normalized === "profile"
    ) {
        return "profilesettings";
    }

    if (
        normalized === "security" ||
        normalized === "security&password" ||
        normalized === "securitypassword"
    ) {
        return "security";
    }

    if (normalized === "addresses" && role === "CLIENT") return "addresses";
    if (
        (normalized === "paymentmethods" || normalized === "paymentmethod") &&
        canViewPaymentMethods
    ) {
        return "paymentmethods";
    }

    return "general";
}
