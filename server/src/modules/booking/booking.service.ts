import prisma from '../../config/prisma.js';;
import type { Booking, BookingSettings, User } from '@prisma/client';
import { PricingType, Prisma } from '@prisma/client';
import { BookingUtils } from './index.js';
import { AuthUtils } from '../auth/index.js';
import { NotFoundError, ConflictError, UnauthorizedError, ForbiddenError, ProcessingError } from '../../middlewares/errorHandler.js';
import type { CreateBookingSchema, UpdateBookingSchema, UpdateBookingStatusSchema } from '../../validation/booking/booking.validation.js';
import { ServicepriceService } from '../serviceprice/index.js';
import { PromoService, PromoUsageService } from '../promocode/index.js';
import { BookingTransitions } from './booking.transitions.js';
import { getPagination } from '../common/pagination/paginate.js';

type CreateBookingInput = CreateBookingSchema;
type UpdateBookingInput = UpdateBookingSchema;
type UpdateBookingStatusInput = UpdateBookingStatusSchema;
type BookingWhereUniqueInput = Prisma.BookingWhereUniqueInput;
type BookingWithOtherModels = Prisma.BookingGetPayload<{
    include: {
        service: true,
        profile: true,
        assignedTo: true,
        transactions: true,
    }
}>

type QuantityInput = {
    pricingType: PricingType;
    weight?: number | undefined;
    itemCount?: number | undefined;
};

const PricingService = {
    computeQuantity(input: QuantityInput): number {
        const { pricingType, weight, itemCount } = input;

        switch (pricingType) {
            case PricingType.PER_KG:
                if (!weight) {
                    throw new Error('Weight is required for PER_KG pricing');
                }
                return weight;

            case PricingType.PER_ITEM:
                if (!itemCount) {
                    throw new Error('Item count is required for PER_ITEM pricing');
                }
                return itemCount;

            case PricingType.FLAT_RATE:
                return 1;

            default:
                throw new Error('Unsupported pricing type');
        }
    },
};

const validateServiceArea = async (tx: Prisma.TransactionClient, lat: number, lng: number) => {
    const area = await tx.serviceArea.findFirst({
        where: {
            isActive: true,
            latMin: { lte: lat },
            latMax: { gte: lat },
            lngMin: { lte: lng },
            lngMax: { gte: lng },
        },
    });

    return area;
};


