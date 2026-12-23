import prisma from '../../../config/prisma.js';
import { Prisma } from '@prisma/client';
import type { ServiceArea } from '@prisma/client';
import type { ServiceAreaSchema, UpdateServiceAreaSchema } from '../../../validation/location/location.validation.js';
import type { DeliveryType } from '@prisma/client';
import { ProcessingError, ValidationError, ConflictError, NotFoundError } from '../../../middlewares/errorHandler.js';
import { getPagination } from '../../common/pagination/paginate.js';
import DropOffPointUtils from '../dropoffPoint/dropoffpoint.utils.js';

type ServiceAreaInput = ServiceAreaSchema;
type ServiceAreaUpdatePayload = UpdateServiceAreaSchema;
type ServiceAreaWhereUniqueInput = Prisma.ServiceAreaWhereUniqueInput;
type ServiceAreaUpdateInput = Prisma.ServiceAreaUpdateInput;
type ServiceAreaOrderByWithAggregationInput = Prisma.ServiceAreaOrderByWithAggregationInput;

const hasAllBounds = (input: { latMin?: number; latMax?: number; lngMin?: number; lngMax?: number }) =>
    typeof input.latMax === 'number' &&
    typeof input.latMin === 'number' &&
    typeof input.lngMax === 'number' &&
    typeof input.lngMin === 'number';

const createServiceArea = async (input: ServiceAreaInput): Promise<ServiceArea> => {
    try {
        const existingServiceArea = await prisma.serviceArea.findUnique({
            where: { name: input.name }
        });
        if (existingServiceArea) {
            throw new ConflictError(`${input.name} already exists as a service area`);
        }

        let bounds: { latMin: number | null; latMax: number | null; lngMin: number | null; lngMax: number | null } | null = null;
        if (typeof input.latMin === 'number' && typeof input.latMax === 'number' && typeof input.lngMin === 'number' && typeof input.lngMax === 'number') {
            bounds = {
                latMin: input.latMin as number,
                latMax: input.latMax as number,
                lngMin: input.lngMin as number,
                lngMax: input.lngMax as number,
            };
        } else {
            const result = await DropOffPointUtils.getAreaBound(input.name);
            bounds = result ? {
                latMin: result.minLat,
                latMax: result.maxLat,
                lngMin: result.minLon,
                lngMax: result.maxLon,
            } : null;
        }

        return await prisma.serviceArea.create({
            data: {
                name: input.name,
                latMin: bounds?.latMin ?? null,
                latMax: bounds?.latMax ?? null,
                lngMin: bounds?.lngMin ?? null,
                lngMax: bounds?.lngMax ?? null,
                pickupDeliveryFee: input.pickupDeliveryFee ?? 0,
                pickupTripType: input.pickupTripType ?? 'SINGLE_TRIP',
            }
        });
    } catch (error) {
        if (error instanceof ConflictError || error instanceof ValidationError) {
            throw error;
        }
        throw new ProcessingError('Cannot create service area at this time');
    }
};

const updateServiceArea = async (input: ServiceAreaUpdatePayload, where: ServiceAreaWhereUniqueInput): Promise<ServiceArea> => {
    try {
        const servicearea = await prisma.serviceArea.findUnique({ where });
        if (!servicearea) {
            throw new NotFoundError('Service area not found');
        }

        if (input.name && input.name !== servicearea.name) {
            const conflict = await prisma.serviceArea.findUnique({ where: { name: input.name } });
            if (conflict) throw new ConflictError(`${input.name} already exists as a service area`);
        }

        const updateData: ServiceAreaUpdateInput = {};
        if (input.name !== undefined) updateData.name = input.name;
        if (input.pickupDeliveryFee !== undefined) updateData.pickupDeliveryFee = input.pickupDeliveryFee;
        if (input.pickupTripType !== undefined) updateData.pickupTripType = input.pickupTripType;

        if (typeof input.latMin === 'number' && typeof input.latMax === 'number' && typeof input.lngMin === 'number' && typeof input.lngMax === 'number') {
            updateData.latMin = input.latMin as number;
            updateData.latMax = input.latMax as number;
            updateData.lngMin = input.lngMin as number;
            updateData.lngMax = input.lngMax as number;
        } else if (input.name !== undefined && input.name !== servicearea.name) {
            // Name changed and no explicit bounds supplied: attempt geocode, but don't erase existing bounds on failure.
            const result = await DropOffPointUtils.getAreaBound(input.name);
            if (result) {
                updateData.latMin = result.minLat;
                updateData.latMax = result.maxLat;
                updateData.lngMin = result.minLon;
                updateData.lngMax = result.maxLon;
            }
        } else if (
            input.latMin !== undefined || input.latMax !== undefined ||
            input.lngMin !== undefined || input.lngMax !== undefined
        ) {
            // Partial bound updates are rejected by validation; keep guard defensive.
            throw new ValidationError('latMin, latMax, lngMin and lngMax must all be provided together');
        }

        return await prisma.serviceArea.update({ where, data: updateData });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ValidationError || error instanceof ConflictError) {
            throw error;
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new ConflictError('Service area name already exists');
        }
        throw new ProcessingError('Cannot update service area at this time');
    }
};

