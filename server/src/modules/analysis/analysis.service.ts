import {
    Currency,
    ExpenseCategory,
    PaymentStatus,
    BookingStatus,
    Prisma,
} from '@prisma/client';
import prisma from '../../config/prisma.js';
import { PaymentUtils } from '../financialtransactions/index.js';
import { ForbiddenError, NotFoundError } from '../../middlewares/errorHandler.js';
import type {
    AnalysisOverviewResponse,
    AnalysisPeriod,
    AnalysisQuery,
    BookingAnalytics,
    CreateExpensePayload,
    ExpenseCategoryBreakdown,
    ExpenseDto,
    FinancialAnalytics,
    MoneyAmount,
    PaymentMethodKey,
    ResolvedAnalysisPeriod,
    RevenueComparison,
    RevenueMethodBreakdown,
    RevenuePoint,
    RevenueServiceBreakdown,
    UpdateExpensePayload,
} from './analysis.types.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const COMPLETED_BOOKING_STATUSES: BookingStatus[] = [
    'COMPLETED',
    'DELIVERED',
    'CUSTOMER_PICKED_UP_FROM_POINT',
];

const METHOD_LABELS: Record<PaymentMethodKey, string> = {
    CASH: 'Cash',
    BANK_TRANSFER: 'Bank Transfer',
    OPAY: 'OPay',
    CARD: 'Card',
    POS: 'POS',
    OTHER: 'Other',
};

const EXPENSE_CURRENCY_FALLBACK = Currency.NAIRA;

function startOfUtcDay(date: Date): Date {
    return new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    );
}

function addUtcDays(date: Date, days: number): Date {
    return new Date(date.getTime() + days * DAY_MS);
}

function formatDateOnly(date: Date): string {
    return date.toISOString().slice(0, 10);
}

function startOfUtcMonth(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function resolvePeriod(
    query: AnalysisQuery,
    now: Date = new Date()
): ResolvedAnalysisPeriod {
    const todayStart = startOfUtcDay(now);
    const monthStart = startOfUtcMonth(now);

    switch (query.period) {
        case 'today':
            return {
                key: 'today',
                label: 'Today',
                start: todayStart,
                endExclusive: addUtcDays(todayStart, 1),
            };
        case 'last7':
            return {
                key: 'last7',
                label: 'Last 7 days',
                start: addUtcDays(todayStart, -6),
                endExclusive: addUtcDays(todayStart, 1),
            };
        case 'thisMonth':
            return {
                key: 'thisMonth',
                label: 'This month',
                start: monthStart,
                endExclusive: startOfUtcMonth(addUtcDays(monthStart, 32)),
            };
        case 'previousMonth': {
            const previousMonthStart = new Date(
                Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)
            );
            return {
                key: 'previousMonth',
                label: 'Previous month',
                start: previousMonthStart,
                endExclusive: monthStart,
            };
        }
        case 'custom': {
            if (!query.startDate || !query.endDate) {
                throw new NotFoundError(
                    'A custom period requires both a start date and an end date'
                );
            }
            const start = startOfUtcDay(new Date(`${query.startDate}T00:00:00.000Z`));
            const end = startOfUtcDay(new Date(`${query.endDate}T00:00:00.000Z`));
            return {
                key: 'custom',
                label: 'Custom range',
                start,
                endExclusive: addUtcDays(end, 1),
            };
        }
        case 'last30':
        default:
            return {
                key: 'last30',
                label: 'Last 30 days',
                start: addUtcDays(todayStart, -29),
                endExclusive: addUtcDays(todayStart, 1),
            };
    }
}

function toAnalysisPeriod(period: ResolvedAnalysisPeriod): AnalysisPeriod {
    return {
        key: period.key,
        label: period.label,
        start: formatDateOnly(period.start),
        end: formatDateOnly(addUtcDays(period.endExclusive, -1)),
    };
}

