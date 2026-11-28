"use client";

import { useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { useForm } from 'react-hook-form';
import Button from '../Button/Button';
import styles from './settingsUI.module.css';
import {
    FaUser,
    FaLock,
    FaCog,
    FaCreditCard,
    FaLandmark,
    FaUserCircle,
    FaCamera,
    FaSpinner,
} from 'react-icons/fa';
import {
    useDeleteProfilePic,
    useSoftDeleteAccount,
    useUpdateProfile,
    useUpdateProfilePic,
} from 'src/hooks/profile/useProfile';
import { ProfileDto, UserDto } from 'src/types/users/user.dto';
import { toast } from 'sonner';
import { resizeProfileImage } from 'src/utils/resizePic';
import { useLogout } from 'src/hooks/auth/useAuth';
import { useAuth } from 'src/context/AuthContext';
import { PERMISSIONS, type Permission } from 'src/types/roles/permissions';
import {
    AddressSettings,
    GeneralSettings,
    PaymentSettings,
    SecuritySettings,
} from './settingsSections';
import {
    getInitialSection,
    getSettingsRole,
    type SettingsRole,
    type SettingsSectionId,
} from 'src/types/settings/settings';

interface SettingsUIProps {
    user: UserDto;
    profile?: ProfileDto;
}

type SectionConfig = {
    id: SettingsSectionId;
    label: string;
    Icon: ComponentType<{ size?: number }>;
    roles: SettingsRole[];
    permission?: Permission;
};

// Only fields the profile API accepts are sent; email/role/id remain read-only here.
const PROFILE_FIELDS = [
    'firstName',
    'lastName',
    'phoneNumber',
    'addressLine1',
    'addressLine2',
    'city',
    'state',
    'postalCode',
] as const;

const SETTINGS_SECTIONS: SectionConfig[] = [
    {
        id: 'general',
        label: 'General Settings',
        Icon: FaCog,
        roles: ['ADMIN', 'STAFF', 'CLIENT'],
    },
    {
        id: 'profilesettings',
        label: 'Profile Settings',
        Icon: FaUser,
        roles: ['ADMIN', 'STAFF', 'CLIENT'],
    },
    {
        id: 'security',
        label: 'Security & Password',
        Icon: FaLock,
        roles: ['ADMIN', 'STAFF', 'CLIENT'],
    },
    {
        id: 'addresses',
        label: 'Addresses',
        Icon: FaLandmark,
        roles: ['CLIENT'],
    },
    {
        id: 'paymentmethods',
        label: 'Payment Method',
        Icon: FaCreditCard,
        roles: ['ADMIN', 'STAFF', 'CLIENT'],
        permission: PERMISSIONS.PAYMENT.VIEW,
    },
];

export default function SettingsUI({ user, profile }: SettingsUIProps) {
    const role = getSettingsRole(user);
    const { hasPermission } = useAuth();
    // Clients do not use role permissions. Company users get the section from
    // payment:view; bankaccount:view still gates the account list inside it.
    const canViewPaymentMethods =
        role === "CLIENT" || hasPermission(PERMISSIONS.PAYMENT.VIEW);
    const [isEditing, setIsEditing] = useState(false);
    const updateProfileMutation = useUpdateProfile();
    const uploadProfilepicMutation = useUpdateProfilePic();
    const [selectedFile, setSeletedFile] = useState<File | null>(null);
    const [localAvatarPreview, setLocalAvatarPreview] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const logoutMutation = useLogout();
    const deleteProfilePicMutation = useDeleteProfilePic();
    const softDeleteAccountMutation = useSoftDeleteAccount();
    const [confirmDestructive, setConfirmDestructive] = useState(false);
    const [currentDisplay, setCurrentDisplay] = useState<SettingsSectionId>(() =>
        typeof window === 'undefined'
            ? 'general'
            : getInitialSection(window.location.hash, role, canViewPaymentMethods)
    );
    const isUploadingAvatar = uploadProfilepicMutation.isPending;
    const isDeletingAvatar = deleteProfilePicMutation.isPending;
    const isAvatarBusy = isUploadingAvatar || isDeletingAvatar;

    const formData = useForm<UserDto & ProfileDto>({
        defaultValues: {
            email: "",
            firstName: "",
            lastName: "",
            phoneNumber: "",
            addressLine1: "",
            addressLine2: "",
            city: "",
            state: "",
            postalCode: "",
        }
    })

    useEffect(() => {
        if (user && profile) {
            const userprofile = { ...user, ...profile }
            formData.reset(userprofile);
        }
    }, [user, profile, formData]);

    useEffect(() => {
        const handleHashChange = () => {
            setCurrentDisplay(
                getInitialSection(window.location.hash, role, canViewPaymentMethods)
            );
        };

        window.addEventListener('hashchange', handleHashChange);
        return () => window.removeEventListener('hashchange', handleHashChange);
    }, [role, canViewPaymentMethods]);

    useEffect(() => {
        // Re-apply the hash when permissions arrive or change. Without this,
        // a Staff deep link to #paymentmethods would fall back to General while
        // auth data is still loading.
        setCurrentDisplay((current) => {
            const sectionFromHash = getInitialSection(
                window.location.hash,
                role,
                canViewPaymentMethods
            );
            if (sectionFromHash !== 'general') return sectionFromHash;
            if (current === 'paymentmethods' && !canViewPaymentMethods) return 'general';
            return current;
        });
    }, [role, canViewPaymentMethods]);

    useEffect(() => {
        return () => {
            if (localAvatarPreview) {
                URL.revokeObjectURL(localAvatarPreview);
            }
        };
    }, [localAvatarPreview]);

    useEffect(() => {
        if (!profile?.updatedAt) return;

        setLocalAvatarPreview((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
        });
    }, [profile?.updatedAt]);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSeletedFile(file);
    }

    const handleSave = async () => {
        if (isAvatarBusy) return;
        if (!selectedFile) {
            toast.info("Choose an image first");
            return;
        }

        try {
            const resizedFile = await resizeProfileImage(selectedFile);
            const previewUrl = URL.createObjectURL(resizedFile);

            setLocalAvatarPreview((prev) => {
                if (prev) URL.revokeObjectURL(prev);
                return previewUrl;
            });

            uploadProfilepicMutation.mutate(resizedFile, {
                onSuccess: () => {
                    setSeletedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                },
                onError: () => {
                    setLocalAvatarPreview((prev) => {
                        if (prev) URL.revokeObjectURL(prev);
                        return null;
                    });
                },
            });
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Failed to process profile image");
        }
    }

    const onSubmit = (values: UserDto & ProfileDto) => {
        const payload = Object.fromEntries(
            PROFILE_FIELDS.map((field) => [field, values[field] || null])
        );

        updateProfileMutation.mutate(payload, {
            onSuccess: () => setIsEditing(false),
        });

        if (selectedFile) void handleSave();
    }

    const handleLogOut = () => {
        logoutMutation.mutate();
    }

    const handleDeleteProfilePic = () => {
        if (isAvatarBusy) return;
        setLocalAvatarPreview((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
        });
        setSeletedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        deleteProfilePicMutation.mutate()
    }

    const handleAccountSoftDelete = () => {
        softDeleteAccountMutation.mutate();
    }

    const remoteAvatarUrl = profile?.avatarUrl
        ? profile.avatarPublicId
            ? `${profile.avatarUrl}${profile.avatarUrl.includes("?") ? "&" : "?"}v=${encodeURIComponent(profile.updatedAt)}`
            : profile.avatarUrl
        : null;

    const avatarToDisplay = localAvatarPreview || remoteAvatarUrl;

    const visibleSections = SETTINGS_SECTIONS.filter((section) => {
        if (!section.roles.includes(role)) return false;
        if (!section.permission) return true;
        // Staff and Admin visibility follows the role's permission; clients do
        // not have company role permissions, so they keep their client view.
        return role === 'CLIENT' || hasPermission(section.permission);
    });

    const renderSection = () => {
        switch (currentDisplay) {
            case 'profilesettings':
                return (
                    <section className={styles.profilesettings} id="profilesettings">
                        <span className={styles.profilepic}>
                            <span className={styles.profileavatar}>
                                {avatarToDisplay ? (
                                    <img src={avatarToDisplay} alt="Profile" className={styles.profileImage} />
                                ) : (
                                    <FaUserCircle size={230} className={styles.avataricon} aria-label="No profile picture" />
                                )}

                                {isAvatarBusy && (
                                    <span className={styles.avatarLoadingOverlay} aria-hidden="true">
                                        <FaSpinner size={24} className={styles.spinner} />
                                    </span>
                                )}

                                <button
                                    type="button"
                                    className={styles.camerabadge}
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isAvatarBusy}
                                    aria-label="Choose a profile picture"
                                >
                                    <FaCamera size={26} className={styles.cameraicon} />
                                </button>
                            </span>

                            <span className={styles.profilepicbtns}>
                                <Button text={isUploadingAvatar ? "Uploading..." : "Upload New"} onClick={() => handleSave()} className={styles.uploadnewbtn} disabled={isAvatarBusy || !selectedFile} />
                                <Button text={isDeletingAvatar ? "Removing..." : "Delete Avatar"} onClick={() => handleDeleteProfilePic()} className={styles.deleteavatarbtn} disabled={isAvatarBusy || !remoteAvatarUrl} />
                            </span>
                            <input type="file" ref={fileInputRef} accept='image/jpeg,image/png,image/webp' hidden onChange={handleFileChange} aria-label="Profile picture file" />
                            {selectedFile && <span className={styles.filehint}>Selected: {selectedFile.name}</span>}

                        </span>

                        <form onSubmit={formData.handleSubmit(onSubmit)} aria-busy={updateProfileMutation.isPending}>
                            <div className={styles.formrowgroup}>
                                <span className={styles.formitem}>
                                    <label htmlFor="profile-firstName">First name</label>
                                    <input id="profile-firstName" type="text" readOnly={!isEditing} {...formData.register("firstName")} />
                                </span>
                                <span className={styles.formitem}>
                                    <label htmlFor="profile-lastName">Last name</label>
                                    <input id="profile-lastName" type="text" readOnly={!isEditing} {...formData.register("lastName")} />
                                </span>
                            </div>
                            <div className={styles.formrowgroup}>
                                <span className={styles.formitem}>
                                    <label htmlFor="profile-email">Email</label>
                                    <input id="profile-email" type="email" readOnly {...formData.register("email")} />
                                </span>
                                <span className={styles.formitem}>
                                    <label htmlFor="profile-phoneNumber">Mobile Number</label>
                                    <input id="profile-phoneNumber" type="tel" readOnly={!isEditing} {...formData.register("phoneNumber")} />
                                </span>
                            </div>
                            <div className={styles.adformrowgroup} id="addresses">
                                <span className={styles.addressformgroup}>
                                    <span className={styles.formitem}>
                                        <label htmlFor="profile-addressLine1">Address 1</label>
                                        <input id="profile-addressLine1" type="text" readOnly={!isEditing} {...formData.register("addressLine1")} />
                                    </span>
                                    <span className={styles.formitem}>
                                        <label htmlFor="profile-addressLine2">Address 2</label>
                                        <input id="profile-addressLine2" type="text" readOnly={!isEditing} {...formData.register("addressLine2")} />
                                    </span>
                                </span>
                                <span className={styles.addressdetails}>
                                    <span className={styles.citynstate}>
                                        <span className={styles.formitem}>
                                            <label htmlFor="profile-city">City</label>
                                            <input id="profile-city" type="text" readOnly={!isEditing} {...formData.register("city")} />
                                        </span>
                                        <span className={styles.formitem}>
                                            <label htmlFor="profile-state">State</label>
                                            <input id="profile-state" type="text" readOnly={!isEditing} {...formData.register("state")} />
                                        </span>

                                    </span>

                                    <span className={styles.formitem}>
                                        <label htmlFor="profile-postalCode">Postal Code</label>
                                        <input id="profile-postalCode" type="text" readOnly={!isEditing} {...formData.register("postalCode")} />
                                    </span>
                                </span>
                            </div>
                            {isEditing ? (
                                <span className={styles.formactions}>
                                    <span className={styles.actionbtn}>
                                        <Button type="submit" text={updateProfileMutation.isPending ? "Saving..." : "Save Changes"} className={styles.savechangesbtn} disabled={updateProfileMutation.isPending} />
                                    </span>

                                    <span className={styles.actionbtn}>
                                        <Button type="button" text="Cancel" className={styles.cancelbtn} onClick={() => { setIsEditing(false); formData.reset({ ...user, ...profile }); }} />
                                    </span>
                                </span>

                            ) : (
                                <span className={styles.actionbtn}>
                                    <Button text="Edit" className={styles.editbtn} onClick={() => setIsEditing(true)} />
                                </span>
                            )
                            }
                        </form>
                    </section>
                );
            case 'security':
                return <SecuritySettings user={user} />;
            case 'addresses':
                return profile ? (
                    <AddressSettings profile={profile} />
                ) : (
                    <p className={styles.loadingText}>Profile information is not available.</p>
                );
            case 'paymentmethods':
                return <PaymentSettings role={role} />;
            case 'general':
            default:
                return <GeneralSettings user={user} role={role} />;
        }
    };

    return (
        <section className={styles.uiContainer}>
            <aside>
                <ul>
                    {visibleSections.map(({ id, label, Icon }) => (
                        <li key={id}>
                            <button
                                type="button"
                                className={`${styles.navButton} ${
                                    currentDisplay === id ? styles.navButtonActive : ""
                                }`}
                                onClick={() => setCurrentDisplay(id)}
                                aria-current={currentDisplay === id ? "page" : undefined}
                            >
                                <Icon size={16} />
                                <span>{label}</span>
                            </button>
                        </li>
                    ))}
                    <span className={styles.destructiveactionbtns}>

                        <Button type="button" text="Log Out" className={styles.logoutbtn} onClick={() => (handleLogOut())} />

                        {!confirmDestructive ? (<Button text="Delete Account" className={styles.deleteacctbtn} onClick={() => setConfirmDestructive(true)} />

                        ) : (


                            <span>
                                <span className={styles.overlay}></span>
                                <span className={styles.destructiveaction} role="alertdialog" aria-label="Confirm account deletion">

                                    <b>This is a destructive action. Are you sure you want to delete account ? </b>
                                    <span className={styles.confirmationbtns}>
                                        <Button type='button' text='Cancel' className={styles.cancelbtn} onClick={() => setConfirmDestructive(false)} />
                                        <Button type="button" text={softDeleteAccountMutation.isPending ? "Deleting..." : "Confirm"} className={styles.deleteacctbtn} onClick={() => (handleAccountSoftDelete())} disabled={softDeleteAccountMutation.isPending} />

                                    </span>

                                </span>
                            </span>
                        )}

                    </span>

                </ul>
            </aside>
            <section className={styles.pagedisplay}>
                {renderSection()}
            </section>
        </section>
    )
}
