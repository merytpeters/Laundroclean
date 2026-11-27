import prisma from '../../../config/prisma.js';
import type { Prisma, Profile } from '@prisma/client';
import { Prisma as PrismaNamespace, TokenType } from '@prisma/client';
import type { ChangePasswordSchema, ProfileSchema, ProfilePicSchema } from '../../../validation/profile/profile.validation.js';
import { NotFoundError, ForbiddenError, ProcessingError } from '../../../middlewares/errorHandler.js';
import { AuthUtils } from '../../auth/index.js';
import type { SessionPayload } from '../../../types/index.js';
import { MediaService } from '../index.js';
import { safeUserSelect } from '../../../constants/safeUser.js';
import tokenService from '../../token/token.service.js';
import type { SafeProfileWithUser, SafeUser } from '../../../constants/safeUser.js';

export type ProfileCreateInput = Prisma.ProfileCreateInput;
export type ProfileWhereUniqueInput = Prisma.ProfileWhereUniqueInput;
export type UserWhereUniqueInput = Prisma.UserWhereUniqueInput;

const PROFILE_FIELDS = [
    'phoneNumber',
    'addressLine1',
    'addressLine2',
    'city',
    'state',
    'postalCode',
    'paymentMethodToken',
] as const;

type ProfileField = (typeof PROFILE_FIELDS)[number];

const errorMessage = (error: unknown, fallback: string): string =>
    error instanceof Error ? error.message || fallback : fallback;

const profileDataFrom = (
    payload: Partial<ProfileSchema>
): Partial<Record<ProfileField, string | null>> => {
    const data: Partial<Record<ProfileField, string | null>> = {};

    for (const field of PROFILE_FIELDS) {
        if (payload[field] !== undefined) {
            data[field] = payload[field];
        }
    }

    return data;
};

const userProfile = async (where: ProfileWhereUniqueInput): Promise<Profile | null> => {
    return prisma.profile.findUnique({ where });
};

const getActiveProfile = async (where: ProfileWhereUniqueInput): Promise<SafeProfileWithUser | null> => {
    const profile = await prisma.profile.findUnique({
        where,
        include: {
            user: {
                select: safeUserSelect,
            },
        },
    });

    if (!profile || !profile.user || !profile.user.isActive) {
        return null;
    }

    return profile;
};

const updateProfile = async (
    sessionUser: SessionPayload,
    payload: Partial<ProfileSchema>
): Promise<SafeProfileWithUser> => {
    if (!sessionUser?.id) throw new NotFoundError('User not found');

    const user = await prisma.user.findUnique({ where: { id: sessionUser.id } });
    if (!user) throw new NotFoundError('User not found');
    if (!user.isActive) throw new ForbiddenError('Account inactive or deleted');

    const { firstName, lastName, ...profileFields } = payload ?? {};
    const userData: Prisma.UserUpdateInput = {};
    if (firstName !== undefined) userData.firstName = firstName;
    if (lastName !== undefined) userData.lastName = lastName;

    const profileData = profileDataFrom(profileFields);

    return prisma.$transaction(async (tx) => {
        if (Object.keys(userData).length > 0) {
            await tx.user.update({ where: { id: user.id }, data: userData });
        }

        return tx.profile.upsert({
            where: { userId: user.id },
            include: { user: { select: safeUserSelect } },
            update: profileData,
            create: {
                ...profileData,
                user: { connect: { id: user.id } },
            },
        });
    });
};