const createBooking = async (
    input: CreateBookingInput,
    email?: string
): Promise<{ booking: Booking, warning?: string }> => {
    let bookingWarning: string | undefined;

    const booking = await prisma.$transaction(async (tx) => {
        let user: User | null = null;

        // 1. Resolve user
        if (email) {
            user = await tx.user.findUnique({ where: { email } });

            if (!user) {
                const password = await AuthUtils.hashPassword(
                    BookingUtils.randomPassword()
                );

                user = await tx.user.create({
                    data: {
                        email,
                        password,
                        firstName: input.firstName ?? null,
                        lastName: input.lastName ?? null,
                        type: 'CLIENT',
                    }
                });
            }
        } else {
            const tempEmail = BookingUtils.randomEmail();
            const password = await AuthUtils.hashPassword(
                BookingUtils.randomPassword()
            );

            user = await tx.user.create({
                data: {
                    email: tempEmail,
                    password,
                    firstName: input.firstName ?? null,
                    lastName: input.lastName ?? null,
                    type: 'CLIENT',
                }
            });
        }

        if (!user) {
            throw new NotFoundError('Failed to create or fetch a user');
        }

        // 2. Get price
        const price = await ServicepriceService.getServicePrice({
            serviceId: input.serviceId,
        });

        if (!price) {
            throw new NotFoundError('Service price not found');
        }

        // 3. Compute quantity (use pricing type from the price snapshot)
        const quantity = PricingService.computeQuantity({
            pricingType: price.pricingType,
            weight: input.weight,
            itemCount: input.itemCount,
        });

        // 4. Pricing
        const unitPrice = price.amount;
        const totalAmount = unitPrice.mul(quantity);

        // 5. Address (also resolves the active service area for pricing)
        let addressId: string | null = null;
        let resolvedServiceArea: Awaited<ReturnType<typeof validateServiceArea>> = null;

        if (input.address) {
            try {
                const addressLine = input.address.addressLine1 || input.address.addressLine2;
                if (!addressLine) {
                    throw new Error('At least one address line is required');
                }
                const { lat, lng } = await BookingUtils.geocodeAddress(addressLine);
                resolvedServiceArea = await validateServiceArea(tx, lat, lng);
                if (input.deliveryType === 'PICK_UP' && !resolvedServiceArea) {
                    const nearest = await BookingUtils.nearestDropOffPoint(lat, lng, tx);
                    throw new NotFoundError(
                        `Pickup not available in your area. Nearest drop-off point: ${nearest?.name || 'Not found'}. Change deliveryType to Drop off`
                    );
                }
            } catch (error: any) {
                // Eligibility decisions are authoritative; only geocoding/lookup
                // failures fall back to a warning.
                if (error instanceof NotFoundError) {
                    throw error;
                }
                if (input.deliveryType === 'PICK_UP') {
                    bookingWarning = 'Location geocoding failed, check service areas to see if your location is serviced if not choose the nearest drop off to you:';
                } else if (input.deliveryType === 'DROP_OFF' && input.dropOffPointId === undefined) {
                    bookingWarning = 'Check drop off locations for the nearest place to drop off your clothes:';
                }
                console.warn(bookingWarning, error.message);
            }

            const address = await tx.profile.upsert({
                where: {
                    userId: user.id,
                },
                update: {
                    phoneNumber: input.address.phoneNumber ?? null,
                    addressLine1: input.address.addressLine1 ?? null,
                    addressLine2: input.address.addressLine2 ?? null,
                    city: input.address.city ?? null,
                    state: input.address.state ?? null,
                    postalCode: input.address.postalCode ?? null,
                    isTemp: input.address.isTemp ?? false,
                },
                create: {
                    userId: user.id,
                    phoneNumber: input.address.phoneNumber ?? null,
                    addressLine1: input.address.addressLine1 ?? null,
                    addressLine2: input.address.addressLine2 ?? null,
                    city: input.address.city ?? null,
                    state: input.address.state ?? null,
                    postalCode: input.address.postalCode ?? null,
                    isTemp: input.address.isTemp ?? false,
                },
            });

            addressId = address.id;
        }

        // Delivery fee is resolved from the active service area that contains the
        // booking address. It is snapshotted on the booking so later fee changes
        // on the service area never rewrite historical bookings.
        // Only pickup has a delivery fee. Drop-off clients bring items to us.
        const deliveryFee = resolvedServiceArea && input.deliveryType === 'PICK_UP'
            ? resolvedServiceArea.pickupDeliveryFee
            : new Prisma.Decimal(0);

        // 6. Get profileid
        const userId = user.id;
        const profile = await tx.profile.findUnique({ where: { userId } });

        if (!profile) {
            throw new NotFoundError('Can\'t find user\'s profile');
        }

        // 7. Apply promo (if any) and then retry booking creation
        for (let i = 0; i < 3; i++) {
            try {
                const customBookingId = await BookingUtils.generateCustomBookingId();
                const scheduledPickupDay = await BookingUtils.enforceMinPickup(input.scheduledDate ?? null, tx);

                // Enforce per-service daily booking limit (if set)
                const svc = await tx.service.findUnique({ where: { id: input.serviceId } });
                if (svc && svc.maxDailyBookings !== null && svc.maxDailyBookings !== undefined) {
                    const today = new Date(); // max booking count against the day it was created not scheduled pick up day
                    const dayStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 0, 0, 0));
                    const dayEnd = new Date(dayStart);
                    dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

                    const existingCount = await tx.booking.count({
                        where: {
                            serviceId: input.serviceId,
                            createdAt: { gte: dayStart, lt: dayEnd },
                            status: { not: 'CANCELLED' }
                        }
                    });

                    if (existingCount >= svc.maxDailyBookings) {
                        throw new ConflictError('Daily booking limit reached for this service');
                    }
                }

                // Promo application: check provided promo code, calculate discount on the
                // service subtotal. Delivery fee is added afterwards and is not discounted.
                let promoCodeId: string | null = null;
                let discountAmount: any = null;

                if ((input as any).promoCode) {
                    const promo = await PromoService.getPromoByCodeForService ((input as any).promoCode, input.serviceId,);
                    if (!promo) {
                        throw new UnauthorizedError('Invalid or expired promo code');
                    }

                    // enforce overall usage limit
                    if (promo.usageLimit !== null && promo.timesUsed >= promo.usageLimit) {
                        throw new ConflictError('Promo usage limit reached');
                    }

                    // enforce per-user limit via PromoUsage
                    const usage = await tx.promoUsage.findFirst({ where: { promoCodeId: promo.id, userId: user.id } });
                    if (promo.perUserLimit !== null && (usage?.timesUsed ?? 0) >= promo.perUserLimit) {
                        throw new ConflictError('User promo code usage limit reached');
                    }

                    // Do not enforce or increment usage here; usage is applied when booking is CONFIRMED.
                    const calc = PromoService.calculateDiscount(Number(totalAmount), promo as any);
                    discountAmount = calc.discount;
                    promoCodeId = promo.id;
                }

                const finalAmount = totalAmount.add(deliveryFee).sub(discountAmount ?? 0);

                return await tx.booking.create({
                    data: {
                        profileId: profile.id,
                        serviceId: input.serviceId,

                        deliveryType: input.deliveryType,
                        scheduledDate: scheduledPickupDay ?? null,
                        pickupTime: input.pickupTime ?? null,

                        weight: input.weight ?? null,
                        itemCount: input.itemCount ?? null,
                        additionalNote: input.additionalNotes ?? null,

                        addressId,

                        // pricing snapshot
                        unitPrice,
                        currency: price.currency,
                        pricingType: price.pricingType,
                        totalAmount,
                        deliveryFee,
                        serviceAreaId: resolvedServiceArea?.id ?? null,
                        pickupTripType: resolvedServiceArea && input.deliveryType === 'PICK_UP'
                            ? resolvedServiceArea.pickupTripType
                            : null,
                        promoCodeId: promoCodeId,
                        discountAmount: discountAmount,
                        finalAmount: finalAmount,

                        status: 'PENDING',
                        customBookingId,
                        assignedToId: input.assignedToId ?? null,
                        timeSlotId: input.timeSlotId ?? null,
                        dropOffPointId: input.dropOffPointId ?? null,
                    },
                    include: {
                        assignedTo: true,
                        profile: {
                            include: {
                                user: true
                            }
                        }
                    },
                });
            } catch (error: any) {
                if (error instanceof ConflictError || NotFoundError) {
                    throw error;
                }
                if (
                    error instanceof Prisma.PrismaClientKnownRequestError &&
                    error.code === 'P2034'
                ) {
                    if (i < 2) continue;
                    throw new ConflictError('Please try again.');
                }
                if (error instanceof Prisma.PrismaClientKnownRequestError &&
                    error.code !== 'P2002'
                ) {
                    throw error;
                }
            }
        }

        throw new ConflictError('Failed to generate unique booking ID');
    }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
    return bookingWarning
        ? { booking, warning: bookingWarning }
        : { booking };
};

