"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { FaCheckCircle, FaExclamationTriangle, FaMapMarkerAlt, FaShieldAlt } from "react-icons/fa";
import { AiOutlineEye, AiOutlineEyeInvisible } from "react-icons/ai";
import Button from "../Button/Button";
import styles from "./settingsUI.module.css";
import type {
    AddressFormValues,
    PasswordField,
    PasswordFormValues,
    SettingsRole,
} from "src/types/settings/settings";
import type { ProfileDto, UserDto } from "src/types/users/user.dto";
import { useResendVerification } from "src/hooks/auth/useAuth";
import { useChangePassword, useUpdateProfile } from "src/hooks/profile/useProfile";
import { useBankAccounts } from "src/hooks/paymentChannels/useBankAccount";
import { useAuth } from "src/context/AuthContext";
import { PERMISSIONS } from "src/types/roles/permissions";
import { validatePassword } from "src/utils/validatePassword";

const EMPTY_ADDRESS: AddressFormValues = {
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
};

const formatDate = (value?: string) => {
    if (!value) return "Not available";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not available";
    return date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
};

const roleLabel = (role: SettingsRole) =>
    role === "CLIENT" ? "Client" : role === "ADMIN" ? "Administrator" : "Staff";

const addressFromProfile = (profile: ProfileDto): AddressFormValues => ({
    addressLine1: profile.addressLine1 ?? "",
    addressLine2: profile.addressLine2 ?? "",
    city: profile.city ?? "",
    state: profile.state ?? "",
    postalCode: profile.postalCode ?? "",
});

const addressPayload = (values: AddressFormValues) => ({
    addressLine1: values.addressLine1.trim() || null,
    addressLine2: values.addressLine2.trim() || null,
    city: values.city.trim() || null,
    state: values.state.trim() || null,
    postalCode: values.postalCode.trim() || null,
});

const hasAddress = (profile: ProfileDto) =>
    Boolean(
        profile.addressLine1 ||
        profile.addressLine2 ||
        profile.city ||
        profile.state ||
        profile.postalCode
    );

export function GeneralSettings({
    user,
    role,
}: {
    user: UserDto;
    role: SettingsRole;
}) {
    const resendVerificationMutation = useResendVerification();
    const isVerified = user.isVerified !== false;

    return (
        <section className={styles.settingsPanel} id="general">
            <header className={styles.sectionHeader}>
                <h3>General Settings</h3>
                <p>
                    A quick overview of the account you are signed in with.
                </p>
            </header>

            <div className={styles.infoGrid}>
                <div className={styles.infoCard}>
                    <span>Full name</span>
                    <strong>
                        {[user.firstName, user.lastName].filter(Boolean).join(" ") ||
                            "Not available"}
                    </strong>
                </div>
                <div className={styles.infoCard}>
                    <span>Email address</span>
                    <strong className={styles.breakText}>{user.email}</strong>
                </div>
                <div className={styles.infoCard}>
                    <span>Account type</span>
                    <strong>{roleLabel(role)}</strong>
                </div>
                <div className={styles.infoCard}>
                    <span>Member since</span>
                    <strong>{formatDate(user.createdAt)}</strong>
                </div>
            </div>

            <div className={styles.securityInfo}>
                {isVerified ? (
                    <FaCheckCircle size={20} className={styles.successIcon} />
                ) : (
                    <FaExclamationTriangle size={20} className={styles.warningIcon} />
                )}
                <div>
                    <strong>
                        {isVerified ? "Email verified" : "Email verification pending"}
                    </strong>
                    <p>
                        {isVerified
                            ? "Your email address is confirmed on this account."
                            : "Verify your email address to complete account setup."}
                    </p>
                </div>
                {!isVerified && (
                    <Button
                        type="button"
                        text={
                            resendVerificationMutation.isPending
                                ? "Sending..."
                                : "Resend verification email"
                        }
                        className={styles.secondaryButton}
                        disabled={resendVerificationMutation.isPending}
                        onClick={() =>
                            resendVerificationMutation.mutate({ email: user.email })
                        }
                    />
                )}
            </div>
        </section>
    );
}

