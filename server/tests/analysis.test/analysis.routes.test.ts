import request from 'supertest';
import {
    BookingStatus,
    Currency,
    DeliveryType,
    ExpenseCategory,
    PaymentProvider,
    PaymentStatus,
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
const now = new Date();
const todayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
);

function daysAgo(days: number): Date {
    return new Date(todayStart.getTime() - days * DAY_MS);
}

function atHour(dayStart: Date, hour: number): Date {
    return new Date(dayStart.getTime() + hour * 60 * 60 * 1000);
}

function dateOnly(date: Date): string {
    return date.toISOString().slice(0, 10);
}

type MoneyDto = { currency: string; amount: number; amountMinor?: number };

type OverviewData = {
    period: { key: string; label: string; start: string; end: string };
    comparison: {
        previousGrossRevenue: number;
        previousNetRevenue: number;
        grossRevenueChangePercent: number | null;
    };
    financial: {
        grossRevenue: MoneyDto[];
        refunds: MoneyDto[];
        netRevenue: MoneyDto[];
        expenses: MoneyDto[];
        netProfit: MoneyDto[];
        outstandingPayments: MoneyDto[];
        totalTransactions: number;
        refundTrackingAvailable: boolean;
    };
    revenueOverTime: Array<{
        date: string;
        currency: string;
        grossRevenue: number;
        expenses: number;
        netProfit: number;
    }>;
    revenueByMethod: Array<{
        method: string;
        label: string;
        amount: number;
        transactions: number;
    }>;
    revenueByService: Array<{
        serviceId: string;
        serviceName: string;
        amount: number;
        bookings: number;
    }>;
    bookings: {
        total: number;
        completed: number;
        cancelled: number;
        pendingOrInProgress: number;
        mostRequestedServices: Array<{ serviceId: string; count: number }>;
    };
    expenseBreakdown: Array<{
        category: string;
        amount: number;
        count: number;
    }>;
    expenses: Array<{
        id: string;
        amount: number;
        amountMinor: number;
        category: string;
        expenseDate: string;
    }>;
};

type ExpenseResponse = {
    id: string;
    amount: number;
    amountMinor: number;
    description: string;
    category: string;
    expenseDate: string;
};