// for client and companyuser same approach as create
const updateBooking = async (
    input: UpdateBookingInput,
    where: BookingWhereUniqueInput | string,
    currentUser?: { id?: string; type?: string },
    isAdmin: boolean = false
): Promise<{ booking: Booking, warning?: string }> => {
    let bookingWarning: string | undefined;
    const booking = await prisma.$transaction(async (tx) => {
        try {
            const whereObj = normalizeWhere(where);
            const booking = await tx.booking.findUnique({
                where: whereObj,
                include: {
                    profile: true,
                    assignedTo: true,
                }
            });

            if (!booking) {
                throw new NotFoundError('Booking not found');
            }

            if (currentUser?.type === 'CLIENT' && !isAdmin) {
                if (!booking.profile || booking.profile.userId !== currentUser.id) {
                    throw new ForbiddenError('Access denied: booking does not belong to the client');
                }
            }

            const price = await ServicepriceService.getServicePrice({
                serviceId: booking?.serviceId,
            });

            if (!price) {
                throw new NotFoundError('Service price not found');
            }

            // 3. Compute quantity (use pricing type from the price snapshot)
            const quantity = PricingService.computeQuantity({
                pricingType: price.pricingType,
                weight: input.weight,
                itemCount: input.itemCount,
            });

            // 4. Pricing
            const unitPrice = price.amount;
            const totalAmount = unitPrice.mul(quantity);
            const targetDeliveryType = input.deliveryType ?? booking.deliveryType;
            let appliedDiscount = Number(booking.discountAmount ?? 0);

            // Undefined means the address was not changed, so the snapshotted fee stays.
            let resolvedServiceArea: Awaited<ReturnType<typeof validateServiceArea>> | null | undefined = undefined;

            const updateData: Prisma.BookingUpdateInput = {};

            // Promo application on update: if promoCode provided, validate and apply
            if ((input as any).promoCode) {
                const promo = await PromoService.getPromoByCodeForService((input as any).promoCode, booking.serviceId);
                if (!promo) {
                    throw new UnauthorizedError('Invalid or expired promo code');
                }

                // enforce overall usage limit
                if (promo.usageLimit !== null && promo.timesUsed >= promo.usageLimit) {
                    throw new ConflictError('Promo usage limit reached');
                }

                // enforce per-user limit via PromoUsage
                const usage = await tx.promoUsage.findFirst({ where: { promoCodeId: promo.id, userId: booking.profile.userId } });
                if (promo.perUserLimit !== null && (usage?.timesUsed ?? 0) >= promo.perUserLimit) {
                    throw new ConflictError('User promo code usage limit reached');
                }

                const calc = PromoService.calculateDiscount(Number(totalAmount), promo as any);
                appliedDiscount = calc.discount;
                updateData.discountAmount = calc.discount as any;
                updateData.promoCode = { connect: { id: promo.id } } as any;
            }

            if (input.address) {
                try {

                    const addressLine = input.address.addressLine1 || input.address.addressLine2;
                    if (!addressLine) {
                        throw new Error('At least one address line is required');
                    }
                    const { lat, lng } = await BookingUtils.geocodeAddress(addressLine);
                    resolvedServiceArea = await validateServiceArea(tx, lat, lng);
                    if (targetDeliveryType === 'PICK_UP' && !resolvedServiceArea) {
                        const nearest = await BookingUtils.nearestDropOffPoint(lat, lng, tx);
                        throw new NotFoundError(
                            `Pickup not available in your area. Nearest drop-off point: ${nearest?.name || 'Not found'}. Change deliveryType to Drop off`
                        );
                    }

                } catch (error: any) {
                    // Eligibility decisions are authoritative; only geocoding/lookup
                    // failures fall back to a warning.
                    if (error instanceof NotFoundError) {
                        throw error;
                    }
                    if (targetDeliveryType === 'PICK_UP') {
                        bookingWarning = 'Location geocoding failed, check service areas to see if your location is serviced if not choose the nearest drop off to you:';
                    } else if (targetDeliveryType === 'DROP_OFF' && input.dropOffPointId === undefined) {
                        bookingWarning = 'Check drop off locations for the nearest place to drop off your clothes:';
                    }
                }

                updateData.address = {
                    update: {
                        ...Object.fromEntries(
                            Object.entries(input.address).filter(([_, v]) => v !== undefined)
                        ),
                        userId: booking.profile.userId,
                    },
                };
            }

            if (input.deliveryType !== undefined) updateData.deliveryType = input.deliveryType;
            if (input.scheduledDate !== undefined) {
                const scheduledPickupDay = await BookingUtils.enforceMinPickup(input.scheduledDate ?? null, tx);
                updateData.scheduledDate = scheduledPickupDay;
            }
            if (input.additionalNotes !== undefined) updateData.additionalNote = input.additionalNotes;
            if (input.pickupTime !== undefined) updateData.pickupTime = input.pickupTime;
            if (input.itemCount !== undefined) updateData.itemCount = input.itemCount;
            if (input.assignedToId !== undefined) {
                if (input.assignedToId === null) {
                    updateData.assignedTo = { disconnect: true };
                } else {
                    updateData.assignedTo = { connect: { id: input.assignedToId } };
                }
            }
            if (input.timeSlotId !== undefined) {
                if (input.timeSlotId === null) {
                    updateData.timeSlot = { disconnect: true };
                } else {
                    updateData.timeSlot = { connect: { id: input.timeSlotId } };
                }
            }
            if (input.dropOffPointId !== undefined) {
                if (input.dropOffPointId === null) {
                    updateData.dropOffPoint = { disconnect: true };
                } else {
                    updateData.dropOffPoint = { connect: { id: input.dropOffPointId } };
                }
            }

            const deliveryFee = resolvedServiceArea === undefined
                ? booking.deliveryFee
                : resolvedServiceArea && targetDeliveryType === 'PICK_UP'
                    ? resolvedServiceArea.pickupDeliveryFee
                    : new Prisma.Decimal(0);
            updateData.unitPrice = unitPrice;
            updateData.currency = price.currency;
            updateData.pricingType = price.pricingType;
            updateData.totalAmount = totalAmount;
            updateData.deliveryFee = deliveryFee;
            updateData.finalAmount = totalAmount.add(deliveryFee).sub(appliedDiscount);

            if (resolvedServiceArea !== undefined) {
                updateData.serviceArea = resolvedServiceArea
                    ? { connect: { id: resolvedServiceArea.id } }
                    : { disconnect: true };
                updateData.pickupTripType = resolvedServiceArea && targetDeliveryType === 'PICK_UP'
                    ? resolvedServiceArea.pickupTripType
                    : null;
            }

            // Enforce per-service daily booking limit when changing service or scheduled date
            const targetServiceId = (input as any).serviceId ?? booking.serviceId;
            const targetScheduled = (input as any).scheduledDate !== undefined
                ? await BookingUtils.enforceMinPickup(input.scheduledDate ?? null, tx)
                : booking.scheduledDate;

            if (targetServiceId && targetScheduled) {
                const svc = await tx.service.findUnique({ where: { id: targetServiceId } });
                if (svc && svc.maxDailyBookings !== null && svc.maxDailyBookings !== undefined) {
                    const today = new Date();
                    const dayStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 0, 0, 0));
                    const dayEnd = new Date(dayStart);
                    dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

                    const existingCount = await tx.booking.count({
                        where: {
                            serviceId: targetServiceId,
                            createdAt: { gte: dayStart, lt: dayEnd },
                            status: { not: 'CANCELLED' },
                            id: { not: booking.id }
                        }
                    });

                    if (existingCount >= svc.maxDailyBookings) {
                        throw new ConflictError('Daily booking limit reached for this service');
                    }
                }
            }

            const updatedbooking = await tx.booking.update({
                where: whereObj,
                data: updateData,
                include: {
                    assignedTo: true,
                    profile: {
                        include: {
                            user: true
                        }
                    }
                },
            });
            return updatedbooking;
        } catch (_error: any) {
            if (_error instanceof ConflictError || NotFoundError) {
                throw _error;
            }
            if (
                _error instanceof Prisma.PrismaClientKnownRequestError
            ) {
                if (_error.code === 'P2034') {
                    throw new ConflictError('Your request conflicted with another operation. Please try again.');
                }
                if (_error.code !== 'P2002') {
                    throw _error;
                }
            }
            throw new _error;
        }
    },
        {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        }
    );
    return bookingWarning
        ? { booking, warning: bookingWarning }
        : { booking };
};

