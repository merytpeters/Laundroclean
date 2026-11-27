import z from 'zod';
import { passwordSchema } from '../auth/auth.validation.js';

const baseProfileSchema = z.object({
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  phoneNumber: z.string().nullable(),
  addressLine1: z.string().nullable(),
  addressLine2: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  postalCode: z.string().nullable(),
  paymentMethodToken: z.string().nullable(),
});

const profileSchema = baseProfileSchema.partial();

export type ProfileSchema = z.infer<typeof profileSchema>

const tempProfileSchema = profileSchema.extend({
  isTemp: z.boolean().optional(),
});

export type TempProfileSchema = z.infer<typeof tempProfileSchema>

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
}).refine((data) => data.newPassword !== data.currentPassword, {
  message: 'New password must be different from the current password',
  path: ['newPassword'],
});

export type ChangePasswordSchema = z.infer<typeof changePasswordSchema>

const profilePicSchema = z.object({
  avatarUrl: z.string(),
  avatarPublicId: z.string()
});

export type ProfilePicSchema = z.infer<typeof profilePicSchema>

export default {
  tempProfileSchema,
  profileSchema,
  changePasswordSchema,
  profilePicSchema
};