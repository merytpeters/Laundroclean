import z from 'zod';
import { DeliveryType, DeliveryTripType } from '@prisma/client';

const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const deliveryFee = z.coerce.number().min(0, 'Delivery fee cannot be negative').finite();

const dropOffPointSchema = z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    address: z.string().trim().min(8, 'Please input a valid address').max(255),
});

export type DropOffPointSchema = z.infer<typeof dropOffPointSchema>

const updateDropoffPointSchema = z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
    address: z.string().trim().min(8, 'Please input a valid address').max(255).optional(),
}).refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: 'At least one field must be provided',
});

export type UpdateDropoffPointSchema = z.infer<typeof updateDropoffPointSchema>

const serviceAreaSchema = z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    latMin: lat.optional(),
    latMax: lat.optional(),
    lngMin: lng.optional(),
    lngMax: lng.optional(),
    pickupDeliveryFee: deliveryFee.optional(),
    pickupTripType: z.enum(DeliveryTripType).optional(),
}).superRefine((value, ctx) => {
    const hasMinLat = value.latMin !== undefined;
    const hasMaxLat = value.latMax !== undefined;
    const hasMinLng = value.lngMin !== undefined;
    const hasMaxLng = value.lngMax !== undefined;
    const hasAnyBound = hasMinLat || hasMaxLat || hasMinLng || hasMaxLng;
    const hasAllBounds = hasMinLat && hasMaxLat && hasMinLng && hasMaxLng;
    if (hasAnyBound && !hasAllBounds) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'latMin, latMax, lngMin and lngMax must all be provided together' });
    }
    if (hasAllBounds) {
        if (value.latMin! > value.latMax!) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'latMin cannot be greater than latMax', path: ['latMin'] });
        }
        if (value.lngMin! > value.lngMax!) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'lngMin cannot be greater than lngMax', path: ['lngMin'] });
        }
    }
});

export type ServiceAreaSchema = z.infer<typeof serviceAreaSchema>

const updateServiceAreaSchema = z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
    latMin: lat.optional(),
    latMax: lat.optional(),
    lngMin: lng.optional(),
    lngMax: lng.optional(),
    pickupDeliveryFee: deliveryFee.optional(),
    pickupTripType: z.enum(DeliveryTripType).optional(),
}).superRefine((value, ctx) => {
    if (!Object.values(value).some((v) => v !== undefined)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'At least one field must be provided' });
    }
    const hasMinLat = value.latMin !== undefined;
    const hasMaxLat = value.latMax !== undefined;
    const hasMinLng = value.lngMin !== undefined;
    const hasMaxLng = value.lngMax !== undefined;
    const hasAnyBound = hasMinLat || hasMaxLat || hasMinLng || hasMaxLng;
    const hasAllBounds = hasMinLat && hasMaxLat && hasMinLng && hasMaxLng;
    if (hasAnyBound && !hasAllBounds) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'latMin, latMax, lngMin and lngMax must all be provided together' });
    }
    if (hasAllBounds) {
        if (value.latMin! > value.latMax!) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'latMin cannot be greater than latMax', path: ['latMin'] });
        }
        if (value.lngMin! > value.lngMax!) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'lngMin cannot be greater than lngMax', path: ['lngMin'] });
        }
    }
});

export type UpdateServiceAreaSchema = z.infer<typeof updateServiceAreaSchema>

const resolveServiceAreaSchema = z.object({
    address: z.string().trim().min(4, 'Please provide an address').max(255),
    deliveryType: z.enum(DeliveryType).default('PICK_UP'),
});

export type ResolveServiceAreaSchema = z.infer<typeof resolveServiceAreaSchema>

export default {
    dropOffPointSchema,
    updateDropoffPointSchema,
    serviceAreaSchema,
    updateServiceAreaSchema,
    resolveServiceAreaSchema,
};
