import type { Currency, ExpenseCategory } from '@prisma/client';

export const ANALYSIS_PERIOD_KEYS = [
    'today',
    'last7',
    'last30',
    'thisMonth',
    'previousMonth',
    'custom',
] as const;

export type AnalysisPeriodKey = (typeof ANALYSIS_PERIOD_KEYS)[number];

export type PaymentMethodKey =
    | 'CASH'
    | 'BANK_TRANSFER'
    | 'OPAY'
    | 'CARD'
    | 'POS'
    | 'OTHER';

export type AnalysisQuery = {
    period?: AnalysisPeriodKey;
    startDate?: string;
    endDate?: string;
};

export type MoneyAmount = {
    currency: Currency;
    amountMinor: number;
    amount: number;
};

export type AnalysisPeriod = {
    key: AnalysisPeriodKey;
    label: string;
    start: string;
    end: string;
};

export type RevenuePoint = {
    date: string;
    currency: Currency;
    grossRevenue: number;
    serviceRevenue: number;
    deliveryFeesCollected: number;
    refunds: number;
    netRevenue: number;
    expenses: number;
    netProfit: number;
};

export type RevenueMethodBreakdown = {
    method: PaymentMethodKey;
    label: string;
    currency: Currency;
    amountMinor: number;
    amount: number;
    transactions: number;
};

export type RevenueServiceBreakdown = {
    serviceId: string;
    serviceName: string;
    currency: Currency;
    amountMinor: number;
    amount: number;
    bookings: number;
};

export type ExpenseCategoryBreakdown = {
    category: ExpenseCategory;
    currency: Currency;
    amountMinor: number;
    amount: number;
    count: number;
};

export type ExpenseCreator = {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
};

export type ExpenseDto = {
    id: string;
    description: string;
    amountMinor: number;
    amount: number;
    currency: Currency;
    category: ExpenseCategory;
    expenseDate: string;
    createdBy: ExpenseCreator;
    createdAt: string;
    updatedAt: string;
};

export type BookingAnalytics = {
    total: number;
    completed: number;
    cancelled: number;
    pendingOrInProgress: number;
    averageValue: MoneyAmount[];
    mostRequestedServices: {
        serviceId: string;
        serviceName: string;
        count: number;
    }[];
};

export type ExpenseAnalytics = {
    total: MoneyAmount[];
    byCategory: ExpenseCategoryBreakdown[];
    records: ExpenseDto[];
};

export type FinancialAnalytics = {
    grossRevenue: MoneyAmount[];
    serviceRevenue: MoneyAmount[];
    deliveryFeesCollected: MoneyAmount[];
    refunds: MoneyAmount[];
    netRevenue: MoneyAmount[];
    expenses: MoneyAmount[];
    netProfit: MoneyAmount[];
    outstandingPayments: MoneyAmount[];
    totalTransactions: number;
    refundTrackingAvailable: true;
};

export type RevenueComparison = {
    currency: Currency;
    previousPeriod: AnalysisPeriod;
    previousGrossRevenue: number;
    previousNetRevenue: number;
    grossRevenueChangePercent: number | null;
    netRevenueChangePercent: number | null;
};

export type AnalysisOverviewResponse = {
    period: AnalysisPeriod;
    comparison: RevenueComparison;
    financial: FinancialAnalytics;
    revenueOverTime: RevenuePoint[];
    revenueByMethod: RevenueMethodBreakdown[];
    revenueByService: RevenueServiceBreakdown[];
    bookings: BookingAnalytics;
    expenseBreakdown: ExpenseCategoryBreakdown[];
    expenses: ExpenseDto[];
    notes: {
        revenue: string;
        refunds: string;
        outstanding: string;
        profit: string;
    };
};

export type ResolvedAnalysisPeriod = {
    key: AnalysisPeriodKey;
    label: string;
    start: Date;
    endExclusive: Date;
};

export type CreateExpensePayload = {
    description: string;
    amount: number;
    currency: Currency;
    category: ExpenseCategory;
    expenseDate: Date;
};

export type UpdateExpensePayload = {
    description?: string | undefined;
    amount?: number | undefined;
    currency?: Currency | undefined;
    category?: ExpenseCategory | undefined;
    expenseDate?: Date | undefined;
};