const normalizeWhere = (where: any): BookingWhereUniqueInput => {
    if (!where) return {} as BookingWhereUniqueInput;
    if (typeof where === 'string') return { id: where } as BookingWhereUniqueInput;
    return where as BookingWhereUniqueInput;
};

const getBooking = async (
    where: BookingWhereUniqueInput | string,
    currentUser?: { id?: string; type?: string },
    isAdmin: boolean = false
): Promise<BookingWithOtherModels> => {
    const whereObj = normalizeWhere(where);

    const booking = await prisma.booking.findUnique({
        where: whereObj,
        include: {
            profile: {
                include: {
                    user: {
                        select: {
                            firstName: true,
                            lastName: true,
                            email: true,
                        },
                    },
                }
            },
            assignedTo: true,
            service: true,
            transactions: {
                include: {
                    payment: true
                }
            },
            dropOffPoint: true,
        },
    });

    if (!booking) throw new NotFoundError('Booking not found');

    // If booking is soft-deleted, only admin may access it
    if (booking.deletedAt && !isAdmin) {
        throw new NotFoundError('Booking not found');
    }

    // If requester is a client, ensure they own the booking
    if (currentUser?.type === 'CLIENT') {
        if (!booking.profile || booking.profile.userId !== currentUser.id) {
            throw new ForbiddenError('Access denied: booking does not belong to the client');
        }
    }

    return booking;
};

