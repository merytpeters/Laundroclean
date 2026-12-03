import request from 'supertest';
import {
    BookingStatus,
    Currency,
    DeliveryType,
    PricingType,
    TokenType,
    TransactionStatus,
    UserType,
} from '@prisma/client';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import config from '../../src/config/config';
import prisma from '../../src/config/prisma';
import AuthUtils from '../../src/modules/auth/auth.utils';

const DAY_MS = 24 * 60 * 60 * 1000;
const today = new Date();
const dayStart = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
);
const tomorrow = new Date(dayStart.getTime() + DAY_MS);

describe('Admin dashboard overview routes', () => {
    let adminToken = '';
    let clientToken = '';
    let clientId = '';
    let profileId = '';
    let serviceId = '';

    beforeAll(async () => {
        await prisma.payment.deleteMany();
        await prisma.transaction.deleteMany();
        await prisma.bookingNotifications.deleteMany();
        await prisma.notification.deleteMany();
        await prisma.booking.deleteMany();
        await prisma.servicePrice.deleteMany();
        await prisma.promoUsage.deleteMany();
        await prisma.promoCode.deleteMany();
        await prisma.service.deleteMany();
        await prisma.token.deleteMany();
        await prisma.timeSlot.deleteMany();
        await prisma.staffCalendar.deleteMany();
        await prisma.profile.deleteMany();
        await prisma.user.deleteMany();

        const adminRole = await prisma.companyRoleTitle.upsert({
            where: { title: 'ADMIN' },
            update: { level: 10, permissions: ['*'] },
            create: { title: 'ADMIN', level: 10, permissions: ['*'] },
        });
        const admin = await prisma.user.create({
            data: {
                email: 'dashboard-admin@test.com',
                password: await AuthUtils.hashPassword('AdminPass123!'),
                type: UserType.COMPANYUSER,
                role: { connect: { id: adminRole.id } },
                isActive: true,
            },
        });

        const client = await prisma.user.create({
            data: {
                email: 'dashboard-client@test.com',
                password: await AuthUtils.hashPassword('ClientPass123!'),
                type: UserType.CLIENT,
                firstName: 'Dash',
                lastName: 'Client',
                isActive: true,
                isVerified: true,
                emailVerifiedAt: new Date(),
                mustChangePassword: false,
            },
        });
        clientId = client.id;

        const profile = await prisma.profile.create({
            data: { userId: client.id, phoneNumber: '08000000000' },
        });
        profileId = profile.id;

        const service = await prisma.service.create({
            data: { name: 'Dashboard Wash', description: 'Overview test service' },
        });
        serviceId = service.id;

        const confirmed = await prisma.booking.create({
            data: {
                customBookingId: 'DBD-0001',
                profileId: profile.id,
                serviceId: service.id,
                unitPrice: '100',
                totalAmount: '1000',
                currency: Currency.NAIRA,
                pricingType: PricingType.PER_KG,
                status: BookingStatus.CONFIRMED,
                deliveryType: DeliveryType.PICK_UP,
                scheduledDate: new Date(dayStart.getTime() + 10 * 60 * 60 * 1000),
                isActive: true,
            },
        });

        await prisma.booking.create({
            data: {
                customBookingId: 'DBD-0002',
                profileId: profile.id,
                serviceId: service.id,
                unitPrice: '100',
                totalAmount: '500',
                currency: Currency.NAIRA,
                pricingType: PricingType.PER_KG,
                status: BookingStatus.PENDING,
                deliveryType: DeliveryType.DROP_OFF,
                scheduledDate: new Date(dayStart.getTime() + 12 * 60 * 60 * 1000),
                isActive: true,
            },
        });

        await prisma.booking.create({
            data: {
                customBookingId: 'DBD-0003',
                profileId: profile.id,
                serviceId: service.id,
                unitPrice: '100',
                totalAmount: '700',
                currency: Currency.NAIRA,
                pricingType: PricingType.PER_KG,
                status: BookingStatus.CONFIRMED,
                deliveryType: DeliveryType.DROP_OFF,
                scheduledDate: tomorrow,
                isActive: true,
            },
        });

        await prisma.transaction.create({
            data: {
                bookingId: confirmed.id,
                userId: client.id,
                paidAmount: 100000,
                currency: Currency.NAIRA,
                status: TransactionStatus.SUCCESS,
                paidAt: new Date(dayStart.getTime() + 9 * 60 * 60 * 1000),
                transactionRef: `DBD-TXN-${Date.now()}`,
            },
        });

        const adminLogin = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: admin.email, password: 'AdminPass123!' });
        const adminBody = adminLogin.body as {
            data?: { accessToken?: string };
            accessToken?: string;
        };
        adminToken = adminBody.data?.accessToken ?? adminBody.accessToken ?? '';

        clientToken = jwt.sign(
            {
                id: client.id,
                type: UserType.CLIENT,
                tokenType: TokenType.ACCESS,
            },
            config.JWT_SECRET,
            { expiresIn: '5m' }
        );
    });

    afterAll(async () => {
        await prisma.payment.deleteMany();
        await prisma.transaction.deleteMany();
        await prisma.bookingNotifications.deleteMany();
        await prisma.notification.deleteMany();
        await prisma.booking.deleteMany();
        await prisma.servicePrice.deleteMany();
        await prisma.promoUsage.deleteMany();
        await prisma.promoCode.deleteMany();
        await prisma.service.deleteMany();
        await prisma.token.deleteMany();
        await prisma.timeSlot.deleteMany();
        await prisma.staffCalendar.deleteMany();
        await prisma.profile.deleteMany();
        await prisma.user.deleteMany();
        await prisma.$disconnect();
    });

    it('returns real admin overview data', async () => {
        const res = await request(app)
            .get('/api/v1/admin/dashboard/overview')
            .set('Authorization', `Bearer ${adminToken}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const data = res.body.data as {
            stats: {
                dailyRevenue: Array<{ currency: string; amount: number }>;
                activeBookings: number;
                activeClient: number;
                dailyBookings: number;
            };
            schedule: Array<{ customerName: string; serviceType: string }>;
            customers: Array<{ id: string; email: string }>;
        };

        expect(data.stats.activeBookings).toBe(2);
        expect(data.stats.dailyBookings).toBe(2);
        expect(data.stats.activeClient).toBe(1);
        expect(data.stats.dailyRevenue).toEqual([
            { currency: 'NAIRA', amount: 1000 },
        ]);
        expect(data.schedule).toHaveLength(2);
        expect(data.schedule[0]).toMatchObject({
            customerName: 'Dash Client',
            serviceType: 'Dashboard Wash',
        });
        expect(data.customers).toHaveLength(1);
        expect(data.customers[0]).toMatchObject({
            id: clientId,
            email: 'dashboard-client@test.com',
        });
        expect(profileId).toBeTruthy();
        expect(serviceId).toBeTruthy();
    });

    it('rejects unauthenticated and non-admin callers', async () => {
        const unauthenticated = await request(app).get(
            '/api/v1/admin/dashboard/overview'
        );
        expect(unauthenticated.status).toBe(401);

        const client = await request(app)
            .get('/api/v1/admin/dashboard/overview')
            .set('Authorization', `Bearer ${clientToken}`);
        expect(client.status).toBe(403);
    });
});
