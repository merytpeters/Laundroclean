import { Prisma, type BookingStatus, type DeliveryType } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { PaymentUtils } from '../financialtransactions/index.js';
import type {
    AdminOverviewResponse,
    DashboardCustomerItem,
    DashboardScheduleItem,
    StaffOverviewResponse,
} from './dashboard.types.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
    'CONFIRMED',
    'IN_PROGRESS',
    'WASHED',
    'IN_TRANSIT',
    'CUSTOMER_DROPPED_OFF_AT_POINT',
    'CUSTOMER_PICKED_UP_FROM_POINT',
    'COMPANY_PICKED_UP_FROM_CUSTOMER',
    'COMPANY_PICKED_UP_FROM_POINT',
    'COMPANY_DROPPED_OFF_AT_POINT',
];

function getUtcDayRange(now: Date = new Date()): { start: Date; end: Date } {
    const start = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    );
    return { start, end: new Date(start.getTime() + DAY_MS) };
}

function toCustomerItem(user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
    isActive: boolean;
}): DashboardCustomerItem {
    return {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        isActive: user.isActive,
    };
}

type ScheduleBooking = {
    id: string;
    scheduledDate: Date | null;
    pickupTime: Date | null;
    status: BookingStatus;
    deliveryType: DeliveryType;
    service: { name: string };
    profile: {
        user: {
            firstName: string | null;
            lastName: string | null;
            email: string;
        };
    };
};

function mapScheduleItems(
    schedule: ScheduleBooking[],
    dayStart: Date
): DashboardScheduleItem[] {
    return schedule.map((booking) => {
        const customer = booking.profile.user;
        const fullName = [customer.firstName, customer.lastName]
            .filter((name): name is string => Boolean(name))
            .join(' ')
            .trim();
        const customerName = fullName || customer.email;

        return {
            id: booking.id,
            time: (booking.pickupTime ?? booking.scheduledDate ?? dayStart).toISOString(),
            customerName,
            serviceType: booking.service.name,
            status: booking.status,
            deliveryType: booking.deliveryType,
        };
    });
}

const getAdminOverview = async (): Promise<AdminOverviewResponse> => {
    const { start, end } = getUtcDayRange();

    const activeBookingWhere: Prisma.BookingWhereInput = {
        deletedAt: null,
        isActive: true,
        status: { in: ACTIVE_BOOKING_STATUSES },
    };

    const [revenueGroups, activeBookings, dailyBookings, activeClients, schedule, customerProfiles] =
        await Promise.all([
            prisma.transaction.groupBy({
                by: ['currency'],
                where: {
                    status: 'SUCCESS',
                    paidAt: { gte: start, lt: end },
                },
                _sum: { paidAmount: true },
            }),
            prisma.booking.count({ where: activeBookingWhere }),
            prisma.booking.count({
                where: {
                    deletedAt: null,
                    isActive: true,
                    scheduledDate: { gte: start, lt: end },
                },
            }),
            prisma.user.count({
                where: { type: 'CLIENT', isActive: true, deletedAt: null },
            }),
            prisma.booking.findMany({
                where: {
                    deletedAt: null,
                    scheduledDate: { gte: start, lt: end },
                },
                orderBy: [
                    { scheduledDate: 'asc' },
                    { pickupTime: 'asc' },
                ],
                take: 10,
                select: {
                    id: true,
                    scheduledDate: true,
                    pickupTime: true,
                    status: true,
                    deliveryType: true,
                    service: { select: { name: true } },
                    profile: {
                        select: {
                            user: {
                                select: {
                                    firstName: true,
                                    lastName: true,
                                    email: true,
                                },
                            },
                        },
                    },
                },
            }),
            prisma.profile.findMany({
                where: {
                    deletedAt: null,
                    user: { type: 'CLIENT' },
                    bookings: { some: { deletedAt: null } },
                },
                orderBy: { createdAt: 'desc' },
                take: 5,
                select: {
                    user: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                            isActive: true,
                        },
                    },
                },
            }),
        ]);

    const dailyRevenue = revenueGroups
        .map((group) => ({
            currency: group.currency,
            amount: PaymentUtils.toDisplayAmount(group._sum.paidAmount ?? 0),
        }))
        .sort((a, b) => a.currency.localeCompare(b.currency));

    const scheduleItems = mapScheduleItems(schedule, start);

    const customers: DashboardCustomerItem[] = customerProfiles.map((profile) =>
        toCustomerItem(profile.user)
    );

    return {
        stats: {
            dailyRevenue,
            activeBookings,
            activeClient: activeClients,
            dailyBookings,
        },
        schedule: scheduleItems,
        customers,
    };
};

const getStaffOverview = async (
    staffUserId: string
): Promise<StaffOverviewResponse> => {
    const { start, end } = getUtcDayRange();

    const assignedWhere: Prisma.BookingWhereInput = {
        assignedToId: staffUserId,
        deletedAt: null,
    };
    const todayAssignedWhere: Prisma.BookingWhereInput = {
        ...assignedWhere,
        scheduledDate: { gte: start, lt: end },
    };
    const activeAssignedWhere: Prisma.BookingWhereInput = {
        ...assignedWhere,
        status: { in: ACTIVE_BOOKING_STATUSES },
    };
    const assignedCustomerWhere: Prisma.ProfileWhereInput = {
        deletedAt: null,
        user: { type: 'CLIENT' },
        bookings: { some: assignedWhere },
    };

    const [assignedBookings, assignedCustomers, dailyBookings, schedule, customerProfiles] =
        await Promise.all([
            prisma.booking.count({ where: activeAssignedWhere }),
            prisma.profile.count({ where: assignedCustomerWhere }),
            prisma.booking.count({ where: todayAssignedWhere }),
            prisma.booking.findMany({
                where: todayAssignedWhere,
                orderBy: [
                    { scheduledDate: 'asc' },
                    { pickupTime: 'asc' },
                ],
                take: 10,
                select: {
                    id: true,
                    scheduledDate: true,
                    pickupTime: true,
                    status: true,
                    deliveryType: true,
                    service: { select: { name: true } },
                    profile: {
                        select: {
                            user: {
                                select: {
                                    firstName: true,
                                    lastName: true,
                                    email: true,
                                },
                            },
                        },
                    },
                },
            }),
            prisma.profile.findMany({
                where: assignedCustomerWhere,
                orderBy: { createdAt: 'desc' },
                take: 5,
                select: {
                    user: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                            isActive: true,
                        },
                    },
                },
            }),
        ]);

    return {
        stats: {
            assignedBookings,
            assignedCustomers,
            dailyBookings,
        },
        schedule: mapScheduleItems(schedule, start),
        customers: customerProfiles.map((profile) => toCustomerItem(profile.user)),
    };
};

export default {
    getAdminOverview,
    getStaffOverview,
};