export function SecuritySettings({ user }: { user: UserDto }) {
    const [visiblePasswords, setVisiblePasswords] = useState<Record<PasswordField, boolean>>({
        currentPassword: false,
        newPassword: false,
        confirmPassword: false,
    });
    const changePasswordMutation = useChangePassword();

    const passwordFormData = useForm<PasswordFormValues>({
        defaultValues: {
            currentPassword: "",
            newPassword: "",
            confirmPassword: "",
        },
    });

    const togglePassword = (field: PasswordField) => {
        setVisiblePasswords((current) => ({ ...current, [field]: !current[field] }));
    };

    const handlePasswordChange = (values: PasswordFormValues) => {
        if (values.newPassword !== values.confirmPassword) {
            passwordFormData.setError("confirmPassword", {
                type: "validate",
                message: "Passwords do not match",
            });
            return;
        }

        const passwordError = validatePassword(values.newPassword);
        if (passwordError) {
            passwordFormData.setError("newPassword", {
                type: "validate",
                message: passwordError,
            });
            return;
        }

        const payload = {
            currentPassword: values.currentPassword,
            newPassword: values.newPassword,
        };
        changePasswordMutation.mutate(payload, {
            onSuccess: () => passwordFormData.reset(),
        });
    };

    return (
        <section className={styles.settingsPanel} id="security">
            <header className={styles.sectionHeader}>
                <h3>Security &amp; Password</h3>
                <p>
                    Keep your account secure. Your password is never displayed or
                    stored in plain text.
                </p>
            </header>

            <div className={styles.securityInfo}>
                <FaShieldAlt size={20} className={styles.successIcon} />
                <div>
                    <strong>Signed in as {user.email}</strong>
                    <p>
                        You will need your current password to set a new one.
                    </p>
                </div>
            </div>

            <form
                className={styles.settingsForm}
                onSubmit={passwordFormData.handleSubmit(handlePasswordChange)}
                aria-busy={changePasswordMutation.isPending}
            >
                <h4>Change Password</h4>
                <p className={styles.formHint}>
                    Use at least 7 characters, starting with an uppercase letter and
                    including one special character (!@#$%^&amp;*).
                </p>

                <div className={styles.securityFormGroup}>
                    {(
                        ["currentPassword", "newPassword", "confirmPassword"] as const
                    ).map((field) => {
                        const labels: Record<PasswordField, string> = {
                            currentPassword: "Current Password",
                            newPassword: "New Password",
                            confirmPassword: "Confirm new Password",
                        };
                        const error = passwordFormData.formState.errors[field];

                        return (
                            <span className={styles.formitem} key={field}>
                                <label htmlFor={`security-${field}`}>{labels[field]}</label>
                                <span className={styles.passwordWrapper}>
                                    <input
                                        id={`security-${field}`}
                                        type={visiblePasswords[field] ? "text" : "password"}
                                        autoComplete={
                                            field === "currentPassword"
                                                ? "current-password"
                                                : "new-password"
                                        }
                                        aria-invalid={Boolean(error)}
                                        aria-describedby={
                                            error ? `security-${field}-error` : undefined
                                        }
                                        {...passwordFormData.register(field, {
                                            required: `${labels[field]} is required`,
                                            validate:
                                                field === "newPassword"
                                                    ? (value) =>
                                                          validatePassword(value) ?? true
                                                    : undefined,
                                        })}
                                    />
                                    <button
                                        type="button"
                                        className={styles.showPasswordButton}
                                        onClick={() => togglePassword(field)}
                                        aria-label={
                                            visiblePasswords[field]
                                                ? `Hide ${labels[field]}`
                                                : `Show ${labels[field]}`
                                        }
                                        aria-pressed={visiblePasswords[field]}
                                    >
                                        {visiblePasswords[field] ? (
                                            <AiOutlineEyeInvisible size={20} />
                                        ) : (
                                            <AiOutlineEye size={20} />
                                        )}
                                    </button>
                                </span>
                                {error && (
                                    <small
                                        id={`security-${field}-error`}
                                        className={styles.fieldError}
                                    >
                                        {error.message}
                                    </small>
                                )}
                            </span>
                        );
                    })}
                </div>

                <div className={styles.panelActions}>
                    <Button
                        type="submit"
                        text={
                            changePasswordMutation.isPending
                                ? "Updating..."
                                : "Update password"
                        }
                        className={styles.savechangesbtn}
                        disabled={changePasswordMutation.isPending}
                    />
                    <a className={styles.textLink} href="/forgot-password">
                        Forgot your password? Request a reset link
                    </a>
                </div>
            </form>
        </section>
    );
}

export function AddressSettings({ profile }: { profile: ProfileDto }) {
    const [isEditing, setIsEditing] = useState(false);
    const [confirmClear, setConfirmClear] = useState(false);
    const updateProfileMutation = useUpdateProfile();

    const addressForm = useForm<AddressFormValues>({
        defaultValues: addressFromProfile(profile),
    });

    useEffect(() => {
        addressForm.reset(addressFromProfile(profile));
    }, [profile, addressForm]);

    const onSubmit = (values: AddressFormValues) => {
        updateProfileMutation.mutate(addressPayload(values), {
            onSuccess: () => setIsEditing(false),
        });
    };

    const handleClearAddress = () => {
        const clearedAddress = {
            addressLine1: null,
            addressLine2: null,
            city: null,
            state: null,
            postalCode: null,
        };

        updateProfileMutation.mutate(clearedAddress, {
            onSuccess: () => {
                addressForm.reset(EMPTY_ADDRESS);
                setConfirmClear(false);
                setIsEditing(false);
            },
        });
    };

    const savedAddress = hasAddress(profile);

    return (
        <section className={styles.settingsPanel} id="addresses">
            <header className={styles.sectionHeader}>
                <h3>Addresses</h3>
                <p>
                    Manage the contact address saved on your profile. This is the
                    address used for pickup and delivery bookings when you choose to
                    reuse your saved details.
                </p>
            </header>

            {savedAddress && !isEditing ? (
                <div className={styles.addressCard}>
                    <span className={styles.addressCardHeader}>
                        <FaMapMarkerAlt size={18} />
                        <strong>Saved address</strong>
                    </span>
                    <span className={styles.addressLines}>
                        <span>{profile.addressLine1}</span>
                        {profile.addressLine2 && <span>{profile.addressLine2}</span>}
                        <span>
                            {[profile.city, profile.state, profile.postalCode]
                                .filter(Boolean)
                                .join(", ")}
                        </span>
                    </span>
                    <div className={styles.panelActions}>
                        <Button
                            type="button"
                            text="Edit address"
                            className={styles.secondaryButton}
                            onClick={() => setIsEditing(true)}
                        />
                        <Button
                            type="button"
                            text="Remove address"
                            className={styles.deleteacctbtn}
                            disabled={updateProfileMutation.isPending}
                            onClick={() => setConfirmClear(true)}
                        />
                    </div>
                </div>
            ) : null}

            {!savedAddress && !isEditing && !confirmClear ? (
                <div className={styles.emptyState}>
                    <strong>No saved address yet</strong>
                    <p>Add an address to reuse it when placing a booking.</p>
                    <Button
                        type="button"
                        text="Add address"
                        className={styles.savechangesbtn}
                        onClick={() => setIsEditing(true)}
                    />
                </div>
            ) : null}

            {isEditing ? (
                <form
                    className={styles.settingsForm}
                    onSubmit={addressForm.handleSubmit(onSubmit)}
                    aria-busy={updateProfileMutation.isPending}
                >
                    <div className={styles.formrowgroup}>
                        <span className={styles.formitem}>
                            <label htmlFor="address-line1">Address line 1</label>
                            <input
                                id="address-line1"
                                type="text"
                                maxLength={200}
                                aria-invalid={Boolean(
                                    addressForm.formState.errors.addressLine1
                                )}
                                {...addressForm.register("addressLine1", {
                                    required: "Address line 1 is required",
                                    maxLength: {
                                        value: 200,
                                        message: "Address line 1 is too long",
                                    },
                                })}
                            />
                            {addressForm.formState.errors.addressLine1 && (
                                <small className={styles.fieldError}>
                                    {addressForm.formState.errors.addressLine1.message}
                                </small>
                            )}
                        </span>
                        <span className={styles.formitem}>
                            <label htmlFor="address-line2">Address line 2</label>
                            <input
                                id="address-line2"
                                type="text"
                                maxLength={200}
                                {...addressForm.register("addressLine2", {
                                    maxLength: {
                                        value: 200,
                                        message: "Address line 2 is too long",
                                    },
                                })}
                            />
                            {addressForm.formState.errors.addressLine2 && (
                                <small className={styles.fieldError}>
                                    {addressForm.formState.errors.addressLine2.message}
                                </small>
                            )}
                        </span>
                    </div>
                    <div className={styles.formrowgroup}>
                        <span className={styles.formitem}>
                            <label htmlFor="address-city">City</label>
                            <input
                                id="address-city"
                                type="text"
                                maxLength={80}
                                aria-invalid={Boolean(
                                    addressForm.formState.errors.city
                                )}
                                {...addressForm.register("city", {
                                    required: "City is required",
                                    maxLength: {
                                        value: 80,
                                        message: "City is too long",
                                    },
                                })}
                            />
                            {addressForm.formState.errors.city && (
                                <small className={styles.fieldError}>
                                    {addressForm.formState.errors.city.message}
                                </small>
                            )}
                        </span>
                        <span className={styles.formitem}>
                            <label htmlFor="address-state">State</label>
                            <input
                                id="address-state"
                                type="text"
                                maxLength={80}
                                {...addressForm.register("state", {
                                    maxLength: {
                                        value: 80,
                                        message: "State is too long",
                                    },
                                })}
                            />
                            {addressForm.formState.errors.state && (
                                <small className={styles.fieldError}>
                                    {addressForm.formState.errors.state.message}
                                </small>
                            )}
                        </span>
                        <span className={styles.formitem}>
                            <label htmlFor="address-postal">Postal code</label>
                            <input
                                id="address-postal"
                                type="text"
                                maxLength={20}
                                {...addressForm.register("postalCode", {
                                    maxLength: {
                                        value: 20,
                                        message: "Postal code is too long",
                                    },
                                })}
                            />
                            {addressForm.formState.errors.postalCode && (
                                <small className={styles.fieldError}>
                                    {addressForm.formState.errors.postalCode.message}
                                </small>
                            )}
                        </span>
                    </div>
                    <div className={styles.panelActions}>
                        <Button
                            type="submit"
                            text={
                                updateProfileMutation.isPending
                                    ? "Saving..."
                                    : "Save address"
                            }
                            className={styles.savechangesbtn}
                            disabled={updateProfileMutation.isPending}
                        />
                        <Button
                            type="button"
                            text="Cancel"
                            className={styles.cancelbtn}
                            onClick={() => {
                                setIsEditing(false);
                                addressForm.reset(addressFromProfile(profile));
                            }}
                        />
                    </div>
                </form>
            ) : null}

            {confirmClear ? (
                <div className={styles.inlineNotice} role="alertdialog" aria-label="Confirm address removal">
                    <FaExclamationTriangle size={18} className={styles.warningIcon} />
                    <div>
                        <strong>Remove this saved address?</strong>
                        <p>You can add a new address again at any time.</p>
                    </div>
                    <div className={styles.panelActions}>
                        <Button
                            type="button"
                            text="Cancel"
                            className={styles.cancelbtn}
                            onClick={() => setConfirmClear(false)}
                        />
                        <Button
                            type="button"
                            text={
                                updateProfileMutation.isPending
                                    ? "Removing..."
                                    : "Remove"
                            }
                            className={styles.deleteacctbtn}
                            disabled={updateProfileMutation.isPending}
                            onClick={handleClearAddress}
                        />
                    </div>
                </div>
            ) : null}
        </section>
    );
}

function CompanyBankAccounts() {
    const { data, isLoading, isError, refetch } = useBankAccounts({
        params: { page: 1, limit: 20, isActive: true },
    });

    const accounts = data?.data ?? [];

    if (isLoading) {
        return <p className={styles.loadingText}>Loading payment channels...</p>;
    }

    if (isError) {
        return (
            <div className={styles.inlineNotice} role="alert">
                <FaExclamationTriangle size={18} className={styles.warningIcon} />
                <div>
                    <strong>Unable to load payment channels</strong>
                    <p>Please try again.</p>
                </div>
                <Button
                    type="button"
                    text="Retry"
                    className={styles.secondaryButton}
                    onClick={() => void refetch()}
                />
            </div>
        );
    }

    if (accounts.length === 0) {
        return (
            <div className={styles.emptyState}>
                <strong>No payment channels configured</strong>
                <p>Payment options will appear here once they are available.</p>
            </div>
        );
    }

    return (
        <div className={styles.bankList}>
            {accounts.map((account) => (
                <div className={styles.bankItem} key={account.id}>
                    <span className={styles.bankItemHeader}>
                        <strong>{account.bankName}</strong>
                        {account.isDefault && (
                            <span className={styles.defaultBadge}>Default</span>
                        )}
                    </span>
                    <span className={styles.bankMeta}>
                        {account.accountName} &middot; {account.accountNumber}
                    </span>
                </div>
            ))}
        </div>
    );
}

function AdminPaymentSettings() {
    const { hasPermission } = useAuth();

    if (!hasPermission(PERMISSIONS.COMPANYBANKACCOUNT.VIEW)) {
        return (
            <div className={styles.inlineNotice}>
                <FaShieldAlt size={18} />
                <div>
                    <strong>Payment channel access is restricted</strong>
                    <p>
                        Ask an administrator to grant bank account view permission if
                        you need to review these details.
                    </p>
                </div>
            </div>
        );
    }

    return <CompanyBankAccounts />;
}

export function PaymentSettings({ role }: { role: SettingsRole }) {
    return (
        <section className={styles.settingsPanel} id="paymentmethods">
            <header className={styles.sectionHeader}>
                <h3>Payment Method</h3>
                <p>
                    {role === "CLIENT"
                        ? "Review the payment options available for your bookings."
                        : "Review the business payment channels configured for Laundroclean."}
                </p>
            </header>

            {role === "CLIENT" ? (
                <div className={styles.inlineNotice}>
                    <FaShieldAlt size={18} className={styles.successIcon} />
                    <div>
                        <strong>Card details are not stored here</strong>
                        <p>
                            Payments are selected and processed securely during
                            checkout. Laundroclean does not keep card numbers or CVVs
                            in your account.
                        </p>
                    </div>
                </div>
            ) : (
                <div className={styles.inlineNotice}>
                    <FaShieldAlt size={18} className={styles.successIcon} />
                    <div>
                        <strong>Manage payment channels in Systems</strong>
                        <p>
                            Bank accounts and POS devices are business settings and are
                            maintained in the control panel Systems page.
                        </p>
                    </div>
                    <Button
                        type="button"
                        text="Open Systems"
                        className={styles.secondaryButton}
                        href="/admin/controlpanel/systems"
                    />
                </div>
            )}

            <h4 className={styles.subsectionTitle}>Bank transfer channels</h4>
            {role === "CLIENT" ? <CompanyBankAccounts /> : <AdminPaymentSettings />}
        </section>
    );
}
