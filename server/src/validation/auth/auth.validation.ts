import z from 'zod';
import { UserType } from '@prisma/client';


const companyRoleTitle = z.object({
  title: z.string(),
  level: z.number().optional(),
  permissions: z.array(z.string()).optional()
});

export type CompanyRoleTitle = z.infer<typeof companyRoleTitle>

export const passwordSchema = z.string()
  .min(7, { message: 'Password must be a minimum of 7 letters' })
  .refine((val) => /^[A-Z]/.test(val), { message: 'First letter must be uppercase' })
  .refine((val) => /[!@#$%^&*]/.test(val), { message: 'Must contain at least one special character' });

const splitName = (name?: string) => {
  if (!name) return {};
  const parts = name.trim().split(' ');
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' ') || null,
  };
};

const signupSchema = z.object({
  name: z.string().optional(),
  email: z.email('Email is invalid'),
  password: passwordSchema,
  type: z.enum(Object.values(UserType)),
  role: companyRoleTitle.nullable().optional(),
}).transform((data) => ({ ...data, ...splitName(data.name) }));

const signupSchemaWithRules = signupSchema.superRefine((data, ctx) => {
  if (data.type === 'CLIENT' && data.role) {
    ctx.addIssue({
      code: 'custom',
      message: 'CLIENT users cannot have a company role',
    });
  }
});

export type SignupSchema = z.infer<typeof signupSchemaWithRules>

// Admin-created accounts get a generated default password when none is supplied.
const companyUserCreateSchema = z.object({
  name: z.string().optional(),
  email: z.email('Email is invalid'),
  password: passwordSchema.optional(),
  type: z.literal(UserType.COMPANYUSER),
  role: companyRoleTitle.nullable().optional(),
}).transform((data) => ({ ...data, ...splitName(data.name) }));

export type CompanyUserCreateSchema = z.infer<typeof companyUserCreateSchema>

const loginSchema = z.object({
  email: z.email('Email is invalid'),
  // Login must accept existing passwords that predate the complexity policy.
  password: z.string().min(1),
});

export type LoginSchema = z.infer<typeof loginSchema>

const forgotPasswordSchema = z.object({
    email: z.email()
});

export type ForgotPasswordSchema = z.infer<typeof forgotPasswordSchema>

const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});

export type ResetPasswordSchema = z.infer<typeof resetPasswordSchema>

const verifyEmailSchema = z.object({
  token: z.string().min(1),
});

export type VerifyEmailSchema = z.infer<typeof verifyEmailSchema>

const resendVerificationSchema = z.object({
  email: z.email(),
});

export type ResendVerificationSchema = z.infer<typeof resendVerificationSchema>


export default {
  signupSchema: signupSchemaWithRules,
  companyUserCreateSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  companyRoleTitle
};
