import z from 'zod';
import { passwordSchema } from '../auth/auth.validation.js';

const optionalText = (max: number) => z.string().trim().max(max).nullable();

const baseProfileSchema = z.object({
  firstName: optionalText(80),
  lastName: optionalText(80),
  phoneNumber: optionalText(30),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(80),
  state: optionalText(80),
  postalCode: optionalText(20),
  paymentMethodToken: optionalText(255),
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