function previousPeriodFor(period: ResolvedAnalysisPeriod): ResolvedAnalysisPeriod {
    const span = period.endExclusive.getTime() - period.start.getTime();
    return {
        key: period.key,
        label: 'Previous period',
        start: new Date(period.start.getTime() - span),
        endExclusive: period.start,
    };
}

function toMoney(
    currency: Currency,
    amountMinor: number
): MoneyAmount {
    return {
        currency,
        amountMinor,
        amount: PaymentUtils.toDisplayAmount(amountMinor),
    };
}

function moneyFromTotals(totals: Map<Currency, number>): MoneyAmount[] {
    return Array.from(totals.entries())
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([currency, amountMinor]) => toMoney(currency, amountMinor));
}

function getPrimaryCurrency(gross: MoneyAmount[]): Currency {
    const naira = gross.find((entry) => entry.currency === Currency.NAIRA);
    if (naira) return naira.currency;
    const first = gross[0];
    return first ? first.currency : EXPENSE_CURRENCY_FALLBACK;
}

function roundPercent(current: number, previous: number): number | null {
    if (previous === 0) return null;
    return Math.round(((current - previous) / previous) * 10000) / 100;
}

function mapChannel(channel: string | null, provider: string): PaymentMethodKey {
    switch (channel) {
        case 'CASH':
            return 'CASH';
        case 'BANK_TRANSFER':
            return 'BANK_TRANSFER';
        case 'OPAY_WALLET':
            return 'OPAY';
        case 'BANKCARD':
            return 'CARD';
        case 'POS':
            return 'POS';
        default:
            return provider === 'OPAY' ? 'OPAY' : 'OTHER';
    }
}

const revenuePaymentSelect = Prisma.validator<Prisma.PaymentSelect>()({
    id: true,
    amount: true,
    currency: true,
    channel: true,
    provider: true,
    status: true,
    refundedAmount: true,
    refundedAt: true,
    deliveryFeeReturned: true,
    paidAt: true,
    initiatedAt: true,
    transactionId: true,
    transaction: {
        select: {
            id: true,
            paidAmount: true,
            booking: {
                select: {
                    id: true,
                    serviceId: true,
                    deliveryFee: true,
                    service: { select: { name: true } },
                },
            },
        },
    },
});

type RevenuePayment = Prisma.PaymentGetPayload<{
    select: typeof revenuePaymentSelect;
}>;

type RevenueAggregation = {
    totals: Map<Currency, number>;
    serviceTotals: Map<Currency, number>;
    deliveryTotals: Map<Currency, number>;
    deliveryByDay: Map<string, { date: string; currency: Currency; amountMinor: number }>;
    transactionIds: Set<string>;
    byMethod: Map<
        string,
        {
            method: PaymentMethodKey;
            currency: Currency;
            amountMinor: number;
            transactionIds: Set<string>;
        }
    >;
    byService: Map<
        string,
        {
            serviceId: string;
            serviceName: string;
            currency: Currency;
            amountMinor: number;
            bookingIds: Set<string>;
        }
    >;
    byDay: Map<string, { date: string; currency: Currency; amountMinor: number }>;
};

function emptyAggregation(): RevenueAggregation {
    return {
        totals: new Map(),
        serviceTotals: new Map(),
        deliveryTotals: new Map(),
        deliveryByDay: new Map(),
        transactionIds: new Set(),
        byMethod: new Map(),
        byService: new Map(),
        byDay: new Map(),
    };
}

function increment(map: Map<Currency, number>, currency: Currency, amount: number): void {
    map.set(currency, (map.get(currency) ?? 0) + amount);
}

