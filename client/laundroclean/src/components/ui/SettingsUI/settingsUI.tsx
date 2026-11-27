"use client";

import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import Button from '../Button/Button';
import styles from './settingsUI.module.css';
import { FaUser, FaLock, FaCog, FaCreditCard, FaLandmark, FaUserCircle, FaCamera, FaSpinner } from 'react-icons/fa';
import { useChangePassword, useDeleteProfilePic, useSoftDeleteAccount, useUpdateProfile, useUpdateProfilePic } from 'src/hooks/profile/useProfile';
import { ProfileDto, UserDto } from 'src/types/users/user.dto';
import { toast } from 'sonner';
import { resizeProfileImage } from 'src/utils/resizePic';
import { useLogout } from 'src/hooks/auth/useAuth';
import { ChangePasswordPayload } from 'src/types/users/user';
import { AiOutlineEye, AiOutlineEyeInvisible } from 'react-icons/ai';


interface SettingsUIProps {
    user: UserDto;
    profile?: ProfileDto;
}

type PasswordFormValues = ChangePasswordPayload & { confirmPassword: string };
type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword';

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

export default function SettingsUI({ user, profile }: SettingsUIProps) {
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
    const [currentDisplay, setCurrentDisplay] = useState('');
    const changePasswordMutation = useChangePassword();
    const [visiblePasswords, setVisiblePasswords] = useState<Record<PasswordField, boolean>>({
        currentPassword: false,
        newPassword: false,
        confirmPassword: false,
    });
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

    const passwordFormData = useForm<PasswordFormValues>({
        defaultValues: {
            currentPassword: "",
            newPassword: "",
            confirmPassword: "",
        }
    })

    const handlePasswordChange = (values: PasswordFormValues) => {
        if (values.newPassword !== values.confirmPassword) {
            toast.error("Passwords do not match");
            return;
        }
        const { confirmPassword: _confirmPassword, ...payload } = values;
        changePasswordMutation.mutate(payload, {
            onSuccess: () => passwordFormData.reset(),
        });
    }

    const togglePassword = (field: PasswordField) => {
        setVisiblePasswords((current) => ({ ...current, [field]: !current[field] }));
    }

    const remoteAvatarUrl = profile?.avatarUrl
        ? profile.avatarPublicId
            ? `${profile.avatarUrl}${profile.avatarUrl.includes("?") ? "&" : "?"}v=${encodeURIComponent(profile.updatedAt)}`
            : profile.avatarUrl
        : null;

    const avatarToDisplay = localAvatarPreview || remoteAvatarUrl;


    return (
        <section className={styles.uiContainer}>
            <aside>
                <ul>
                    <li>
                        <FaCog size={16} />
                        <span>General Settings</span>
                    </li>
                    <li>
                        <FaUser size={16} />
                        <a href="#profilesettings" onClick={() => (setCurrentDisplay('profilesettings'))}>
                            <span>Profile Settings</span>
                        </a>

                    </li>
                    <li>
                        <FaLock size={16} />
                        <a href="#security&password" onClick={() => (setCurrentDisplay('security&password'))}>
                            <span>Security & Password</span>
                        </a>
                    </li>
                    <li>
                        <FaLandmark size={16} />

                        <a href="#addresses"><span>
                            Addresses</span></a>
                    </li>
                    <li>
                        <FaCreditCard size={16} />
                        <span>Payment Method</span>
                    </li>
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
                {currentDisplay === 'profilesettings' ? (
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
                ) : currentDisplay === 'security&password' ? (
                    <section className={styles.securitynpassword} id="security&password">
                        <form onSubmit={passwordFormData.handleSubmit(handlePasswordChange)} aria-busy={changePasswordMutation.isPending}>
                            <h3>Change Password</h3>
                            <p><b>Choose a New Password </b></p>
                            <span>Enter and confirm new password</span>

                            <div className={styles.securityformgroup}>
                                {(['currentPassword', 'newPassword', 'confirmPassword'] as const).map((field) => {
                                    const labels: Record<PasswordField, string> = {
                                        currentPassword: 'Current Password',
                                        newPassword: 'New Password',
                                        confirmPassword: 'Confirm new Password',
                                    };

                                    return (
                                        <span className={styles.formitem} key={field}>
                                            <label htmlFor={`profile-${field}`}>{labels[field]}</label>
                                            <span className={styles.passwordWrapper}>
                                                <input
                                                    id={`profile-${field}`}
                                                    type={visiblePasswords[field] ? "text" : "password"}
                                                    autoComplete={field === 'currentPassword' ? 'current-password' : 'new-password'}
                                                    {...passwordFormData.register(field)}
                                                />
                                                <button
                                                    type="button"
                                                    className={styles.showPasswordButton}
                                                    onClick={() => togglePassword(field)}
                                                    aria-label={visiblePasswords[field] ? `Hide ${labels[field]}` : `Show ${labels[field]}`}
                                                    aria-pressed={visiblePasswords[field]}
                                                >
                                                    {visiblePasswords[field] ? <AiOutlineEyeInvisible size={20} /> : <AiOutlineEye size={20} />}
                                                </button>
                                            </span>
                                        </span>
                                    );
                                })}
                                <span className={styles.passwordbtncontainer}>
                                    <Button type='submit' text={changePasswordMutation.isPending ? 'Updating...' : 'Continue'} className={styles.passwordchangebtn} disabled={changePasswordMutation.isPending} />
                                </span>

                            </div>

                        </form>
                    </section>
                ) : (
                    <span> General Settings</span>
                )}
            </section>
        </section>
    )
}
