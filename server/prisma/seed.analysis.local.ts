import {
    BookingStatus,
    Currency,
    DeliveryTripType,
    DeliveryType,
    ExpenseCategory,
    PaymentProvider,
    PaymentStatus,
    PricingType,
    TransactionStatus,
    UserType,
} from '@prisma/client';
import AuthUtils from '../src/modules/auth/auth.utils.js';
import config from '../src/config/config.js';
import prisma from '../src/config/prisma.js';

/**
 * LOCAL-ONLY seed for the reports/analysis UI.
 *
 * Run with: npm run db:seed:analysis:local
 *
 * Creates idempotent demo bookings, transactions, payments and expenses across
 * today, the last 7 days and the last 30 days so the summary cards, revenue
 * chart, service/method breakdowns and expense categories have data.
 * It is deliberately excluded from production startup and refuses to run when
 * NODE_ENV=production.
 */
const PREFIX = 'ANALYSIS-SEED-';
const DAY_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(daysAgo = 0): Date {
    const now = new Date();
    return new Date(
        Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate() - daysAgo
        )
    );
}

function atHour(day: Date, hour: number): Date {
    return new Date(day.getTime() + hour * 60 * 60 * 1000);
}

function minorUnits(amount: number): number {
    return Math.round(amount * 100);
}

type PaidBookingInput = {
    suffix: string;
    serviceId: string;
    profileId: string;
    userId: string;
    daysAgo: number;
    amount: number;
    deliveryFee?: number;
    discount?: number;
    status?: BookingStatus;
    channel?: 'CASH' | 'BANK_TRANSFER' | 'OPAY_WALLET';
    provider?: PaymentProvider;
    refunded?: boolean;
    areaId?: string;
};

type CreatedBooking = {
    id: string;
    deliveryFee: number;
    finalAmount: number;
};

async function ensureService(name: string) {
    const existing = await prisma.service.findFirst({ where: { name } });
    if (existing) {
        return prisma.service.update({
            where: { id: existing.id },
            data: { description: 'Local analysis seed service', isActive: true },
        });
    }
    return prisma.service.create({
        data: { name, description: 'Local analysis seed service', isActive: true },
    });
}

async function createPaidBooking(input: PaidBookingInput): Promise<CreatedBooking> {
    const day = startOfUtcDay(input.daysAgo);
    const deliveryFee = input.deliveryFee ?? 0;
    const discount = input.discount ?? 0;
    const finalAmount = input.amount + deliveryFee - discount;
    const status = input.status ?? BookingStatus.COMPLETED;
    const channel = input.channel ?? 'CASH';
    const provider = input.provider ?? PaymentProvider.INTERNAL;
    const isPickup = deliveryFee > 0;

    const booking = await prisma.booking.create({
        data: {
            customBookingId: `${PREFIX}${input.suffix}`,
            profileId: input.profileId,
            serviceId: input.serviceId,
            unitPrice: String(input.amount),
            totalAmount: String(input.amount),
            finalAmount: String(finalAmount),
            deliveryFee: String(deliveryFee),
            discountAmount: discount > 0 ? String(discount) : null,
            pickupTripType: isPickup ? DeliveryTripType.ROUND_TRIP : null,
            serviceAreaId: isPickup ? input.areaId : null,
            currency: Currency.NAIRA,
            pricingType: PricingType.FLAT_RATE,
            status,
            deliveryType: isPickup ? DeliveryType.PICK_UP : DeliveryType.DROP_OFF,
            scheduledDate: atHour(day, 10),
            createdAt: atHour(day, 1),
            isActive: true,
        },
    });

    const transactionStatus = input.refunded
        ? TransactionStatus.REFUNDED
        : TransactionStatus.SUCCESS;
    const transaction = await prisma.transaction.create({
        data: {
            bookingId: booking.id,
            userId: input.userId,
            paidAmount: minorUnits(finalAmount),
            currency: Currency.NAIRA,
            status: transactionStatus,
            paidAt: atHour(day, 6),
            transactionRef: `${PREFIX}TXN-${input.suffix}`,
        },
    });

    await prisma.payment.create({
        data: {
            transactionId: transaction.id,
            provider,
            providerRef: `${PREFIX}PAY-${input.suffix}`,
            status: input.refunded ? PaymentStatus.REFUNDED : PaymentStatus.SUCCESS,
            amount: minorUnits(finalAmount),
            refundedAmount: input.refunded ? minorUnits(finalAmount) : 0,
            refundedAt: input.refunded ? atHour(day, 8) : null,
            currency: Currency.NAIRA,
            channel,
            paidAt: atHour(day, 6),
        },
    });

    return {
        id: booking.id,
        deliveryFee,
        finalAmount,
    };
}