function aggregateRevenue(payments: RevenuePayment[]): RevenueAggregation {
    const aggregation = emptyAggregation();

    const paymentsByTransaction = new Map<string, RevenuePayment[]>();
    for (const payment of payments) {
        const group = paymentsByTransaction.get(payment.transactionId);
        if (group) {
            group.push(payment);
        } else {
            paymentsByTransaction.set(payment.transactionId, [payment]);
        }
    }

    for (const [transactionId, group] of paymentsByTransaction.entries()) {
        const ordered = [...group].sort((left, right) => {
            const leftAt = (left.paidAt ?? left.initiatedAt).getTime();
            const rightAt = (right.paidAt ?? right.initiatedAt).getTime();
            return leftAt - rightAt;
        });

        const rawTotal = ordered.reduce((sum, payment) => sum + payment.amount, 0);
        if (rawTotal <= 0) continue;

        const expected = ordered[0]?.transaction.paidAmount ?? rawTotal;
        // A transaction contributes at most its expected amount. Partial payments
        // still add up, while duplicate/overpaid attempts cannot inflate revenue.
        const collected = Math.min(rawTotal, expected);
        aggregation.transactionIds.add(transactionId);

        // The delivery fee is a pass-through collected with the booking. Allocate
        // it first so service revenue excludes it. The snapshot on the booking is
        // authoritative, so later service-area fee changes cannot rewrite history.
        const deliveryFeeMinor = Math.min(
            expected,
            PaymentUtils.toMinorUnit(
                Number(ordered[0]?.transaction.booking?.deliveryFee ?? 0)
            )
        );
        let remainingDelivery = deliveryFeeMinor;

        let allocated = 0;
        ordered.forEach((payment, index) => {
            const isLast = index === ordered.length - 1;
            const effective = isLast
                ? collected - allocated
                : Math.round((payment.amount / rawTotal) * collected);
            allocated += effective;

            const currency = payment.currency;
            increment(aggregation.totals, currency, effective);

            const deliveryEffective = Math.min(
                Math.max(effective, 0),
                Math.max(remainingDelivery, 0)
            );
            remainingDelivery -= deliveryEffective;
            const serviceEffective = effective - deliveryEffective;
            increment(aggregation.serviceTotals, currency, serviceEffective);
            increment(aggregation.deliveryTotals, currency, deliveryEffective);

            const paidAt = payment.paidAt ?? payment.initiatedAt;
            const date = formatDateOnly(paidAt);
            const dayKey = `${date}|${currency}`;
            const day = aggregation.byDay.get(dayKey);
            if (day) {
                day.amountMinor += effective;
            } else {
                aggregation.byDay.set(dayKey, {
                    date,
                    currency,
                    amountMinor: effective,
                });
            }

            const deliveryDayKey = `${date}|${currency}`;
            const deliveryDay = aggregation.deliveryByDay.get(deliveryDayKey);
            if (deliveryDay) {
                deliveryDay.amountMinor += deliveryEffective;
            } else {
                aggregation.deliveryByDay.set(deliveryDayKey, {
                    date,
                    currency,
                    amountMinor: deliveryEffective,
                });
            }

            const method = mapChannel(payment.channel, payment.provider);
            const methodKey = `${method}|${currency}`;
            const methodEntry = aggregation.byMethod.get(methodKey);
            if (methodEntry) {
                methodEntry.amountMinor += effective;
                methodEntry.transactionIds.add(transactionId);
            } else {
                aggregation.byMethod.set(methodKey, {
                    method,
                    currency,
                    amountMinor: effective,
                    transactionIds: new Set([transactionId]),
                });
            }

            const booking = payment.transaction.booking;
            const serviceKey = `${booking.serviceId}|${currency}`;
            const serviceEntry = aggregation.byService.get(serviceKey);
            if (serviceEntry) {
                serviceEntry.amountMinor += serviceEffective;
                serviceEntry.bookingIds.add(booking.id);
            } else {
                aggregation.byService.set(serviceKey, {
                    serviceId: booking.serviceId,
                    serviceName: booking.service.name,
                    currency,
                    amountMinor: serviceEffective,
                    bookingIds: new Set([booking.id]),
                });
            }
        });
    }

    return aggregation;
}