const listBookings = async (
    params: {
        page?: number;
        limit?: number;
        status?: string;
        search?: string;
        profileId?: string;
        includeProfile?: boolean;
    } = {},
    currentUser?: { id?: string; type?: string },
    isAdmin: boolean = false,
): Promise<{
    data: BookingWithOtherModels[]
    meta: { total: number; page: number; limit: number; totalPages: number }
}> => {
    const paginationInput: Record<string, any> = {};

    if (params.page !== undefined) paginationInput.page = params.page;
    if (params.limit !== undefined) paginationInput.limit = params.limit;
    if (params.search !== undefined) paginationInput.search = params.search;

    const { page, limit, skip } = getPagination(paginationInput);

    const where: any = {
        ...(params.status && { status: params.status }),

        ...(params.search && {
            OR: [{ customBookingId: { contains: params.search } }],
        }),

        ...(params.profileId && {
            profileId: params.profileId,
        }),

        // soft delete rule
        ...(isAdmin ? {} : { deletedAt: null }),
    };

    // If requester is a client, restrict to their bookings only
    if (currentUser?.type === 'CLIENT') {
        where.profile = { userId: currentUser.id };
    }

    const include: Prisma.BookingInclude = {
        assignedTo: {
            include: {
                role: {
                    select: {
                        title: true,
                    },
                },
            },
        },
        service: {
            select: {
                name: true,
            },
        },
        transactions: {
            include: {
                payment: true
            }
        },
        dropOffPoint: {
            select: {
                name: true,
            }
        }
    };

    if (params.includeProfile) {
        include.profile = {
            include: {
                user: {
                    select: {
                        firstName: true,
                        lastName: true,
                        email: true,
                    },
                },
            },
        };
    }

    const [total, data] = await Promise.all([
        prisma.booking.count({ where }),
        prisma.booking.findMany({
            where,
            skip,
            take: limit,
            orderBy: {
                createdAt: 'asc',
            },
            include,
        }),
    ]);

    const formattedData = data.map((b: any) => ({
        ...b,
        firstName: b.profile?.user?.firstName ?? null,
        lastName: b.profile?.user?.lastName ?? null,
    }));

    const totalPages = Math.ceil(total / limit) || 1;

    return {
        data: formattedData,
        meta: {
            total,
            page,
            limit,
            totalPages,
        },
    };
};