const changePassword = async (
    sessionUser: SessionPayload,
    payload: ChangePasswordSchema
): Promise<SafeUser> => {
    if (!sessionUser?.id) throw new NotFoundError('User not found');

    const dbUser = await prisma.user.findUnique({ where: { id: sessionUser.id } });
    if (!dbUser) throw new NotFoundError('User not Found');
    if (!dbUser.isActive) throw new ForbiddenError('Account inactive or deleted');

    const isValid = await AuthUtils.isPasswordValid(payload.currentPassword, dbUser.password);
    if (!isValid) throw new ForbiddenError('Old password is incorrect');

    const hashedPassword = await AuthUtils.hashPassword(payload.newPassword);

    try {
        const updatedUser = await prisma.user.update({
            where: { id: sessionUser.id },
            data: { password: hashedPassword, mustChangePassword: false },
        });
        await tokenService.invalidateUserTokens(sessionUser.id, TokenType.REFRESH);
        const { password: _password, ...safeUser } = updatedUser;
        return safeUser;
    } catch (error) {
        if (
            error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
            error.code === 'P2025'
        ) {
            throw new NotFoundError(`Failed to update user password: user id=${sessionUser.id} not found`);
        }
        console.error('changePassword error:', {
            userId: sessionUser.id,
            err: errorMessage(error, 'Unknown error'),
        });
        throw new ProcessingError(errorMessage(error, 'Failed to change password'));
    }
};

const softDeleteAccount = async (where: { id: string }): Promise<void> => {
    const now = new Date();

    try {
        const profile = await prisma.profile.findUnique({ where: { userId: where.id } });

        const updates: Prisma.PrismaPromise<unknown>[] = [
            prisma.user.update({
                where,
                data: { isActive: false, deletedAt: now },
            }),
        ];

        if (profile) {
            updates.push(
                prisma.profile.update({
                    where: { id: profile.id },
                    data: { deletedAt: now },
                }),
                prisma.booking.updateMany({
                    where: { profileId: profile.id },
                    data: { deletedAt: now, isActive: false },
                })
            );
        }

        updates.push(
            prisma.token.updateMany({
                where: { userId: where.id },
                data: { expiresAt: now },
            }),
            prisma.notification.deleteMany({
                where: { userId: where.id },
            })
        );

        await prisma.$transaction(updates);
    } catch (error) {
        if (
            error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
            error.code === 'P2025'
        ) {
            throw new NotFoundError('User not found');
        }
        throw new ProcessingError(errorMessage(error, 'Failed to delete user'));
    }
};

const updateProfilePic = async (
    sessionUser: SessionPayload,
    payload: ProfilePicSchema
): Promise<Profile> => {
    try {
        if (!sessionUser?.id) throw new NotFoundError('User not found');

        const dbUser = await prisma.user.findUnique({ where: { id: sessionUser.id } });
        if (!dbUser) throw new NotFoundError('User not Found');
        if (!dbUser.isActive) throw new ForbiddenError('Account inactive or deleted');

        const profile = await userProfile({ userId: dbUser.id });
        if (!profile) throw new NotFoundError('Profile not Found');

        return prisma.profile.update({
            where: { userId: sessionUser.id },
            data: {
                avatarUrl: payload.avatarUrl,
                avatarPublicId: payload.avatarPublicId,
            },
        });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
        if (
            error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
            error.code === 'P2025'
        ) {
            throw new NotFoundError(`Failed to update profile for user id=${sessionUser?.id}`);
        }
        console.error('updateProfilePic error:', {
            userId: sessionUser?.id,
            err: errorMessage(error, 'Unknown error'),
        });
        throw new ProcessingError(errorMessage(error, 'Failed to upload photo'));
    }
};

const deleteProfilePic = async (sessionUser: SessionPayload): Promise<Profile> => {
    try {
        if (!sessionUser?.id) throw new NotFoundError('User not found');

        const profile = await userProfile({ userId: sessionUser.id });
        if (!profile) throw new NotFoundError('Profile not found');

        if (profile.avatarPublicId) {
            await MediaService.deleteImage(profile.avatarPublicId);
        }

        return prisma.profile.update({
            where: { userId: sessionUser.id },
            data: {
                avatarUrl: null,
                avatarPublicId: null,
            },
        });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
        throw new ProcessingError(errorMessage(error, 'Failed to delete profile picture'));
    }
};

export default {
    userProfile,
    updateProfile,
    changePassword,
    softDeleteAccount,
    getActiveProfile,
    updateProfilePic,
    deleteProfilePic,
};
