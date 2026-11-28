import authService from '../auth/auth.service.js';
import authUtils from '../auth/auth.utils.js';
import type { CompanyUserCreateSchema } from '../../validation/auth/auth.validation.js';
import asyncHandler from '../../utils/asyncHandler.js';


const companyRegister = asyncHandler(async (req, res) => {
    const newUser: CompanyUserCreateSchema = req.body;

    const password: string = newUser.password ?? authUtils.generateDefaultPassword();
    const generatedPassword = newUser.password ? undefined : password;

    const { user: savedUser, accessToken } = await authService.registerUser(
        { ...newUser, password },
        { mustChangePassword: true, isVerified: true }
    );

    res.status(201).json({
        success: true,
        data: {
            user: savedUser,
            accessToken,
            ...(generatedPassword ? { defaultPassword: generatedPassword } : {}),
        },
        message: 'Account created successfully'
    });
});

export default {
    companyRegister
};