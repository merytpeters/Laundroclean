import request from 'supertest';
import {
    BookingStatus,
    Currency,
    DeliveryType,
    PricingType,
    TokenType,
    UserType,
} from '@prisma/client';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import config from '../../src/config/config';
import prisma from '../../src/config/prisma';
import AuthUtils from '../../src/modules/auth/auth.utils';

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date();
const dayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
);
const tomorrow = new Date(dayStart.getTime() + DAY_MS);

const staffEmail = 'staffoverview-staff@test.com';
const otherStaffEmail = 'staffoverview-other-staff@test.com';
const noPermissionEmail = 'staffoverview-no-permission@test.com';
const clientOneEmail = 'staffoverview-client-one@test.com';
const clientTwoEmail = 'staffoverview-client-two@test.com';
const otherClientEmail = 'staffoverview-other-client@test.com';
const testEmails = [
    staffEmail,
    otherStaffEmail,
    noPermissionEmail,
    clientOneEmail,
    clientTwoEmail,
    otherClientEmail,
];

type StaffOverviewResponse = {
    stats: {
        assignedBookings: number;
        assignedCustomers: number;
        dailyBookings: number;
    };
    schedule: Array<{ id: string; customerName: string; serviceType: string }>;
    customers: Array<{ id: string; email: string }>;
};

const accessToken = (id: string, type: UserType) =>
    jwt.sign(
        { id, type, tokenType: TokenType.ACCESS },
        config.JWT_SECRET,
        { expiresIn: '5m' }
    );