function toMethodBreakdown(
    aggregation: RevenueAggregation
): RevenueMethodBreakdown[] {
    return Array.from(aggregation.byMethod.values())
        .sort(
            (left, right) =>
                left.currency.localeCompare(right.currency) ||
                right.amountMinor - left.amountMinor
        )
        .map((entry) => ({
            method: entry.method,
            label: METHOD_LABELS[entry.method],
            currency: entry.currency,
            amountMinor: entry.amountMinor,
            amount: PaymentUtils.toDisplayAmount(entry.amountMinor),
            transactions: entry.transactionIds.size,
        }));
}

function toServiceBreakdown(
    aggregation: RevenueAggregation
): RevenueServiceBreakdown[] {
    return Array.from(aggregation.byService.values())
        .sort(
            (left, right) =>
                left.currency.localeCompare(right.currency) ||
                right.amountMinor - left.amountMinor
        )
        .map((entry) => ({
            serviceId: entry.serviceId,
            serviceName: entry.serviceName,
            currency: entry.currency,
            amountMinor: entry.amountMinor,
            amount: PaymentUtils.toDisplayAmount(entry.amountMinor),
            bookings: entry.bookingIds.size,
        }));
}

function toExpenseDto(
    expense: {
        id: string;
        description: string;
        amount: number;
        currency: Currency;
        category: ExpenseCategory;
        expenseDate: Date;
        createdAt: Date;
        updatedAt: Date;
        createdBy: {
            id: string;
            firstName: string | null;
            lastName: string | null;
            email: string;
        };
    }
): ExpenseDto {
    return {
        id: expense.id,
        description: expense.description,
        amountMinor: expense.amount,
        amount: PaymentUtils.toDisplayAmount(expense.amount),
        currency: expense.currency,
        category: expense.category,
        expenseDate: formatDateOnly(expense.expenseDate),
        createdBy: {
            id: expense.createdBy.id,
            firstName: expense.createdBy.firstName,
            lastName: expense.createdBy.lastName,
            email: expense.createdBy.email,
        },
        createdAt: expense.createdAt.toISOString(),
        updatedAt: expense.updatedAt.toISOString(),
    };
}

const expenseInclude = {
    createdBy: {
        select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
        },
    },
} as const;

async function findExpensesInPeriod(
    start: Date,
    endExclusive: Date
): Promise<ExpenseDto[]> {
    const rows = await prisma.expense.findMany({
        where: { expenseDate: { gte: start, lt: endExclusive } },
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        include: expenseInclude,
    });

    return rows.map(toExpenseDto);
}

function buildExpenseBreakdown(
    expenses: ExpenseDto[]
): {
    totals: Map<Currency, number>;
    byCategory: ExpenseCategoryBreakdown[];
    byDay: Map<string, { date: string; currency: Currency; amountMinor: number }>;
} {
    const totals = new Map<Currency, number>();
    const byCategory = new Map<
        string,
        {
            category: ExpenseCategory;
            currency: Currency;
            amountMinor: number;
            count: number;
        }
    >();
    const byDay = new Map<
        string,
        { date: string; currency: Currency; amountMinor: number }
    >();

    for (const expense of expenses) {
        increment(totals, expense.currency, expense.amountMinor);

        const categoryKey = `${expense.category}|${expense.currency}`;
        const category = byCategory.get(categoryKey);
        if (category) {
            category.amountMinor += expense.amountMinor;
            category.count += 1;
        } else {
            byCategory.set(categoryKey, {
                category: expense.category,
                currency: expense.currency,
                amountMinor: expense.amountMinor,
                count: 1,
            });
        }

        const dayKey = `${expense.expenseDate}|${expense.currency}`;
        const day = byDay.get(dayKey);
        if (day) {
            day.amountMinor += expense.amountMinor;
        } else {
            byDay.set(dayKey, {
                date: expense.expenseDate,
                currency: expense.currency,
                amountMinor: expense.amountMinor,
            });
        }
    }

    return {
        totals,
        byCategory: Array.from(byCategory.values())
            .sort(
                (left, right) =>
                    left.currency.localeCompare(right.currency) ||
                    left.category.localeCompare(right.category)
            )
            .map((entry) => ({
                category: entry.category,
                currency: entry.currency,
                amountMinor: entry.amountMinor,
                amount: PaymentUtils.toDisplayAmount(entry.amountMinor),
                count: entry.count,
            })),
        byDay,
    };
}

