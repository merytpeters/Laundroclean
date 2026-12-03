import z from 'zod';
import { Currency, ExpenseCategory } from '@prisma/client';
import { ANALYSIS_PERIOD_KEYS } from '../../modules/analysis/analysis.types.js';

const dateOnlySchema = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD date format')
    .refine((value) => {
        const parts = value.split('-');
        const year = Number(parts[0] ?? '');
        const month = Number(parts[1] ?? '');
        const day = Number(parts[2] ?? '');
        const date = new Date(Date.UTC(year, month - 1, day));
        return (
            date.getUTCFullYear() === year &&
            date.getUTCMonth() === month - 1 &&
            date.getUTCDate() === day
        );
    }, 'Invalid calendar date');

const analysisQuerySchema = z
    .object({
        period: z.enum(ANALYSIS_PERIOD_KEYS).optional().default('last30'),
        startDate: dateOnlySchema.optional(),
        endDate: dateOnlySchema.optional(),
    })
    .superRefine((data, ctx) => {
        if (data.period !== 'custom') {
            return;
        }

        if (!data.startDate) {
            ctx.addIssue({
                code: 'custom',
                message: 'startDate is required for a custom period',
                path: ['startDate'],
            });
        }

        if (!data.endDate) {
            ctx.addIssue({
                code: 'custom',
                message: 'endDate is required for a custom period',
                path: ['endDate'],
            });
        }

        if (
            data.startDate &&
            data.endDate &&
            data.startDate > data.endDate
        ) {
            ctx.addIssue({
                code: 'custom',
                message: 'startDate must be on or before endDate',
                path: ['startDate'],
            });
        }
    });

const expenseFieldsSchema = z.object({
    description: z.string().trim().min(1, 'Description is required').max(200),
    amount: z
        .number()
        .min(0.01, 'Amount must be at least 0.01')
        .max(1_000_000_000_000),
    currency: z.enum(Currency),
    category: z.enum(ExpenseCategory),
    expenseDate: z.coerce.date(),
});

const createExpenseSchema = expenseFieldsSchema.extend({
    currency: z.enum(Currency).default(Currency.NAIRA),
});

const updateExpenseSchema = expenseFieldsSchema
    .partial()
    .refine((data) => Object.keys(data).length > 0, {
        message: 'At least one field must be provided',
    });

const expenseIdSchema = z.object({
    id: z.uuid(),
});

export type AnalysisQuery = z.infer<typeof analysisQuerySchema>;
export type CreateExpenseSchema = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseSchema = z.infer<typeof updateExpenseSchema>;

export default {
    analysisQuerySchema,
    createExpenseSchema,
    updateExpenseSchema,
    expenseIdSchema,
};