const updateBookingStatus = async (
    input: UpdateBookingStatusInput,
    where: BookingWhereUniqueInput | string,
    isAdmin: boolean = false,
    currentUser?: { id?: string; type?: string }
): Promise<Booking> => {
    const whereObj = normalizeWhere(where);

    const booking = await prisma.booking.findUnique({ where: whereObj, include: { profile: true } });
    if (!booking) throw new NotFoundError('Booking not found');

    // If requester is a client, ensure they own the booking
    if (currentUser?.type === 'CLIENT') {
        if (!booking.profile || booking.profile.userId !== currentUser.id) {
            throw new ForbiddenError('Access denied: booking does not belong to the client');
        }
    }

    // Only admins may manually set a booking to CONFIRMED. Normal confirmation flow is handled by payment processing.
    if (input.status === 'CONFIRMED' && !isAdmin) {
        throw new UnauthorizedError('Only admin users can manually set booking status to CONFIRMED');
    }

    // Clients may only set customer-specific pickup/dropoff statuses.
    const clientAllowedStatuses = [
        'CUSTOMER_DROPPED_OFF_AT_POINT',
        'CUSTOMER_PICKED_UP_FROM_POINT',
        'CANCELLED',
    ];

    if (currentUser?.type === 'CLIENT') {
        if (!clientAllowedStatuses.includes(input.status) && input.status !== 'CONFIRMED') {
            throw new UnauthorizedError(
                `Clients may only update status to: ${clientAllowedStatuses.join(', ')} or CONFIRMED via payment`
            );
        }
    }

    // Non-admin staff/company users cannot set customer-specific statuses.
    if (!isAdmin && currentUser?.type === 'COMPANYUSER') {
        if (clientAllowedStatuses.includes(input.status)) {
            throw new UnauthorizedError('Only admin users can set customer-specific pickup/dropoff statuses');
        }
    }

    // For non-admin users (clients or staff), customer-specific statuses are only valid for DROP_OFF deliveries
    if (clientAllowedStatuses.includes(input.status) && !isAdmin) {
        if (booking.deliveryType !== 'DROP_OFF') {
            throw new UnauthorizedError('Customer pickup/dropoff statuses are only available for DROP_OFF delivery type');
        }
    }

    // Enforce allowed transitions
    const allowedNext = BookingTransitions[booking.status as keyof typeof BookingTransitions] || [];
    if (booking.status !== input.status && !allowedNext.includes(input.status as any)) {
        throw new UnauthorizedError(`Invalid status transition from ${booking.status} to ${input.status}`);
    }

    // Only admins may manually set a booking to CONFIRMED. Normal confirmation flow is handled by payment processing.
    if (input.status === 'CONFIRMED' && !isAdmin) {
        throw new UnauthorizedError('Only admin users can manually set booking status to CONFIRMED');
    }

    // If confirming and there is a promo snapshot, enforce limits and increment usage transactionally
    if (input.status === 'CONFIRMED') {
        return await prisma.$transaction(async (tx) => {
            // re-fetch booking under tx to ensure fresh data
            const b = await tx.booking.findUnique({ where: whereObj, include: { profile: true } });
            if (!b) throw new NotFoundError('Booking not found');

            // if booking has a promo attached, validate and increment usage now
            if (b.promoCodeId) {
                const promo = await tx.promoCode.findUnique({ where: { id: b.promoCodeId } });
                if (!promo) throw new NotFoundError('Promo not found');

                if (promo.usageLimit !== null && promo.timesUsed >= promo.usageLimit) {
                    throw new ConflictError('Promo usage limit reached');
                }

                const usage = await tx.promoUsage.findFirst({ where: { promoCodeId: promo.id, userId: b.profile.userId } });
                if (promo.perUserLimit !== null && (usage?.timesUsed ?? 0) >= promo.perUserLimit) {
                    throw new ConflictError('User promo code usage limit reached');
                }

                await tx.promoCode.update({ where: { id: promo.id }, data: { timesUsed: { increment: 1 } } });
                await PromoUsageService.incrementUsage(tx, b.profile.userId, promo.id);
            }

            const updateData: Prisma.BookingUpdateInput = { status: input.status };
            if (input.status === 'CANCELLED') updateData.deletedAt = new Date();

            const updated = await tx.booking.update({ where: whereObj, data: updateData });
            return updated;
        });
    }

    // For other allowed transitions, perform a simple update
    const updateData: Prisma.BookingUpdateInput = { status: input.status };
    if (input.status === 'CANCELLED') updateData.deletedAt = new Date();

    const updated = await prisma.booking.update({ where: whereObj, data: updateData });
    return updated;
};