type RefundAggregation = {
    totals: Map<Currency, number>;
    byDay: Map<string, { date: string; currency: Currency; amountMinor: number }>;
};

function aggregateRefunds(payments: RevenuePayment[]): RefundAggregation {
    const totals = new Map<Currency, number>();
    const byDay = new Map<
        string,
        { date: string; currency: Currency; amountMinor: number }
    >();

    for (const payment of payments) {
        if (payment.refundedAmount <= 0) continue;

        increment(totals, payment.currency, payment.refundedAmount);
        const date = formatDateOnly(payment.refundedAt ?? payment.paidAt ?? payment.initiatedAt);
        const key = `${date}|${payment.currency}`;
        const existing = byDay.get(key);
        if (existing) {
            existing.amountMinor += payment.refundedAmount;
        } else {
            byDay.set(key, {
                date,
                currency: payment.currency,
                amountMinor: payment.refundedAmount,
            });
        }
    }

    return { totals, byDay };
}

function buildRevenueOverTime(
    revenue: RevenueAggregation,
    refunds: RefundAggregation,
    expensesByDay: Map<
        string,
        { date: string; currency: Currency; amountMinor: number }
    >
): RevenuePoint[] {
    type Point = {
        date: string;
        currency: Currency;
        gross: number;
        delivery: number;
        refunds: number;
        expenses: number;
    };
    const points = new Map<string, Point>();

    const ensurePoint = (
        date: string,
        currency: Currency
    ): Point => {
        const key = `${date}|${currency}`;
        const existing = points.get(key);
        if (existing) return existing;
        const point: Point = {
            date,
            currency,
            gross: 0,
            delivery: 0,
            refunds: 0,
            expenses: 0,
        };
        points.set(key, point);
        return point;
    };

    for (const entry of revenue.byDay.values()) {
        const point = ensurePoint(entry.date, entry.currency);
        point.gross = entry.amountMinor;
    }
    for (const entry of revenue.deliveryByDay.values()) {
        ensurePoint(entry.date, entry.currency).delivery = entry.amountMinor;
    }
    for (const entry of refunds.byDay.values()) {
        ensurePoint(entry.date, entry.currency).refunds += entry.amountMinor;
    }
    for (const entry of expensesByDay.values()) {
        ensurePoint(entry.date, entry.currency).expenses += entry.amountMinor;
    }

    return Array.from(points.values())
        .sort(
            (left, right) =>
                left.date.localeCompare(right.date) ||
                left.currency.localeCompare(right.currency)
        )
        .map((entry) => ({
            date: entry.date,
            currency: entry.currency,
            grossRevenue: PaymentUtils.toDisplayAmount(entry.gross),
            serviceRevenue: PaymentUtils.toDisplayAmount(entry.gross - entry.delivery),
            deliveryFeesCollected: PaymentUtils.toDisplayAmount(entry.delivery),
            refunds: PaymentUtils.toDisplayAmount(entry.refunds),
            netRevenue: PaymentUtils.toDisplayAmount(entry.gross - entry.refunds),
            expenses: PaymentUtils.toDisplayAmount(entry.expenses),
            netProfit: PaymentUtils.toDisplayAmount(
                entry.gross - entry.refunds - entry.expenses
            ),
        }));
}

const COLLECTED_PAYMENT_STATUSES: PaymentStatus[] = [
    PaymentStatus.SUCCESS,
    PaymentStatus.REFUNDED,
    PaymentStatus.PARTIALLY_REFUNDED,
    PaymentStatus.REVERSED,
];