const getServiceArea = async (
    where: ServiceAreaWhereUniqueInput | string,
    params: { search?: string; isActive?: boolean } = {},
    isAdmin: boolean = false
): Promise<ServiceArea> => {
    const isActiveFilter = isAdmin ? params.isActive : true;
    const baseWhere: Prisma.ServiceAreaWhereInput = typeof where === 'string' ? { id: where } : { ...(where as Prisma.ServiceAreaWhereInput) };
    const servicearea = await prisma.serviceArea.findFirst({
        where: {
            ...baseWhere,
            ...(typeof isActiveFilter === 'boolean' ? { isActive: isActiveFilter } : {}),
        },
    });
    if (!servicearea) throw new NotFoundError('Service area not found.');
    return servicearea;
};

const listServiceAreas = async (
    where: ServiceAreaOrderByWithAggregationInput = {},
    params:  { page?: number; limit?: number; isActive?: boolean; search?: string; } = {},
    isAdmin: boolean = false,
) => {
    const paginationInput: Record<string, unknown> = {};
    if (params.page !== undefined) paginationInput.page = params.page;
    if (params.limit !== undefined) paginationInput.limit = params.limit;
    if (params.search !== undefined) paginationInput.search = params.search;
    const { page, limit, skip } = getPagination(paginationInput);

    if (!isAdmin) params.isActive = true;

    const whereInput: Prisma.ServiceAreaWhereInput = {};
    if (params.isActive !== undefined) whereInput.isActive = params.isActive;

    if (params.search) {
        const q = params.search.trim();
        if (q) {
            whereInput.OR = [
                { id: { contains: q, mode: 'insensitive' } },
                { name: { contains: q, mode: 'insensitive' } },
            ];
        }
    }

    const [total, serviceAreas] = await Promise.all([
        prisma.serviceArea.count({ where: whereInput }),
        prisma.serviceArea.findMany({
            where: whereInput,
            skip,
            take: limit,
            orderBy: Object.keys(where).length ? where : { name: 'asc' }
        })
    ]);

    return { data: serviceAreas, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

const makeServiceAreaInactive = async (where: ServiceAreaWhereUniqueInput): Promise<ServiceArea> => {
    try {
        const servicearea = await prisma.serviceArea.findUnique({ where });
        if (!servicearea) throw new NotFoundError('Service area not found');
        return await prisma.serviceArea.update({ where, data: { isActive: false } });
    } catch (error) {
        if (error instanceof NotFoundError) throw error;
        throw new ProcessingError('Cannot make service area inactive at this time');
    }
};

const makeServiceAreaActive = async (where: ServiceAreaWhereUniqueInput): Promise<ServiceArea> => {
    try {
        const servicearea = await prisma.serviceArea.findUnique({ where });
        if (!servicearea) throw new NotFoundError('Service area not found');
        return await prisma.serviceArea.update({ where, data: { isActive: true } });
    } catch (error) {
        if (error instanceof NotFoundError) throw error;
        throw new ProcessingError('Cannot make service area active at this time');
    }
};

/**
 * Backend-authoritative service-area resolution used by the booking form.
 * The same active-area bounds are used by booking creation, so the UI quote
 * and the final price cannot disagree.
 */
const resolveServiceAreaForAddress = async (
    address: string,
    deliveryType: DeliveryType = 'PICK_UP'
) => {
    const coords = await DropOffPointUtils.getLatLonFromAddress(address);
    if (!coords) {
        return { isCovered: false, serviceArea: null, deliveryFee: 0, pickupTripType: null };
    }

    const serviceArea = await prisma.serviceArea.findFirst({
        where: {
            isActive: true,
            latMin: { lte: coords.lat },
            latMax: { gte: coords.lat },
            lngMin: { lte: coords.lon },
            lngMax: { gte: coords.lon },
        },
    });

    if (!serviceArea) {
        return { isCovered: false, serviceArea: null, deliveryFee: 0, pickupTripType: null };
    }

    // Drop-off bookings have no delivery fee - the client brings the item to us.
    const deliveryFee = deliveryType === 'PICK_UP'
        ? serviceArea.pickupDeliveryFee.toNumber()
        : 0;

    return {
        isCovered: true,
        serviceArea,
        deliveryFee,
        pickupTripType: serviceArea.pickupTripType,
    };
};

export default {
    createServiceArea,
    updateServiceArea,
    getServiceArea,
    listServiceAreas,
    makeServiceAreaInactive,
    makeServiceAreaActive,
    resolveServiceAreaForAddress,
};
