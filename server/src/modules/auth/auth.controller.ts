import authService from './auth.service.js';
import tokenService from '../token/token.service.js';
import type { SignupSchema, LoginSchema, ResetPasswordSchema, VerifyEmailSchema, ResendVerificationSchema } from '../../validation/auth/auth.validation.js';
import EmailService from '../emailService/email.service.js';
import asyncHandler from '../../utils/asyncHandler.js';
import authUtils from './auth.utils.js';
import { TokenType } from '@prisma/client';
import config from '../../config/config.js';
import ms from 'ms';
import { UnauthenticatedError } from '../../middlewares/errorHandler.js';
import googleAuthService from './googleAuth/googleAuth.service.js';


const refreshTokenCookieOptions = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.NODE_ENV === 'production',
    path: '/',
    maxAge: Number(ms(config.REFRESH_TOKEN_EXPIRES || '7d')),
};

const refreshTokenCookieClearingOptions = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.NODE_ENV === 'production',
    path: '/',
};

const accessTokenCookieClearingOptions = {
    httpOnly: false,
    sameSite: 'lax' as const,
    secure: config.NODE_ENV === 'production',
    path: '/',
};

const accessTokenCookieOptions = {
    httpOnly: false,
    sameSite: 'lax' as const,
    secure: config.NODE_ENV === 'production',
    path: '/',
    maxAge: Number(ms(config.ACCESS_TOKEN_EXPIRES || '30m')),
};

const emailService = new EmailService();

const getCookieValue = (cookieHeader: string | undefined, key: string): string | null => {
    if (!cookieHeader) return null;

    const entries = cookieHeader.split(';').map((item) => item.trim());
    const match = entries.find((item) => item.startsWith(`${key}=`));
    if (!match) return null;

    return decodeURIComponent(match.slice(key.length + 1));
};

const clientRegister = asyncHandler(async (req, res) => {
    let newUser: SignupSchema = req.body;

    if (newUser.type === 'COMPANYUSER') {
        return res.status(403).json({
            success: false,
            message: 'Company users cannot register here',
        });
    }

    const { user: savedUser, accessToken, refreshToken } = await authService.registerUser(newUser);

    res.cookie('refreshToken', refreshToken, refreshTokenCookieOptions);

    let warning: string | undefined;
    try {
        const issued = await tokenService.createVerificationToken(savedUser.id);
        const verificationUrl = `${config.CLIENT_URL}/verify-email?token=${issued.value}`;
        const firstName = savedUser.firstName || savedUser.email.split('@')[0] || 'there';
        await emailService.sendVerificationEmail(savedUser.email, firstName, verificationUrl);
    } catch (error) {
        console.error('Failed to send verification email:', error);
        warning = 'Account created, but the verification email could not be sent. You can resend it from the login page.';
    }

    res.status(201).json({
        success: true,
        data: {
            user: savedUser,
            accessToken,
        },
        message: 'Account created successfully. Please check your email to verify your account.',
        ...(warning ? { warning } : {}),
    });
});

const login = asyncHandler(async (req, res) => {
    let user: LoginSchema = req.body;

    const { authenticatedUser, accessToken, refreshToken } = await authService.loginUser({
        email: user.email,
        password: user.password,
    });

    res.cookie('refreshToken', refreshToken, refreshTokenCookieOptions);
    res.cookie('accessToken', accessToken, accessTokenCookieOptions);

    res.status(200).json({
        success: true,
        data: {
            user: authenticatedUser,
            accessToken,
        },
    });
});

const googleLogin = asyncHandler(async (_req, res) => {
    try {
        const authorizationUrl = googleAuthService.getAuthorizationUrl();
        return res.redirect(authorizationUrl);
    } catch (_error) {
        return res.redirect(`${config.CLIENT_URL}/login?auth=google_unavailable`);
    }
});