async function fetchRevenuePayments(
    start: Date,
    endExclusive: Date
): Promise<RevenuePayment[]> {
    return prisma.payment.findMany({
        where: {
            status: { in: COLLECTED_PAYMENT_STATUSES },
            paidAt: { gte: start, lt: endExclusive },
        },
        select: revenuePaymentSelect,
    });
}

async function fetchRefundedPayments(
    start: Date,
    endExclusive: Date
): Promise<RevenuePayment[]> {
    return prisma.payment.findMany({
        where: {
            refundedAt: { gte: start, lt: endExclusive },
            refundedAmount: { gt: 0 },
        },
        select: revenuePaymentSelect,
    });
}

async function getOutstandingPayments(): Promise<MoneyAmount[]> {
    const bookings = await prisma.booking.findMany({
        where: {
            deletedAt: null,
            isActive: true,
            status: { not: BookingStatus.CANCELLED },
        },
        select: {
            currency: true,
            totalAmount: true,
            finalAmount: true,
            transactions: {
                select: {
                    payment: {
                        where: { status: { in: COLLECTED_PAYMENT_STATUSES } },
                        select: { amount: true, refundedAmount: true },
                    },
                },
            },
        },
    });

    const totals = new Map<Currency, number>();

    for (const booking of bookings) {
        const expected = PaymentUtils.toMinorUnit(
            Number(booking.finalAmount ?? booking.totalAmount)
        );
        const collected = booking.transactions.reduce(
            (sum, transaction) =>
                sum +
                transaction.payment.reduce(
                    (paymentSum, payment) =>
                        paymentSum + Math.max(0, payment.amount - payment.refundedAmount),
                    0
                ),
            0
        );
        const outstanding = Math.max(0, expected - collected);
        if (outstanding > 0) {
            increment(totals, booking.currency, outstanding);
        }
    }

    return moneyFromTotals(totals);
}

async function getBookingAnalytics(
    start: Date,
    endExclusive: Date
): Promise<BookingAnalytics> {
    const where: Prisma.BookingWhereInput = {
        deletedAt: null,
        createdAt: { gte: start, lt: endExclusive },
    };

    const [statusGroups, averageGroups, serviceGroups] = await Promise.all([
        prisma.booking.groupBy({
            by: ['status'],
            where,
            _count: { _all: true },
        }),
        prisma.booking.groupBy({
            by: ['currency'],
            where,
            _avg: { totalAmount: true },
        }),
        prisma.booking.groupBy({
            by: ['serviceId'],
            where,
            _count: { id: true },
            orderBy: { _count: { id: 'desc' } },
            take: 5,
        }),
    ]);

    const total = statusGroups.reduce(
        (sum, group) => sum + group._count._all,
        0
    );
    let completed = 0;
    let cancelled = 0;

    for (const group of statusGroups) {
        if (COMPLETED_BOOKING_STATUSES.includes(group.status)) {
            completed += group._count._all;
        } else if (group.status === BookingStatus.CANCELLED) {
            cancelled += group._count._all;
        }
    }

    const services = await prisma.service.findMany({
        where: { id: { in: serviceGroups.map((group) => group.serviceId) } },
        select: { id: true, name: true },
    });
    const serviceNames = new Map(services.map((service) => [service.id, service.name]));

    const averageValue = averageGroups
        .filter((group) => group._avg.totalAmount !== null)
        .map((group) =>
            toMoney(
                group.currency,
                PaymentUtils.toMinorUnit(Number(group._avg.totalAmount ?? 0))
            )
        )
        .sort((left, right) => left.currency.localeCompare(right.currency));

    return {
        total,
        completed,
        cancelled,
        pendingOrInProgress: Math.max(0, total - completed - cancelled),
        averageValue,
        mostRequestedServices: serviceGroups.map((group) => ({
            serviceId: group.serviceId,
            serviceName: serviceNames.get(group.serviceId) ?? 'Unknown service',
            count: group._count.id,
        })),
    };
}

