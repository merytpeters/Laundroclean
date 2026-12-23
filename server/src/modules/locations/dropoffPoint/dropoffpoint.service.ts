import prisma from '../../../config/prisma.js';
import { Prisma } from '@prisma/client';
import type { DropOffPoint } from '@prisma/client';
import type { DropOffPointSchema, UpdateDropoffPointSchema } from '../../../validation/location/location.validation.js';
import DropOffPointUtils from '../dropoffPoint/dropoffpoint.utils.js';
import { NotFoundError, ProcessingError, ValidationError, ConflictError } from '../../../middlewares/errorHandler.js';
import { getPagination } from '../../common/pagination/paginate.js';

type DropOffPointInput = DropOffPointSchema;
type UpdateDropoffPointInput = UpdateDropoffPointSchema;
type DropOffPointWhereUniqueInput = Prisma.DropOffPointWhereUniqueInput
type DropOffPointUpdateInput = Prisma.DropOffPointUpdateInput;
type DropOffPointOrderByWithAggregationInput = Prisma.DropOffPointOrderByWithAggregationInput

const createDropoffPoint = async (input: DropOffPointInput): Promise<DropOffPoint> => {
    try {
        const existingDropoffPoint = await prisma.dropOffPoint.findUnique({
            where: { name: input.name }
        });
        if (existingDropoffPoint) {
            throw new ConflictError(`${input.name} already exist as a drop off point`);
        }
        const result = await DropOffPointUtils.getLatLonFromAddress(input.address);
        return await prisma.dropOffPoint.create({
            data: {
                name: input.name,
                address: input.address,
                lat: result?.lat ?? null,
                lng: result?.lon ?? null,
            }
        });
    } catch (error) {
        if (error instanceof ConflictError || error instanceof ValidationError) {
            throw error;
        }
        throw new ProcessingError('Cannot create dropoff point at this time');
    }
};

const updateDropoffPoint = async (input: UpdateDropoffPointInput, where: DropOffPointWhereUniqueInput): Promise<DropOffPoint> => {
    try {
        const dropoffPoint = await prisma.dropOffPoint.findUnique({ where });
        if (!dropoffPoint) throw new NotFoundError('Dropoff point not found');

        if (input.name && input.name !== dropoffPoint.name) {
            const conflict = await prisma.dropOffPoint.findUnique({ where: { name: input.name } });
            if (conflict) throw new ConflictError(`${input.name} already exist as a drop off point`);
        }

        const updateData: DropOffPointUpdateInput = {};
        if (input.name !== undefined) updateData.name = input.name;
        if (input.address !== undefined) {
            updateData.address = input.address;
            const result = await DropOffPointUtils.getLatLonFromAddress(input.address);
            if (result) {
                updateData.lat = result.lat;
                updateData.lng = result.lon;
            }
        }

        return await prisma.dropOffPoint.update({ where, data: updateData });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ValidationError || error instanceof ConflictError) {
            throw error;
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new ConflictError('Dropoff point name already exists');
        }
        throw new ProcessingError('Cannot update dropoff point at this time');
    }
};

const getDropoffPoint = async (
    where: DropOffPointWhereUniqueInput | string,
    params: { search?: string; isActive?: boolean } = {},
    isAdmin: boolean = false
): Promise<DropOffPoint> => {
    const isActiveFilter = isAdmin ? params.isActive : true;
    const baseWhere: Prisma.DropOffPointWhereInput = typeof where === 'string' ? { id: where } : { ...(where as Prisma.DropOffPointWhereInput) };
    const dropoffpoint = await prisma.dropOffPoint.findFirst({
        where: {
            ...baseWhere,
            ...(typeof isActiveFilter === 'boolean' ? { isActive: isActiveFilter } : {}),
        },
    });
    if (!dropoffpoint) throw new NotFoundError('Dropoff point not found.');
    return dropoffpoint;
};

const listDropoffPoints = async (
    where: DropOffPointOrderByWithAggregationInput = {},
    params: { page?: number; limit?: number; isActive?: boolean; search?: string; } = {},
    isAdmin: boolean = false,
) => {
    const paginationInput: Record<string, unknown> = {};
    if (params.page !== undefined) paginationInput.page = params.page;
    if (params.limit !== undefined) paginationInput.limit = params.limit;
    if (params.search !== undefined) paginationInput.search = params.search;
    const { page, limit, skip } = getPagination(paginationInput);

    if (!isAdmin) params.isActive = true;
    const whereInput: Prisma.DropOffPointWhereInput = {};
    if (params.isActive !== undefined) whereInput.isActive = params.isActive;

    if (params.search) {
        const q = params.search.trim();
        if (q) {
            whereInput.OR = [
                { id: { contains: q, mode: 'insensitive' } },
                { name: { contains: q, mode: 'insensitive' } },
                { address: { contains: q, mode: 'insensitive' } },
            ];
        }
    }

    const [total, dropoffPoints] = await Promise.all([
        prisma.dropOffPoint.count({ where: whereInput }),
        prisma.dropOffPoint.findMany({
            where: whereInput,
            skip,
            take: limit,
            orderBy: Object.keys(where).length ? where : { name: 'asc' }
        })
    ]);

    return { data: dropoffPoints, meta: { page, limit, total, totalPages: Math.ceil(total / limit)} };
};

const makeInactive = async (where: DropOffPointWhereUniqueInput): Promise<DropOffPoint> => {
    try {
        const dropoffPoint = await prisma.dropOffPoint.findUnique({ where });
        if (!dropoffPoint) throw new NotFoundError('Dropoff point not found');
        return await prisma.dropOffPoint.update({ where, data: { isActive: false } });
    } catch (error) {
        if (error instanceof NotFoundError) throw error;
        throw new ProcessingError('Cannot make dropoff point inactive at this time');
    }
};

const makeActive = async (where: DropOffPointWhereUniqueInput): Promise<DropOffPoint> => {
    try {
        const dropoffPoint = await prisma.dropOffPoint.findUnique({ where });
        if (!dropoffPoint) throw new NotFoundError('Dropoff point not found');
        return await prisma.dropOffPoint.update({ where, data: { isActive: true } });
    } catch (error) {
        if (error instanceof NotFoundError) throw error;
        throw new ProcessingError('Cannot make dropoff point active at this time');
    }
};

export default {
    createDropoffPoint,
    updateDropoffPoint,
    getDropoffPoint,
    listDropoffPoints,
    makeActive,
    makeInactive
};