async function cleanupTestData() {
    const users = await prisma.user.findMany({
        where: { email: { in: testEmails } },
        select: { id: true },
    });
    const userIds = users.map((user) => user.id);
    const profiles = await prisma.profile.findMany({
        where: { userId: { in: userIds } },
        select: { id: true },
    });
    const profileIds = profiles.map((profile) => profile.id);

    await prisma.booking.deleteMany({
        where: { profileId: { in: profileIds } },
    });
    await prisma.profile.deleteMany({ where: { id: { in: profileIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.companyRoleTitle.deleteMany({
        where: { title: { in: ['DASH_STAFF', 'DASH_STAFF_NO_PERMISSION'] } },
    });
    await prisma.service.deleteMany({
        where: { name: 'Dashboard Staff Wash' },
    });
}

describe('Staff dashboard overview routes', () => {
    let staffToken = '';
    let otherStaffToken = '';
    let noPermissionToken = '';
    let clientToken = '';
    let clientOneId = '';
    let clientTwoId = '';
    let otherClientId = '';
    let serviceId = '';

    beforeAll(async () => {
        await cleanupTestData();

        const password = await AuthUtils.hashPassword('DashboardPass123!');
        const staffRole = await prisma.companyRoleTitle.create({
            data: {
                title: 'DASH_STAFF',
                level: 8,
                permissions: ['booking:view'],
            },
        });
        const noPermissionRole = await prisma.companyRoleTitle.create({
            data: {
                title: 'DASH_STAFF_NO_PERMISSION',
                level: 8,
                permissions: [],
            },
        });

        const staff = await prisma.user.create({
            data: {
                email: staffEmail,
                password,
                type: UserType.COMPANYUSER,
                role: { connect: { id: staffRole.id } },
                isActive: true,
                mustChangePassword: false,
            },
        });
        const otherStaff = await prisma.user.create({
            data: {
                email: otherStaffEmail,
                password,
                type: UserType.COMPANYUSER,
                role: { connect: { id: staffRole.id } },
                isActive: true,
                mustChangePassword: false,
            },
        });
        const noPermissionStaff = await prisma.user.create({
            data: {
                email: noPermissionEmail,
                password,
                type: UserType.COMPANYUSER,
                role: { connect: { id: noPermissionRole.id } },
                isActive: true,
                mustChangePassword: false,
            },
        });

        const clientOne = await prisma.user.create({
            data: {
                email: clientOneEmail,
                password,
                type: UserType.CLIENT,
                firstName: 'Client',
                lastName: 'One',
                isActive: true,
                isVerified: true,
                mustChangePassword: false,
            },
        });
        clientOneId = clientOne.id;
        const clientTwo = await prisma.user.create({
            data: {
                email: clientTwoEmail,
                password,
                type: UserType.CLIENT,
                firstName: 'Client',
                lastName: 'Two',
                isActive: true,
                isVerified: true,
                mustChangePassword: false,
            },
        });
        clientTwoId = clientTwo.id;
        const otherClient = await prisma.user.create({
            data: {
                email: otherClientEmail,
                password,
                type: UserType.CLIENT,
                firstName: 'Other',
                lastName: 'Client',
                isActive: true,
                isVerified: true,
                mustChangePassword: false,
            },
        });
        otherClientId = otherClient.id;

        const clientOneProfile = await prisma.profile.create({
            data: { userId: clientOne.id },
        });
        const clientTwoProfile = await prisma.profile.create({
            data: { userId: clientTwo.id },
        });
        const otherClientProfile = await prisma.profile.create({
            data: { userId: otherClient.id },
        });
        const service = await prisma.service.create({
            data: {
                name: 'Dashboard Staff Wash',
                description: 'Overview test service',
            },
        });
        serviceId = service.id;

        const bookingInput = {
            serviceId: service.id,
            unitPrice: '100',
            currency: Currency.NAIRA,
            pricingType: PricingType.PER_KG,
            deliveryType: DeliveryType.PICK_UP,
            isActive: true,
        };

        await prisma.booking.create({
            data: {
                ...bookingInput,
                customBookingId: 'STF-0001',
                profileId: clientOneProfile.id,
                assignedToId: staff.id,
                totalAmount: '1000',
                status: BookingStatus.CONFIRMED,
                scheduledDate: new Date(dayStart.getTime() + 10 * 60 * 60 * 1000),
            },
        });
        await prisma.booking.create({
            data: {
                ...bookingInput,
                customBookingId: 'STF-0002',
                profileId: clientOneProfile.id,
                assignedToId: staff.id,
                totalAmount: '1000',
                status: BookingStatus.DELIVERED,
                scheduledDate: tomorrow,
            },
        });
        await prisma.booking.create({
            data: {
                ...bookingInput,
                customBookingId: 'STF-0003',
                profileId: clientTwoProfile.id,
                assignedToId: staff.id,
                totalAmount: '1000',
                status: BookingStatus.PENDING,
                scheduledDate: new Date(dayStart.getTime() + 12 * 60 * 60 * 1000),
            },
        });
        await prisma.booking.create({
            data: {
                ...bookingInput,
                customBookingId: 'STF-0004',
                profileId: clientTwoProfile.id,
                assignedToId: staff.id,
                totalAmount: '1000',
                status: BookingStatus.IN_PROGRESS,
                scheduledDate: tomorrow,
            },
        });
        await prisma.booking.create({
            data: {
                ...bookingInput,
                customBookingId: 'STF-0005',
                profileId: otherClientProfile.id,
                assignedToId: otherStaff.id,
                totalAmount: '1000',
                status: BookingStatus.CONFIRMED,
                scheduledDate: new Date(dayStart.getTime() + 14 * 60 * 60 * 1000),
            },
        });

        staffToken = accessToken(staff.id, UserType.COMPANYUSER);
        otherStaffToken = accessToken(otherStaff.id, UserType.COMPANYUSER);
        noPermissionToken = accessToken(noPermissionStaff.id, UserType.COMPANYUSER);
        clientToken = accessToken(clientOne.id, UserType.CLIENT);
    });

    afterAll(async () => {
        await cleanupTestData();
        await prisma.$disconnect();
    });

    it('returns only bookings and customers assigned to the staff member', async () => {
        const res = await request(app)
            .get('/api/v1/staff/dashboard/overview')
            .set('Authorization', `Bearer ${staffToken}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const data = res.body.data as StaffOverviewResponse;
        expect(data.stats).toEqual({
            assignedBookings: 2,
            assignedCustomers: 2,
            dailyBookings: 2,
        });
        expect(data.stats).not.toHaveProperty('dailyRevenue');
        expect(data.stats).not.toHaveProperty('activeClient');

        expect(data.schedule).toHaveLength(2);
        expect(data.schedule.map((item) => item.customerName).sort()).toEqual([
            'Client One',
            'Client Two',
        ]);
        expect(data.schedule.every((item) => item.serviceType === 'Dashboard Staff Wash')).toBe(true);

        expect(data.customers).toHaveLength(2);
        expect(data.customers.map((item) => item.id).sort()).toEqual(
            [clientOneId, clientTwoId].sort()
        );
        expect(data.customers.map((item) => item.id)).not.toContain(otherClientId);
        expect(clientTwoId).toBeTruthy();
        expect(serviceId).toBeTruthy();
    });

    it('does not expose another staff member\'s assignments', async () => {
        const res = await request(app)
            .get('/api/v1/staff/dashboard/overview')
            .set('Authorization', `Bearer ${otherStaffToken}`);

        expect(res.status).toBe(200);

        const data = res.body.data as StaffOverviewResponse;
        expect(data.stats.assignedBookings).toBe(1);
        expect(data.stats.assignedCustomers).toBe(1);
        expect(data.customers.map((item) => item.id)).toEqual([otherClientId]);
        expect(data.schedule).toHaveLength(1);
        expect(data.schedule[0].customerName).toBe('Other Client');
    });

    it('rejects unauthenticated, client, and permission-less company callers', async () => {
        const unauthenticated = await request(app).get(
            '/api/v1/staff/dashboard/overview'
        );
        expect(unauthenticated.status).toBe(401);

        const client = await request(app)
            .get('/api/v1/staff/dashboard/overview')
            .set('Authorization', `Bearer ${clientToken}`);
        expect(client.status).toBe(403);

        const noPermission = await request(app)
            .get('/api/v1/staff/dashboard/overview')
            .set('Authorization', `Bearer ${noPermissionToken}`);
        expect(noPermission.status).toBe(403);
    });
});