const softDeleteBooking = async (
    where: BookingWhereUniqueInput | string,
    isAdmin: boolean = false,
    currentUser?: { id?: string; type?: string }
): Promise<void> => {
    const whereObj = normalizeWhere(where);

    const booking = await prisma.booking.findUnique({
        where: whereObj,
        include: { profile: true },
    });
    if (!booking) throw new NotFoundError('Booking not found');

    if (currentUser?.type === 'CLIENT' && !isAdmin) {
        if (!booking.profile || booking.profile.userId !== currentUser.id) {
            throw new ForbiddenError('Access denied: booking does not belong to the client');
        }
    }

    // Clients can only cancel when booking status is PENDING
    if (!isAdmin) {
        const allowed = ['PENDING'];
        if (!allowed.includes(booking.status)) {
            throw new ForbiddenError('Clients may only cancel bookings in PENDING status');
        }
    }

    // mark as cancelled and set deletedAt
    await prisma.booking.update({ where: whereObj, data: { isActive: false, status: 'CANCELLED', deletedAt: new Date() } as any });
};

const restoreBooking = async (where: BookingWhereUniqueInput | string, isAdmin: boolean = false): Promise<Booking> => {
    if (!isAdmin) {
        throw new UnauthorizedError('Only admin users can restore bookings');
    }

    const whereObj = normalizeWhere(where);

    const booking = await prisma.booking.findUnique({ where: whereObj });
    if (!booking) throw new NotFoundError('Booking not found');

    // restore: clear deletedAt, set isActive true and if previously cancelled, move back to PENDING
    const newStatus = booking.status === 'CANCELLED' ? 'PENDING' : booking.status;

    const updated = await prisma.booking.update({
        where: whereObj,
        data: {
            deletedAt: null,
            isActive: true,
            status: newStatus,
        } as any,
    });

    return updated;
};
interface BookingSettingsInput {
    minPickupDays: number;
}