function buildFinancialAnalytics(
    revenue: RevenueAggregation,
    refunds: RefundAggregation,
    expenses: ReturnType<typeof buildExpenseBreakdown>,
    outstanding: MoneyAmount[],
    totalTransactions: number
): FinancialAnalytics {
    const currencies = new Set<Currency>([
        ...revenue.totals.keys(),
        ...refunds.totals.keys(),
        ...expenses.totals.keys(),
    ]);
    const sortedCurrencies = Array.from(currencies).sort((left, right) =>
        left.localeCompare(right)
    );
    const moneyFor = (totals: Map<Currency, number>): MoneyAmount[] =>
        sortedCurrencies.map((currency) => toMoney(currency, totals.get(currency) ?? 0));

    const netRevenue = sortedCurrencies.map((currency) =>
        toMoney(
            currency,
            (revenue.totals.get(currency) ?? 0) -
                (refunds.totals.get(currency) ?? 0)
        )
    );
    const netProfit = sortedCurrencies.map((currency) =>
        toMoney(
            currency,
            (revenue.totals.get(currency) ?? 0) -
                (refunds.totals.get(currency) ?? 0) -
                (expenses.totals.get(currency) ?? 0)
        )
    );

    return {
        grossRevenue: moneyFor(revenue.totals),
        serviceRevenue: moneyFor(revenue.serviceTotals),
        deliveryFeesCollected: moneyFor(revenue.deliveryTotals),
        refunds: moneyFor(refunds.totals),
        netRevenue,
        expenses: moneyFor(expenses.totals),
        netProfit,
        outstandingPayments: outstanding,
        totalTransactions,
        refundTrackingAvailable: true,
    };
}

async function getOverview(
    query: AnalysisQuery,
    now: Date = new Date()
): Promise<AnalysisOverviewResponse> {
    const period = resolvePeriod(query, now);
    const previousPeriod = previousPeriodFor(period);

    const [
        currentPayments,
        previousPayments,
        currentRefundedPayments,
        previousRefundedPayments,
        expenses,
        outstanding,
    ] = await Promise.all([
        fetchRevenuePayments(period.start, period.endExclusive),
        fetchRevenuePayments(previousPeriod.start, previousPeriod.endExclusive),
        fetchRefundedPayments(period.start, period.endExclusive),
        fetchRefundedPayments(previousPeriod.start, previousPeriod.endExclusive),
        findExpensesInPeriod(period.start, period.endExclusive),
        getOutstandingPayments(),
    ]);

    const totalTransactions = new Set(
        currentPayments.map((payment) => payment.transactionId)
    ).size;
    const revenue = aggregateRevenue(currentPayments);
    const previousRevenue = aggregateRevenue(previousPayments);
    const refunds = aggregateRefunds(currentRefundedPayments);
    const previousRefunds = aggregateRefunds(previousRefundedPayments);
    const bookings = await getBookingAnalytics(period.start, period.endExclusive);
    const expenseAnalysis = buildExpenseBreakdown(expenses);

    const financial = buildFinancialAnalytics(
        revenue,
        refunds,
        expenseAnalysis,
        outstanding,
        totalTransactions
    );
    const primaryCurrency = getPrimaryCurrency(financial.grossRevenue);
    const previousGrossMinor = previousRevenue.totals.get(primaryCurrency) ?? 0;
    const previousRefundMinor = previousRefunds.totals.get(primaryCurrency) ?? 0;
    const currentNetMinor =
        (revenue.totals.get(primaryCurrency) ?? 0) -
        (refunds.totals.get(primaryCurrency) ?? 0);
    const previousNetMinor = previousGrossMinor - previousRefundMinor;

    const comparison: RevenueComparison = {
        currency: primaryCurrency,
        previousPeriod: toAnalysisPeriod(previousPeriod),
        previousGrossRevenue: PaymentUtils.toDisplayAmount(previousGrossMinor),
        previousNetRevenue: PaymentUtils.toDisplayAmount(previousNetMinor),
        grossRevenueChangePercent: roundPercent(
            revenue.totals.get(primaryCurrency) ?? 0,
            previousGrossMinor
        ),
        netRevenueChangePercent: roundPercent(currentNetMinor, previousNetMinor),
    };

    return {
        period: toAnalysisPeriod(period),
        comparison,
        financial,
        revenueOverTime: buildRevenueOverTime(
            revenue,
            refunds,
            expenseAnalysis.byDay
        ),
        revenueByMethod: toMethodBreakdown(revenue),
        revenueByService: toServiceBreakdown(revenue),
        bookings,
        expenseBreakdown: expenseAnalysis.byCategory,
        expenses,
        notes: {
            revenue:
                'Gross revenue is collected from successful, refunded and partially refunded payments in the selected period. Each transaction contributes at most its expected amount. Service revenue excludes the delivery fee collected for pickup bookings, which is reported separately.',
            refunds:
                'Refunds are tracked from payment refund records and attributed to the refund date. Net revenue is gross revenue minus refunds.',
            outstanding:
                'Outstanding payments are a current snapshot per booking (expected amount minus successful payments, net of refunds), excluding cancelled and deleted bookings. It is not limited to the selected period.',
            profit:
                'Net profit is net revenue minus recorded expenses, including the DELIVERY expenses generated from pickup booking fees. The figure remains a limited view of company profitability.',
        },
    };
}

