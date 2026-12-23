import type { CurrencyTypeValue } from "src/types/laundrocleanServices/laundroservices";

export type AnalysisPeriodKey =
    | "today"
    | "last7"
    | "last30"
    | "thisMonth"
    | "previousMonth"
    | "custom";

export type PaymentMethodKey =
    | "CASH"
    | "BANK_TRANSFER"
    | "OPAY"
    | "CARD"
    | "POS"
    | "OTHER";

export type ExpenseCategoryValue =
    | "UTILITIES"
    | "SUPPLIES"
    | "MAINTENANCE"
    | "TRANSPORT"
    | "DELIVERY"
    | "STAFF"
    | "RENT"
    | "OTHER";

export type AnalysisQueryParams = {
    period: AnalysisPeriodKey;
    startDate?: string;
    endDate?: string;
};

export type CreateExpensePayload = {
    description: string;
    amount: number;
    currency: CurrencyTypeValue;
    category: ExpenseCategoryValue;
    expenseDate: string;
};

export type UpdateExpensePayload = Partial<CreateExpensePayload>;

export type AnalysisMoneyDto = {
    currency: CurrencyTypeValue;
    amountMinor: number;
    amount: number;
};

export type AnalysisPeriodDto = {
    key: AnalysisPeriodKey;
    label: string;
    start: string;
    end: string;
};

export type AnalysisRevenuePointDto = {
    date: string;
    currency: CurrencyTypeValue;
    grossRevenue: number;
    serviceRevenue: number;
    deliveryFeesCollected: number;
    refunds: number;
    netRevenue: number;
    expenses: number;
    netProfit: number;
};

export type AnalysisRevenueMethodDto = {
    method: PaymentMethodKey;
    label: string;
    currency: CurrencyTypeValue;
    amountMinor: number;
    amount: number;
    transactions: number;
};

export type AnalysisRevenueServiceDto = {
    serviceId: string;
    serviceName: string;
    currency: CurrencyTypeValue;
    amountMinor: number;
    amount: number;
    bookings: number;
};

export type AnalysisExpenseCategoryDto = {
    category: ExpenseCategoryValue;
    currency: CurrencyTypeValue;
    amountMinor: number;
    amount: number;
    count: number;
};

export type AnalysisExpenseCreatorDto = {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
};

export type AnalysisExpenseDto = {
    id: string;
    description: string;
    amountMinor: number;
    amount: number;
    currency: CurrencyTypeValue;
    category: ExpenseCategoryValue;
    expenseDate: string;
    createdBy: AnalysisExpenseCreatorDto;
    createdAt: string;
    updatedAt: string;
};

export type AnalysisBookingsDto = {
    total: number;
    completed: number;
    cancelled: number;
    pendingOrInProgress: number;
    averageValue: AnalysisMoneyDto[];
    mostRequestedServices: Array<{
        serviceId: string;
        serviceName: string;
        count: number;
    }>;
};

export type AnalysisFinancialDto = {
    grossRevenue: AnalysisMoneyDto[];
    serviceRevenue: AnalysisMoneyDto[];
    deliveryFeesCollected: AnalysisMoneyDto[];
    refunds: AnalysisMoneyDto[];
    netRevenue: AnalysisMoneyDto[];
    expenses: AnalysisMoneyDto[];
    netProfit: AnalysisMoneyDto[];
    outstandingPayments: AnalysisMoneyDto[];
    totalTransactions: number;
    refundTrackingAvailable: boolean;
};

export type AnalysisComparisonDto = {
    currency: CurrencyTypeValue;
    previousPeriod: AnalysisPeriodDto;
    previousGrossRevenue: number;
    previousNetRevenue: number;
    grossRevenueChangePercent: number | null;
    netRevenueChangePercent: number | null;
};

export type AnalysisOverviewDto = {
    period: AnalysisPeriodDto;
    comparison: AnalysisComparisonDto;
    financial: AnalysisFinancialDto;
    revenueOverTime: AnalysisRevenuePointDto[];
    revenueByMethod: AnalysisRevenueMethodDto[];
    revenueByService: AnalysisRevenueServiceDto[];
    bookings: AnalysisBookingsDto;
    expenseBreakdown: AnalysisExpenseCategoryDto[];
    expenses: AnalysisExpenseDto[];
    notes: {
        revenue: string;
        refunds: string;
        outstanding: string;
        profit: string;
    };
};