const upsertBookingSettings = async (
    input: BookingSettingsInput
) => {
    if (typeof input.minPickupDays !== 'number' || input.minPickupDays < 0) {
        throw new Error('minPickupDays must be a positive number');
    }

    const settings = await prisma.bookingSettings.upsert({
        where: { id: 1 },
        update: { minPickupDays: input.minPickupDays },
        create: { id: 1, minPickupDays: input.minPickupDays },
        // minimum pickupdays should have been minimum daystodeliver
    });

    return settings;
};

const getBookingSettings = async (): Promise<BookingSettings> => {
    try {
        const bookingSettings = await prisma.bookingSettings.findUnique({
            where: { id: 1 }
        });

        if (!bookingSettings) throw new NotFoundError('Minimum pickup days not found, go set minimum pickup days');
        return bookingSettings;

    } catch (error: any) {
        if (error instanceof NotFoundError) throw error;
        throw new ProcessingError(error?.message || 'Failed to fetch booking settings');
    }
};


const adminHardDeleteBookings = async (isAdmin: boolean = false): Promise<string> => {
    // Hard delete for inactive and pending bookings only to clean db
    if (!isAdmin) {
        throw new ForbiddenError('Forbidden action, hard delete bookings reserved for admin only');
    }

    const deletedBookings = await prisma.booking.deleteMany({
        where: {
            status: 'CANCELLED',
            isActive: false
        }
    });

    const message = `${deletedBookings.count} cancelled, inactive bookings were deleted`;

    return message;
};


// payment triggers status to confirmed
// const confirmBooking

export default {
    createBooking,
    updateBooking,
    getBooking,
    listBookings,
    updateBookingStatus,
    softDeleteBooking,
    restoreBooking,
    upsertBookingSettings,
    getBookingSettings,
    adminHardDeleteBookings
};