const googleCallback = asyncHandler(async (req, res) => {
    const query = req.query as { code?: string; error?: string };
    const code = typeof query.code === 'string' ? query.code : null;
    const error = typeof query.error === 'string' ? query.error : null;

    if (error) {
        return res.redirect(`${config.CLIENT_URL}/login?auth=google_error`);
    }

    if (!code) {
        return res.redirect(`${config.CLIENT_URL}/login?auth=google_error`);
    }

    try {
        const session = await googleAuthService.handleGoogleCallback(code);

        res.cookie('refreshToken', session.refreshToken, refreshTokenCookieOptions);
        res.cookie('accessToken', session.accessToken, accessTokenCookieOptions);

        return res.redirect(session.redirectUrl);
    } catch (_error) {
        return res.redirect(`${config.CLIENT_URL}/login?auth=google_error`);
    }
});

const resetPassword = asyncHandler(async (req, res) => {
    const { token, password }: ResetPasswordSchema = req.body;

    const tokenRecord = await tokenService.findToken(token);
    if (!tokenRecord || !tokenRecord.valid || tokenRecord.expiresAt < new Date() || tokenRecord.type !== TokenType.RESET) {
        return res.status(403).json({
            success: false,
            message: 'Invalid or expired token'
        });
    }

    await authService.updateUser(
        { id: tokenRecord.userId },
        {
            password: await authUtils.hashPassword(password),
            mustChangePassword: false,
            updatedAt: new Date(),
        }
    );

    await tokenService.invalidateUserTokens(tokenRecord.userId, TokenType.RESET);
    await tokenService.invalidateUserTokens(tokenRecord.userId, TokenType.REFRESH);

    return res.status(200).json({
        success: true,
        message: 'Password successfully updated'
    });
});

const verifyEmail = asyncHandler(async (req, res) => {
    const { token }: VerifyEmailSchema = req.body;

    const tokenRecord = await tokenService.findToken(token);
    if (!tokenRecord || !tokenRecord.valid || tokenRecord.expiresAt < new Date() || tokenRecord.type !== TokenType.VERIFICATION) {
        return res.status(403).json({
            success: false,
            message: 'Invalid or expired verification link'
        });
    }

    await authService.updateUser(
        { id: tokenRecord.userId },
        { isVerified: true, emailVerifiedAt: new Date() }
    );
    await tokenService.updateToken({ id: tokenRecord.id }, { valid: false });

    return res.status(200).json({
        success: true,
        message: 'Email verified successfully'
    });
});

const resendVerification = asyncHandler(async (req, res) => {
    const { email }: ResendVerificationSchema = req.body;
    const user = await authService.findUserByEmail(email);

    if (user && user.type === 'CLIENT' && !user.isVerified) {
        const issued = await tokenService.createVerificationToken(user.id);
        const verificationUrl = `${config.CLIENT_URL}/verify-email?token=${issued.value}`;
        const firstName = user.firstName || user.email.split('@')[0] || 'there';
        await emailService.sendVerificationEmail(user.email, firstName, verificationUrl);
    }

    return res.status(200).json({
        success: true,
        message: 'If an unverified account exists for this email, a verification link has been sent.'
    });
});

const logout = asyncHandler(async (req, res) => {
    const userId = req.user?.id;
    if (!userId) {
        return res.status(401).json({ 
            success: false,
            message: 'Unauthorized',
        });
    }

    const result = await authService.logoutUser(userId);
    res.clearCookie('refreshToken', refreshTokenCookieClearingOptions);
    res.clearCookie('accessToken', accessTokenCookieClearingOptions);

    res.status(200).json({
        success: true,
        data: null,
        message: result
    });
});

const refresh = asyncHandler(async (req, res) => {
    const refreshToken = getCookieValue(req.headers.cookie, 'refreshToken');

    if (!refreshToken) {
        throw new UnauthenticatedError('Refresh token is required');
    }

    const session = await authService.refreshSession(refreshToken);

    res.cookie('refreshToken', session.refreshToken, refreshTokenCookieOptions);

    return res.status(200).json({
        success: true,
        data: {
            accessToken: session.accessToken,
        },
        message: 'Token refreshed successfully',
    });
});

export default {
    clientRegister,
    login,
    googleLogin,
    googleCallback,
    resetPassword,
    verifyEmail,
    resendVerification,
    logout,
    refresh
};