async function seedAnalysisData() {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('The local analysis seed must not run in production');
    }

    const adminEmail = config.ADMIN_EMAIL;
    const adminPassword = config.ADMIN_PASSWORD;
    if (!adminEmail || !adminPassword) {
        throw new Error('ADMIN_EMAIL or ADMIN_PASSWORD not set in .env');
    }

    const passwordHash = await AuthUtils.hashPassword(adminPassword);
    const adminRole = await prisma.companyRoleTitle.upsert({
        where: { title: 'ADMIN' },
        update: { permissions: ['*'] },
        create: { title: 'ADMIN', level: config.ADMIN_ROLE_LEVEL, permissions: ['*'] },
    });
    const admin = await prisma.user.upsert({
        where: { email: adminEmail },
        update: { password: passwordHash, isActive: true, roleId: adminRole.id },
        create: {
            email: adminEmail,
            password: passwordHash,
            firstName: 'Local',
            lastName: 'Admin',
            type: UserType.COMPANYUSER,
            roleId: adminRole.id,
            isActive: true,
        },
    });
    await prisma.profile.upsert({
        where: { userId: admin.id },
        update: {},
        create: { userId: admin.id, phoneNumber: null },
    });

    const clientEmail = 'analysis-seed-client@local.test';
    const clientPasswordHash = await AuthUtils.hashPassword('LocalSeed123!');
    const client = await prisma.user.upsert({
        where: { email: clientEmail },
        update: { isActive: true },
        create: {
            email: clientEmail,
            password: clientPasswordHash,
            firstName: 'Analysis',
            lastName: 'Seed',
            type: UserType.CLIENT,
            isActive: true,
            isVerified: true,
            emailVerifiedAt: new Date(),
            mustChangePassword: false,
        },
    });
    const clientProfile = await prisma.profile.upsert({
        where: { userId: client.id },
        update: {},
        create: {
            userId: client.id,
            phoneNumber: '08000000000',
            addressLine1: '1 Seed Street',
            city: 'Lagos',
            state: 'Lagos',
        },
    });

    // Remove only rows created by this seed so the script is safe to re-run.
    const existingBookings = await prisma.booking.findMany({
        where: { customBookingId: { startsWith: PREFIX } },
        select: { id: true },
    });
    const bookingIds = existingBookings.map((booking) => booking.id);
    await prisma.expense.deleteMany({
        where: {
            OR: [
                { bookingId: { in: bookingIds } },
                { description: { startsWith: `${PREFIX}expense` } },
            ],
        },
    });
    await prisma.payment.deleteMany({
        where: { providerRef: { startsWith: `${PREFIX}PAY-` } },
    });
    await prisma.transaction.deleteMany({
        where: { transactionRef: { startsWith: `${PREFIX}TXN-` } },
    });
    await prisma.booking.deleteMany({ where: { id: { in: bookingIds } } });

    const wash = await ensureService('Analysis Wash & Fold');
    const dryClean = await ensureService('Analysis Dry Cleaning');
    for (const service of [wash, dryClean]) {
        await prisma.servicePrice.deleteMany({ where: { serviceId: service.id } });
        await prisma.servicePrice.create({
            data: {
                serviceId: service.id,
                amount: '1000',
                currency: Currency.NAIRA,
                pricingType: PricingType.FLAT_RATE,
                isActive: true,
            },
        });
    }

    const serviceArea = await prisma.serviceArea.upsert({
        where: { name: 'Analysis Central Area' },
        update: {
            isActive: true,
            latMin: 6,
            latMax: 7,
            lngMin: 3,
            lngMax: 4,
            pickupDeliveryFee: '200',
            pickupTripType: DeliveryTripType.ROUND_TRIP,
        },
        create: {
            name: 'Analysis Central Area',
            isActive: true,
            latMin: 6,
            latMax: 7,
            lngMin: 3,
            lngMax: 4,
            pickupDeliveryFee: '200',
            pickupTripType: DeliveryTripType.ROUND_TRIP,
        },
    });
    await prisma.dropOffPoint.upsert({
        where: { name: 'Analysis Drop-off Point' },
        update: { isActive: true, address: '1 Seed Street, Lagos' },
        create: {
            name: 'Analysis Drop-off Point',
            address: '1 Seed Street, Lagos',
            lat: 6.5,
            lng: 3.5,
            isActive: true,
        },
    });

    const base = {
        serviceId: wash.id,
        profileId: clientProfile.id,
        userId: client.id,
        areaId: serviceArea.id,
    };

    const paidToday = await createPaidBooking({
        ...base,
        suffix: 'TODAY-PICKUP',
        daysAgo: 0,
        amount: 1200,
        deliveryFee: 200,
        discount: 100,
        status: BookingStatus.COMPLETED,
        channel: 'CASH',
    });
    await createPaidBooking({
        ...base,
        serviceId: dryClean.id,
        suffix: 'TODAY-OPAY',
        daysAgo: 0,
        amount: 800,
        status: BookingStatus.COMPLETED,
        channel: 'OPAY_WALLET',
        provider: PaymentProvider.OPAY,
    });
    await createPaidBooking({
        ...base,
        suffix: 'TODAY-REFUND',
        daysAgo: 0,
        amount: 500,
        deliveryFee: 150,
        status: BookingStatus.CANCELLED,
        channel: 'BANK_TRANSFER',
        refunded: true,
    });
    const yesterday = await createPaidBooking({
        ...base,
        suffix: 'YESTERDAY-OPAY',
        daysAgo: 1,
        amount: 900,
        status: BookingStatus.COMPLETED,
        channel: 'OPAY_WALLET',
        provider: PaymentProvider.OPAY,
    });
    const twoDaysAgo = await createPaidBooking({
        ...base,
        suffix: 'TWO-DAYS-PICKUP',
        daysAgo: 2,
        amount: 1500,
        deliveryFee: 250,
        status: BookingStatus.COMPLETED,
        channel: 'CASH',
    });
    const fourDaysAgo = await createPaidBooking({
        ...base,
        serviceId: dryClean.id,
        suffix: 'FOUR-DAYS-BANK',
        daysAgo: 4,
        amount: 700,
        status: BookingStatus.COMPLETED,
        channel: 'BANK_TRANSFER',
    });
    const nineDaysAgo = await createPaidBooking({
        ...base,
        suffix: 'NINE-DAYS-OPAY',
        daysAgo: 9,
        amount: 1100,
        status: BookingStatus.COMPLETED,
        channel: 'OPAY_WALLET',
        provider: PaymentProvider.OPAY,
    });
    const eighteenDaysAgo = await createPaidBooking({
        ...base,
        suffix: 'EIGHTEEN-DAYS-CASH',
        daysAgo: 18,
        amount: 2000,
        status: BookingStatus.COMPLETED,
        channel: 'CASH',
    });
    const twentyFiveDaysAgo = await createPaidBooking({
        ...base,
        serviceId: dryClean.id,
        suffix: 'TWENTY-FIVE-DAYS-BANK',
        daysAgo: 25,
        amount: 1300,
        status: BookingStatus.COMPLETED,
        channel: 'BANK_TRANSFER',
    });

    await prisma.booking.create({
        data: {
            customBookingId: `${PREFIX}TODAY-OUTSTANDING`,
            profileId: clientProfile.id,
            serviceId: wash.id,
            unitPrice: '900',
            totalAmount: '900',
            finalAmount: '900',
            currency: Currency.NAIRA,
            pricingType: PricingType.FLAT_RATE,
            status: BookingStatus.PENDING,
            deliveryType: DeliveryType.DROP_OFF,
            scheduledDate: atHour(startOfUtcDay(0), 12),
            createdAt: atHour(startOfUtcDay(0), 2),
            isActive: true,
        },
    });

    const expenses: Array<{
        description: string;
        amount: number;
        category: ExpenseCategory;
        daysAgo: number;
        bookingId?: string;
    }> = [
        { description: `${PREFIX}expense detergent`, amount: 200, category: ExpenseCategory.SUPPLIES, daysAgo: 0 },
        { description: `${PREFIX}expense delivery today`, amount: paidToday.deliveryFee, category: ExpenseCategory.DELIVERY, daysAgo: 0, bookingId: paidToday.id },
        { description: `${PREFIX}expense supplies`, amount: 120, category: ExpenseCategory.SUPPLIES, daysAgo: 1, bookingId: yesterday.id },
        { description: `${PREFIX}expense electricity`, amount: 90, category: ExpenseCategory.UTILITIES, daysAgo: 2 },
        { description: `${PREFIX}expense delivery`, amount: twoDaysAgo.deliveryFee, category: ExpenseCategory.DELIVERY, daysAgo: 2, bookingId: twoDaysAgo.id },
        { description: `${PREFIX}expense transport`, amount: 60, category: ExpenseCategory.TRANSPORT, daysAgo: 4, bookingId: fourDaysAgo.id },
        { description: `${PREFIX}expense supplies`, amount: 300, category: ExpenseCategory.SUPPLIES, daysAgo: 9, bookingId: nineDaysAgo.id },
        { description: `${PREFIX}expense utilities`, amount: 180, category: ExpenseCategory.UTILITIES, daysAgo: 18, bookingId: eighteenDaysAgo.id },
        { description: `${PREFIX}expense transport`, amount: 75, category: ExpenseCategory.TRANSPORT, daysAgo: 25, bookingId: twentyFiveDaysAgo.id },
    ];

    for (const expense of expenses) {
        await prisma.expense.create({
            data: {
                description: expense.description,
                amount: minorUnits(expense.amount),
                currency: Currency.NAIRA,
                category: expense.category,
                expenseDate: atHour(startOfUtcDay(expense.daysAgo), 9),
                createdById: admin.id,
                bookingId: expense.bookingId,
            },
        });
    }

    console.log('Local analysis seed complete.');
    console.log(`Admin login: ${adminEmail} (password from .env ADMIN_PASSWORD)`);
    console.log('Open the admin reports/analysis page and try Today, Last 7 days and Last 30 days.');
}

seedAnalysisData()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.stack ?? error.message : error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