describe('Admin analysis and expense routes', () => {
    let adminToken = '';
    let adminId = '';
    let clientToken = '';
    let staffToken = '';
    let washServiceId = '';
    let dryServiceId = '';
    let cancelledBookingId = '';

    beforeAll(async () => {
        await prisma.expense.deleteMany();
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
        const staffRole = await prisma.companyRoleTitle.upsert({
            where: { title: 'STAFF' },
            update: { level: 8, permissions: [] },
            create: { title: 'STAFF', level: 8, permissions: [] },
        });

        const admin = await prisma.user.create({
            data: {
                email: 'analysis-admin@test.com',
                password: await AuthUtils.hashPassword('AdminPass123!'),
                type: UserType.COMPANYUSER,
                role: { connect: { id: adminRole.id } },
                isActive: true,
            },
        });
        adminId = admin.id;

        const staff = await prisma.user.create({
            data: {
                email: 'analysis-staff@test.com',
                password: await AuthUtils.hashPassword('StaffPass123!'),
                type: UserType.COMPANYUSER,
                role: { connect: { id: staffRole.id } },
                isActive: true,
            },
        });

        const client = await prisma.user.create({
            data: {
                email: 'analysis-client@test.com',
                password: await AuthUtils.hashPassword('ClientPass123!'),
                type: UserType.CLIENT,
                firstName: 'Analysis',
                lastName: 'Client',
                isActive: true,
                isVerified: true,
                emailVerifiedAt: new Date(),
                mustChangePassword: false,
            },
        });

        const profile = await prisma.profile.create({
            data: { userId: client.id, phoneNumber: '08000000001' },
        });

        const washService = await prisma.service.create({
            data: { name: 'Wash & Fold', description: 'Analysis wash service' },
        });
        washServiceId = washService.id;

        const dryService = await prisma.service.create({
            data: { name: 'Dry Clean', description: 'Analysis dry service' },
        });
        dryServiceId = dryService.id;

        const createBooking = async (input: {
            customBookingId: string;
            serviceId: string;
            totalAmount: string;
            finalAmount?: string;
            status: BookingStatus;
            createdAt: Date;
        }) =>
            prisma.booking.create({
                data: {
                    customBookingId: input.customBookingId,
                    profileId: profile.id,
                    serviceId: input.serviceId,
                    unitPrice: '100',
                    totalAmount: input.totalAmount,
                    ...(input.finalAmount !== undefined && {
                        finalAmount: input.finalAmount,
                    }),
                    currency: Currency.NAIRA,
                    pricingType: PricingType.PER_KG,
                    status: input.status,
                    deliveryType: DeliveryType.PICK_UP,
                    scheduledDate: atHour(todayStart, 10),
                    isActive: true,
                    createdAt: input.createdAt,
                },
            });

        const paidTodayBooking = await createBooking({
            customBookingId: 'AN-0001',
            serviceId: washService.id,
            totalAmount: '1000',
            status: BookingStatus.CONFIRMED,
            createdAt: atHour(todayStart, 1),
        });

        const completedTodayBooking = await createBooking({
            customBookingId: 'AN-0002',
            serviceId: dryService.id,
            totalAmount: '500',
            finalAmount: '450',
            status: BookingStatus.COMPLETED,
            createdAt: atHour(todayStart, 1),
        });

        const pendingTodayBooking = await createBooking({
            customBookingId: 'AN-0003',
            serviceId: washService.id,
            totalAmount: '300',
            status: BookingStatus.PENDING,
            createdAt: atHour(todayStart, 1),
        });

        const cancelledTodayBooking = await createBooking({
            customBookingId: 'AN-0004',
            serviceId: washService.id,
            totalAmount: '200',
            status: BookingStatus.CANCELLED,
            createdAt: atHour(todayStart, 1),
        });
        cancelledBookingId = cancelledTodayBooking.id;

        const olderBooking = await createBooking({
            customBookingId: 'AN-0005',
            serviceId: washService.id,
            totalAmount: '100',
            status: BookingStatus.CONFIRMED,
            createdAt: atHour(daysAgo(5), 1),
        });

        const oldestBooking = await createBooking({
            customBookingId: 'AN-0006',
            serviceId: washService.id,
            totalAmount: '50',
            status: BookingStatus.CONFIRMED,
            createdAt: atHour(daysAgo(40), 1),
        });

        const createTransaction = async (input: {
            bookingId: string;
            paidAmount: number;
            status: TransactionStatus;
            paidAt: Date | null;
            transactionRef: string;
        }) =>
            prisma.transaction.create({
                data: {
                    bookingId: input.bookingId,
                    userId: client.id,
                    paidAmount: input.paidAmount,
                    currency: Currency.NAIRA,
                    status: input.status,
                    paidAt: input.paidAt,
                    transactionRef: input.transactionRef,
                },
            });

        const todayTx = await createTransaction({
            bookingId: paidTodayBooking.id,
            paidAmount: 100000,
            status: TransactionStatus.SUCCESS,
            paidAt: atHour(todayStart, 2),
            transactionRef: 'AN-TXN-TODAY-1',
        });

        const completedTx = await createTransaction({
            bookingId: completedTodayBooking.id,
            paidAmount: 45000,
            status: TransactionStatus.SUCCESS,
            paidAt: atHour(todayStart, 3),
            transactionRef: 'AN-TXN-TODAY-2',
        });

        const failedTx = await createTransaction({
            bookingId: pendingTodayBooking.id,
            paidAmount: 30000,
            status: TransactionStatus.FAILED,
            paidAt: null,
            transactionRef: 'AN-TXN-FAILED',
        });

        const pendingTx = await createTransaction({
            bookingId: pendingTodayBooking.id,
            paidAmount: 30000,
            status: TransactionStatus.PENDING,
            paidAt: null,
            transactionRef: 'AN-TXN-PENDING',
        });

        const olderTx = await createTransaction({
            bookingId: olderBooking.id,
            paidAmount: 10000,
            status: TransactionStatus.SUCCESS,
            paidAt: atHour(daysAgo(5), 2),
            transactionRef: 'AN-TXN-OLDER',
        });

        const oldestTx = await createTransaction({
            bookingId: oldestBooking.id,
            paidAmount: 5000,
            status: TransactionStatus.SUCCESS,
            paidAt: atHour(daysAgo(40), 2),
            transactionRef: 'AN-TXN-OLDEST',
        });

        await prisma.payment.createMany({
            data: [
                {
                    transactionId: todayTx.id,
                    provider: PaymentProvider.INTERNAL,
                    providerRef: 'AN-PAY-CASH',
                    status: PaymentStatus.SUCCESS,
                    amount: 60000,
                    channel: 'CASH',
                    currency: Currency.NAIRA,
                    paidAt: atHour(todayStart, 2),
                },
                {
                    transactionId: todayTx.id,
                    provider: PaymentProvider.INTERNAL,
                    providerRef: 'AN-PAY-BANK',
                    status: PaymentStatus.SUCCESS,
                    amount: 40000,
                    channel: 'BANK_TRANSFER',
                    currency: Currency.NAIRA,
                    paidAt: atHour(todayStart, 2),
                },
                {
                    transactionId: completedTx.id,
                    provider: PaymentProvider.OPAY,
                    providerRef: 'AN-PAY-OPAY',
                    status: PaymentStatus.SUCCESS,
                    amount: 45000,
                    channel: 'OPAY_WALLET',
                    currency: Currency.NAIRA,
                    paidAt: atHour(todayStart, 3),
                },
                {
                    transactionId: failedTx.id,
                    provider: PaymentProvider.PAYSTACK,
                    providerRef: 'AN-PAY-FAILED',
                    status: PaymentStatus.FAILED,
                    amount: 30000,
                    channel: 'BANKCARD',
                    currency: Currency.NAIRA,
                    paidAt: atHour(todayStart, 4),
                },
                {
                    transactionId: pendingTx.id,
                    provider: PaymentProvider.PAYSTACK,
                    providerRef: 'AN-PAY-PENDING',
                    status: PaymentStatus.PENDING,
                    amount: 30000,
                    channel: 'BANKCARD',
                    currency: Currency.NAIRA,
                },
                {
                    transactionId: olderTx.id,
                    provider: PaymentProvider.INTERNAL,
                    providerRef: 'AN-PAY-OLDER-CASH',
                    status: PaymentStatus.SUCCESS,
                    amount: 3000,
                    channel: 'CASH',
                    currency: Currency.NAIRA,
                    paidAt: atHour(daysAgo(5), 2),
                },
                {
                    transactionId: olderTx.id,
                    provider: PaymentProvider.INTERNAL,
                    providerRef: 'AN-PAY-OLDER-BANK',
                    status: PaymentStatus.SUCCESS,
                    amount: 7000,
                    channel: 'BANK_TRANSFER',
                    currency: Currency.NAIRA,
                    paidAt: atHour(daysAgo(5), 2),
                },
                {
                    // Duplicate successful attempt: must be capped by the
                    // transaction's expected amount instead of double-counted.
                    transactionId: olderTx.id,
                    provider: PaymentProvider.INTERNAL,
                    providerRef: 'AN-PAY-OLDER-DUPLICATE',
                    status: PaymentStatus.SUCCESS,
                    amount: 10000,
                    channel: 'BANK_TRANSFER',
                    currency: Currency.NAIRA,
                    paidAt: atHour(daysAgo(5), 3),
                },
                {
                    transactionId: oldestTx.id,
                    provider: PaymentProvider.INTERNAL,
                    providerRef: 'AN-PAY-OLDEST',
                    status: PaymentStatus.SUCCESS,
                    amount: 5000,
                    channel: 'CASH',
                    currency: Currency.NAIRA,
                    paidAt: atHour(daysAgo(40), 2),
                },
            ],
        });

        await prisma.expense.createMany({
            data: [
                {
                    description: 'Cleaning supplies',
                    amount: 20000,
                    currency: Currency.NAIRA,
                    category: ExpenseCategory.SUPPLIES,
                    expenseDate: atHour(todayStart, 1),
                    createdById: admin.id,
                },
                {
                    description: 'Delivery fuel',
                    amount: 5050,
                    currency: Currency.NAIRA,
                    category: ExpenseCategory.TRANSPORT,
                    expenseDate: atHour(todayStart, 2),
                    createdById: admin.id,
                },
                {
                    description: 'Old equipment repair',
                    amount: 99900,
                    currency: Currency.NAIRA,
                    category: ExpenseCategory.MAINTENANCE,
                    expenseDate: atHour(daysAgo(10), 1),
                    createdById: admin.id,
                },
                {
                    description: 'Older delivery fuel',
                    amount: 1000,
                    currency: Currency.NAIRA,
                    category: ExpenseCategory.TRANSPORT,
                    expenseDate: atHour(daysAgo(5), 1),
                    createdById: admin.id,
                },
            ],
        });

        const login = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: admin.email, password: 'AdminPass123!' });
        const loginBody = login.body as {
            data?: { accessToken?: string };
            accessToken?: string;
        };
        adminToken = loginBody.data?.accessToken ?? loginBody.accessToken ?? '';

        clientToken = jwt.sign(
            {
                id: client.id,
                type: UserType.CLIENT,
                tokenType: TokenType.ACCESS,
            },
            config.JWT_SECRET,
            { expiresIn: '5m' }
        );

        staffToken = jwt.sign(
            {
                id: staff.id,
                type: UserType.COMPANYUSER,
                tokenType: TokenType.ACCESS,
            },
            config.JWT_SECRET,
            { expiresIn: '5m' }
        );
    });

    afterAll(async () => {
        await prisma.expense.deleteMany();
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

    const getOverview = async (query: string): Promise<OverviewData> => {
        const res = await request(app)
            .get(`/api/v1/admin/analysis/overview${query}`)
            .set('Authorization', `Bearer ${adminToken}`);

        expect(res.status).toBe(200);
        const body = res.body as { data: OverviewData };
        return body.data;
    };

    it('returns revenue, breakdowns, expenses and profit for today', async () => {
        const data = await getOverview('?period=today');

        expect(data.period.key).toBe('today');
        expect(data.period.start).toBe(dateOnly(todayStart));
        expect(data.period.end).toBe(dateOnly(todayStart));

        expect(data.financial.grossRevenue).toEqual([
            { currency: 'NAIRA', amountMinor: 145000, amount: 1450 },
        ]);
        expect(data.financial.netRevenue).toEqual([
            { currency: 'NAIRA', amountMinor: 145000, amount: 1450 },
        ]);
        expect(data.financial.refunds).toEqual([
            { currency: 'NAIRA', amountMinor: 0, amount: 0 },
        ]);
        expect(data.financial.totalTransactions).toBe(2);
        expect(data.financial.refundTrackingAvailable).toBe(true);
        expect(data.financial.serviceRevenue).toEqual([
            { currency: 'NAIRA', amountMinor: 145000, amount: 1450 },
        ]);
        expect(data.financial.deliveryFeesCollected).toEqual([
            { currency: 'NAIRA', amountMinor: 0, amount: 0 },
        ]);

        const methods = new Map(
            data.revenueByMethod.map((entry) => [entry.method, entry])
        );
        expect(methods.get('CASH')).toMatchObject({
            amount: 600,
            transactions: 1,
        });
        expect(methods.get('BANK_TRANSFER')).toMatchObject({
            amount: 400,
            transactions: 1,
        });
        expect(methods.get('OPAY')).toMatchObject({
            amount: 450,
            transactions: 1,
        });
        expect(methods.has('CARD')).toBe(false);

        const services = new Map(
            data.revenueByService.map((entry) => [entry.serviceName, entry])
        );
        expect(services.get('Wash & Fold')).toMatchObject({
            serviceId: washServiceId,
            amount: 1000,
            bookings: 1,
        });
        expect(services.get('Dry Clean')).toMatchObject({
            serviceId: dryServiceId,
            amount: 450,
            bookings: 1,
        });

        expect(data.financial.expenses).toEqual([
            { currency: 'NAIRA', amountMinor: 25050, amount: 250.5 },
        ]);
        expect(data.financial.netProfit).toEqual([
            { currency: 'NAIRA', amountMinor: 119950, amount: 1199.5 },
        ]);

        const categories = new Map(
            data.expenseBreakdown.map((entry) => [entry.category, entry])
        );
        expect(categories.get('SUPPLIES')).toMatchObject({
            amount: 200,
            count: 1,
        });
        expect(categories.get('TRANSPORT')).toMatchObject({
            amount: 50.5,
            count: 1,
        });

        expect(data.bookings.total).toBe(4);
        expect(data.bookings.completed).toBe(1);
        expect(data.bookings.cancelled).toBe(1);
        expect(data.bookings.pendingOrInProgress).toBe(2);

        expect(data.financial.outstandingPayments).toEqual([
            { currency: 'NAIRA', amountMinor: 30000, amount: 300 },
        ]);
        expect(data.comparison.previousGrossRevenue).toBe(0);
        expect(data.comparison.grossRevenueChangePercent).toBeNull();
        expect(cancelledBookingId).toBeTruthy();
        expect(adminId).toBeTruthy();
    });

    it('excludes failed and pending transactions from revenue', async () => {
        const data = await getOverview('?period=today');

        expect(data.financial.totalTransactions).toBe(2);
        expect(data.financial.grossRevenue[0]?.amount).toBe(1450);
        expect(
            data.revenueByMethod.find((entry) => entry.method === 'CARD')
        ).toBeUndefined();
    });

    it('supports last 7 days, last 30 days, this month and previous month', async () => {
        const last7 = await getOverview('?period=last7');
        expect(last7.period.key).toBe('last7');
        expect(last7.financial.grossRevenue[0]?.amount).toBe(1550);
        expect(last7.financial.totalTransactions).toBe(3);
        expect(last7.financial.expenses[0]?.amount).toBe(260.5);

        const last30 = await getOverview('?period=last30');
        expect(last30.period.key).toBe('last30');
        expect(last30.financial.grossRevenue[0]?.amount).toBe(1550);
        expect(last30.financial.expenses[0]?.amount).toBe(1259.5);
        expect(last30.financial.netProfit[0]?.amount).toBe(290.5);

        const thisMonth = await getOverview('?period=thisMonth');
        expect(thisMonth.period.key).toBe('thisMonth');
        expect(thisMonth.period.label).toBe('This month');

        const previousMonth = await getOverview('?period=previousMonth');
        expect(previousMonth.period.key).toBe('previousMonth');
        expect(previousMonth.period.label).toBe('Previous month');
    });

    it('dedupes multiple successful payments per transaction in a custom range', async () => {
        const start = dateOnly(daysAgo(5));
        const data = await getOverview(
            `?period=custom&startDate=${start}&endDate=${start}`
        );

        expect(data.period.key).toBe('custom');
        expect(data.period.start).toBe(start);
        expect(data.period.end).toBe(start);
        expect(data.financial.grossRevenue).toEqual([
            { currency: 'NAIRA', amountMinor: 10000, amount: 100 },
        ]);
        expect(data.financial.totalTransactions).toBe(1);
        expect(data.financial.expenses).toEqual([
            { currency: 'NAIRA', amountMinor: 1000, amount: 10 },
        ]);
        expect(data.financial.netProfit).toEqual([
            { currency: 'NAIRA', amountMinor: 9000, amount: 90 },
        ]);
        expect(data.revenueOverTime).toHaveLength(1);
        expect(data.revenueOverTime[0]).toMatchObject({
            date: start,
            grossRevenue: 100,
            expenses: 10,
            netProfit: 90,
        });
    });

    it('returns an empty dataset without errors', async () => {
        const data = await getOverview(
            '?period=custom&startDate=2000-01-01&endDate=2000-01-02'
        );

        expect(data.financial.grossRevenue).toEqual([]);
        expect(data.financial.netRevenue).toEqual([]);
        expect(data.financial.expenses).toEqual([]);
        expect(data.financial.netProfit).toEqual([]);
        expect(data.financial.refunds).toEqual([]);
        expect(data.financial.totalTransactions).toBe(0);
        expect(data.revenueOverTime).toEqual([]);
        expect(data.revenueByMethod).toEqual([]);
        expect(data.revenueByService).toEqual([]);
        expect(data.expenses).toEqual([]);
        expect(data.expenseBreakdown).toEqual([]);
        expect(data.bookings.total).toBe(0);
    });

    it('validates custom date ranges', async () => {
        const missingEnd = await request(app)
            .get('/api/v1/admin/analysis/overview?period=custom&startDate=2026-01-01')
            .set('Authorization', `Bearer ${adminToken}`);
        expect(missingEnd.status).toBe(400);

        const reversed = await request(app)
            .get(
                '/api/v1/admin/analysis/overview?period=custom&startDate=2026-02-01&endDate=2026-01-01'
            )
            .set('Authorization', `Bearer ${adminToken}`);
        expect(reversed.status).toBe(400);

        const invalid = await request(app)
            .get(
                '/api/v1/admin/analysis/overview?period=custom&startDate=2026-02-30&endDate=2026-03-01'
            )
            .set('Authorization', `Bearer ${adminToken}`);
        expect(invalid.status).toBe(400);

        const invalidPeriod = await request(app)
            .get('/api/v1/admin/analysis/overview?period=alltime')
            .set('Authorization', `Bearer ${adminToken}`);
        expect(invalidPeriod.status).toBe(400);
    });

    it('only allows admins to access analysis and expenses', async () => {
        const unauthenticated = await request(app).get(
            '/api/v1/admin/analysis/overview'
        );
        expect(unauthenticated.status).toBe(401);

        const client = await request(app)
            .get('/api/v1/admin/analysis/overview')
            .set('Authorization', `Bearer ${clientToken}`);
        expect(client.status).toBe(403);

        const staff = await request(app)
            .get('/api/v1/admin/analysis/overview')
            .set('Authorization', `Bearer ${staffToken}`);
        expect(staff.status).toBe(403);

        const clientExpenses = await request(app)
            .get('/api/v1/admin/analysis/expenses')
            .set('Authorization', `Bearer ${clientToken}`);
        expect(clientExpenses.status).toBe(403);

        const clientCreate = await request(app)
            .post('/api/v1/admin/analysis/expenses')
            .set('Authorization', `Bearer ${clientToken}`)
            .send({
                description: 'Not allowed',
                amount: 10,
                category: ExpenseCategory.OTHER,
                expenseDate: dateOnly(todayStart),
            });
        expect(clientCreate.status).toBe(403);

        const staffCreate = await request(app)
            .post('/api/v1/admin/analysis/expenses')
            .set('Authorization', `Bearer ${staffToken}`)
            .send({
                description: 'Not allowed either',
                amount: 10,
                category: ExpenseCategory.OTHER,
                expenseDate: dateOnly(todayStart),
            });
        expect(staffCreate.status).toBe(403);
    });

    it('lets admins create, update, list and delete expenses', async () => {
        const createRes = await request(app)
            .post('/api/v1/admin/analysis/expenses')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({
                description: 'Monthly internet',
                amount: 320.25,
                currency: Currency.NAIRA,
                category: ExpenseCategory.UTILITIES,
                expenseDate: dateOnly(todayStart),
            });

        expect(createRes.status).toBe(201);
        const created = (createRes.body as { data: ExpenseResponse }).data;
        expect(created.amountMinor).toBe(32025);
        expect(created.amount).toBe(320.25);
        expect(created.category).toBe('UTILITIES');
        expect(created.expenseDate).toBe(dateOnly(todayStart));

        const afterCreate = await getOverview('?period=today');
        expect(afterCreate.financial.expenses[0]?.amount).toBe(570.75);

        const listRes = await request(app)
            .get('/api/v1/admin/analysis/expenses?period=today')
            .set('Authorization', `Bearer ${adminToken}`);
        expect(listRes.status).toBe(200);
        const listed = (listRes.body as { data: ExpenseResponse[] }).data;
        expect(listed.some((expense) => expense.id === created.id)).toBe(true);

        const updateRes = await request(app)
            .patch(`/api/v1/admin/analysis/expenses/${created.id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ amount: 300.5 });
        expect(updateRes.status).toBe(200);
        const updated = (updateRes.body as { data: ExpenseResponse }).data;
        expect(updated.amountMinor).toBe(30050);
        expect(updated.amount).toBe(300.5);

        const invalidUpdate = await request(app)
            .patch(`/api/v1/admin/analysis/expenses/${created.id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({});
        expect(invalidUpdate.status).toBe(400);

        const invalidCreate = await request(app)
            .post('/api/v1/admin/analysis/expenses')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({
                description: '',
                amount: -1,
                category: ExpenseCategory.UTILITIES,
                expenseDate: 'not-a-date',
            });
        expect(invalidCreate.status).toBe(400);

        const deleteRes = await request(app)
            .delete(`/api/v1/admin/analysis/expenses/${created.id}`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect(deleteRes.status).toBe(200);
        expect((deleteRes.body as { data: string }).data).toBe(created.id);

        const afterDelete = await getOverview('?period=today');
        expect(afterDelete.financial.expenses[0]?.amount).toBe(250.5);

        const missing = await request(app)
            .delete(
                '/api/v1/admin/analysis/expenses/00000000-0000-4000-8000-000000000000'
            )
            .set('Authorization', `Bearer ${adminToken}`);
        expect(missing.status).toBe(404);
    });

    it('protects system-generated delivery expenses from manual edits', async () => {
        const systemExpense = await prisma.expense.create({
            data: {
                description: 'Pickup delivery (ROUND_TRIP)',
                amount: 50000,
                currency: Currency.NAIRA,
                category: ExpenseCategory.DELIVERY,
                expenseDate: atHour(todayStart, 3),
                bookingId: cancelledBookingId,
                createdById: adminId,
            },
        });

        const updateRes = await request(app)
            .patch(`/api/v1/admin/analysis/expenses/${systemExpense.id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ amount: 1 });
        expect(updateRes.status).toBe(403);

        const deleteRes = await request(app)
            .delete(`/api/v1/admin/analysis/expenses/${systemExpense.id}`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect(deleteRes.status).toBe(403);

        const stillPresent = await prisma.expense.findUnique({
            where: { id: systemExpense.id },
        });
        expect(stillPresent?.amount).toBe(50000);
    });

    it('separates service revenue from delivery fees and tracks refunds', async () => {
        const profile = await prisma.profile.findFirstOrThrow();
        const splitBooking = await prisma.booking.create({
            data: {
                customBookingId: 'AN-SPLIT-001',
                profileId: profile.id,
                serviceId: washServiceId,
                unitPrice: '1000',
                totalAmount: '1000',
                finalAmount: '1150',
                deliveryFee: '150',
                pickupTripType: 'ROUND_TRIP',
                currency: Currency.NAIRA,
                pricingType: PricingType.PER_KG,
                status: BookingStatus.CONFIRMED,
                deliveryType: DeliveryType.PICK_UP,
                scheduledDate: atHour(todayStart, 10),
                isActive: true,
                createdAt: atHour(todayStart, 5),
            },
        });
        const splitTransaction = await prisma.transaction.create({
            data: {
                bookingId: splitBooking.id,
                userId: profile.userId,
                paidAmount: 115000,
                transactionRef: `AN_SPLIT_${Date.now()}`,
                status: 'SUCCESS',
                paidAt: atHour(todayStart, 6),
            },
        });
        const splitPayment = await prisma.payment.create({
            data: {
                transactionId: splitTransaction.id,
                provider: 'INTERNAL',
                status: PaymentStatus.SUCCESS,
                amount: 115000,
                currency: Currency.NAIRA,
                paidAt: atHour(todayStart, 6),
            },
        });

        const refundBooking = await prisma.booking.create({
            data: {
                customBookingId: 'AN-REFUND-001',
                profileId: profile.id,
                serviceId: dryServiceId,
                unitPrice: '500',
                totalAmount: '500',
                finalAmount: '500',
                currency: Currency.NAIRA,
                pricingType: PricingType.PER_KG,
                status: BookingStatus.CANCELLED,
                deliveryType: DeliveryType.PICK_UP,
                scheduledDate: atHour(todayStart, 10),
                isActive: true,
                createdAt: atHour(todayStart, 5),
            },
        });
        const refundTransaction = await prisma.transaction.create({
            data: {
                bookingId: refundBooking.id,
                userId: profile.userId,
                paidAmount: 50000,
                transactionRef: `AN_REFUND_${Date.now()}`,
                status: 'REFUNDED',
                paidAt: atHour(todayStart, 7),
            },
        });
        const refundPayment = await prisma.payment.create({
            data: {
                transactionId: refundTransaction.id,
                provider: 'INTERNAL',
                status: PaymentStatus.REFUNDED,
                amount: 50000,
                refundedAmount: 50000,
                refundedAt: atHour(todayStart, 7),
                currency: Currency.NAIRA,
                paidAt: atHour(todayStart, 7),
            },
        });

        const data = await getOverview('?period=today');
        expect(data.financial.grossRevenue[0]?.amount).toBe(3100);
        expect(data.financial.serviceRevenue[0]?.amount).toBe(2950);
        expect(data.financial.deliveryFeesCollected[0]?.amount).toBe(150);
        expect(data.financial.refunds[0]?.amount).toBe(500);
        expect(data.financial.netRevenue[0]?.amount).toBe(2600);

        const services = new Map(
            data.revenueByService.map((entry) => [entry.serviceName, entry])
        );
        expect(services.get('Wash & Fold')?.amount).toBe(2000);

        const todayPoint = data.revenueOverTime.find(
            (point) => point.date === dateOnly(todayStart)
        );
        expect(todayPoint?.deliveryFeesCollected).toBe(150);
        expect(todayPoint?.refunds).toBe(500);

        await prisma.payment.deleteMany({
            where: { id: { in: [splitPayment.id, refundPayment.id] } },
        });
        await prisma.transaction.deleteMany({
            where: { id: { in: [splitTransaction.id, refundTransaction.id] } },
        });
        await prisma.booking.deleteMany({
            where: { id: { in: [splitBooking.id, refundBooking.id] } },
        });
    });
});