function toExpenseCreateData(payload: CreateExpensePayload) {
    return {
        description: payload.description,
        amount: PaymentUtils.toMinorUnit(payload.amount),
        currency: payload.currency,
        category: payload.category,
        expenseDate: startOfUtcDay(payload.expenseDate),
    };
}

async function createExpense(
    payload: CreateExpensePayload,
    createdById: string
): Promise<ExpenseDto> {
    const expense = await prisma.expense.create({
        data: {
            ...toExpenseCreateData(payload),
            createdById,
        },
        include: expenseInclude,
    });

    return toExpenseDto(expense);
}

function assertEditableExpense(expense: { bookingId: string | null; category: ExpenseCategory }): void {
    if (expense.bookingId && expense.category === 'DELIVERY') {
        throw new ForbiddenError(
            'System-generated delivery expenses cannot be edited or deleted'
        );
    }
}

async function updateExpense(
    id: string,
    payload: UpdateExpensePayload
): Promise<ExpenseDto> {
    const existing = await prisma.expense.findUnique({ where: { id } });
    if (!existing) {
        throw new NotFoundError('Expense not found');
    }
    assertEditableExpense(existing);

    const data: Prisma.ExpenseUpdateInput = {
        ...(payload.description !== undefined && {
            description: payload.description,
        }),
        ...(payload.amount !== undefined && {
            amount: PaymentUtils.toMinorUnit(payload.amount),
        }),
        ...(payload.currency !== undefined && { currency: payload.currency }),
        ...(payload.category !== undefined && { category: payload.category }),
        ...(payload.expenseDate !== undefined && {
            expenseDate: startOfUtcDay(payload.expenseDate),
        }),
    };

    const expense = await prisma.expense.update({
        where: { id },
        data,
        include: expenseInclude,
    });

    return toExpenseDto(expense);
}

async function deleteExpense(id: string): Promise<string> {
    const existing = await prisma.expense.findUnique({ where: { id } });
    if (!existing) {
        throw new NotFoundError('Expense not found');
    }
    assertEditableExpense(existing);

    await prisma.expense.delete({ where: { id } });
    return id;
}

async function listExpenses(query: AnalysisQuery): Promise<ExpenseDto[]> {
    const period = resolvePeriod(query);
    return findExpensesInPeriod(period.start, period.endExclusive);
}

export default {
    resolvePeriod,
    getOverview,
    createExpense,
    updateExpense,
    deleteExpense,
    listExpenses,
};
