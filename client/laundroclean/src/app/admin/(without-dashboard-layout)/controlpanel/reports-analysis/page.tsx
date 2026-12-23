"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import StatCard from "src/components/ui/flexboxes/StatCard";
import { AdminCPStatMeta } from "src/components/ui/StatMeta";
import { roleConfig } from "src/lib/company-user/role-config";
import styles from "src/app/admin/(without-dashboard-layout)/controlpanel/reports-analysis/reportsanalysis.module.css";
import RevenueChart from "src/components/ui/Charts/RevenueChart";
import { useAuth } from "src/context/AuthContext";
import { InlineState, LoadingState } from "src/components/ui/ErrorState/ErrorState";
import ErrorState from "src/components/ui/ErrorState/ErrorState";
import { useGetUsers } from "src/hooks/companyUser/useUser/useUser";
import { useGetbookings } from "src/hooks/booking/useBooking";
import {
    useAnalysisOverview,
    useCreateExpense,
    useDeleteExpense,
    useUpdateExpense,
} from "src/hooks/analysis/useAnalysis";
import {
    AnalysisExpenseDto,
    AnalysisMoneyDto,
    AnalysisOverviewDto,
    AnalysisPeriodKey,
    AnalysisQueryParams,
    CreateExpensePayload,
    ExpenseCategoryValue,
} from "src/types/analysis/analysis.dto";
import {
    CurrencyTypeValue,
    mapCurrencySymbol,
} from "src/types/laundrocleanServices/laundroservices";

const PERIOD_OPTIONS: Array<{ value: AnalysisPeriodKey; label: string }> = [
    { value: "today", label: "Today" },
    { value: "last7", label: "Last 7 days" },
    { value: "last30", label: "Last 30 days" },
    { value: "thisMonth", label: "This month" },
    { value: "previousMonth", label: "Previous month" },
    { value: "custom", label: "Custom range" },
];

const EXPENSE_CATEGORIES: Array<{
    value: ExpenseCategoryValue;
    label: string;
}> = [
    { value: "UTILITIES", label: "Utilities" },
    { value: "SUPPLIES", label: "Supplies" },
    { value: "MAINTENANCE", label: "Maintenance" },
    { value: "TRANSPORT", label: "Transport" },
    { value: "DELIVERY", label: "Delivery" },
    { value: "STAFF", label: "Staff" },
    { value: "RENT", label: "Rent" },
    { value: "OTHER", label: "Other" },
];

type ExpenseFormState = {
    description: string;
    amount: string;
    category: ExpenseCategoryValue;
    expenseDate: string;
};

function todayIso(): string {
    return new Date().toISOString().slice(0, 10);
}

function emptyExpenseForm(): ExpenseFormState {
    return {
        description: "",
        amount: "",
        category: "OTHER",
        expenseDate: todayIso(),
    };
}

function currencySymbolFor(currency: string): string {
    try {
        return mapCurrencySymbol(currency);
    } catch {
        return "";
    }
}

function formatMoney(amount: number, symbol: string): string {
    return `${symbol}${Number(amount).toLocaleString("en-NG", {
        maximumFractionDigits: 2,
    })}`;
}

function moneyFor(
    list: AnalysisMoneyDto[],
    currency: CurrencyTypeValue
): AnalysisMoneyDto {
    return (
        list.find((entry) => entry.currency === currency) ?? {
            currency,
            amountMinor: 0,
            amount: 0,
        }
    );
}

function formatPercent(value: number | null): string {
    if (value === null || Number.isNaN(value)) {
        return "No previous period data";
    }
    return `${value > 0 ? "+" : ""}${value.toFixed(2)}% vs previous period`;
}

function categoryLabel(category: ExpenseCategoryValue): string {
    return (
        EXPENSE_CATEGORIES.find((entry) => entry.value === category)?.label ??
        "Other"
    );
}

export default function ControlPanel() {
    const { authUser, isLoading, refetch, isError } = useAuth();

    const [period, setPeriod] = useState<AnalysisPeriodKey>("last30");
    const [customStart, setCustomStart] = useState<string>(todayIso);
    const [customEnd, setCustomEnd] = useState<string>(todayIso);

    const [expenseForm, setExpenseForm] =
        useState<ExpenseFormState>(emptyExpenseForm);
    const [editingExpenseId, setEditingExpenseId] = useState<string | null>(
        null
    );

    const isAdmin =
        authUser?.type === "COMPANYUSER" && authUser.uiRole === "ADMIN";

    const customRangeInvalid =
        period === "custom" &&
        (!customStart || !customEnd || customStart > customEnd);

    const query = useMemo<AnalysisQueryParams>(() => {
        if (period === "custom") {
            return {
                period,
                startDate: customStart,
                endDate: customEnd,
            };
        }
        return { period };
    }, [period, customStart, customEnd]);

    const analysisQuery = useAnalysisOverview(
        query,
        Boolean(isAdmin) && !customRangeInvalid
    );

    const createExpense = useCreateExpense();
    const updateExpense = useUpdateExpense();
    const deleteExpense = useDeleteExpense();

    const { data: usersData } = useGetUsers({});
    const { data: bookingData } = useGetbookings({});

    const allUsers = usersData?.data;
    const allBooking = Array.isArray(bookingData?.data) ? bookingData.data : [];

    const overview: AnalysisOverviewDto | undefined =
        analysisQuery.data?.data ?? undefined;

    const primaryCurrency: CurrencyTypeValue =
        overview?.financial.grossRevenue.find(
            (entry) => entry.currency === "NAIRA"
        )?.currency ??
        overview?.financial.grossRevenue[0]?.currency ??
        "NAIRA";
    const currencySymbol = currencySymbolFor(primaryCurrency);

    const gross = overview
        ? moneyFor(overview.financial.grossRevenue, primaryCurrency)
        : null;

    const stats = {
        totalRevenue: gross ? formatMoney(gross.amount, currencySymbol) : "—",
        totalStaff: allUsers?.filter((user) => user.user.type === "COMPANYUSER")
            .length,
        totalUsers: allUsers?.filter((user) => user.user).length,
        totalFulfilledBookings: allBooking.filter(
            (booking) =>
                booking.status === "CUSTOMER_PICKED_UP_FROM_POINT" ||
                booking.status === "COMPLETED" ||
                booking.status === "DELIVERED"
        ).length,
    };

    const isSavingExpense =
        createExpense.isPending || updateExpense.isPending;

    if (isLoading) {
        return <LoadingState />;
    }

    if (isError) {
        return (
            <ErrorState
                message="Failed to load your profile."
                onRetry={refetch}
            />
        );
    }

    if (!authUser || authUser.type !== "COMPANYUSER" || authUser.uiRole !== "ADMIN") {
        return null;
    }

    const config = roleConfig[authUser.uiRole];

    const resetExpenseForm = () => {
        setExpenseForm(emptyExpenseForm());
        setEditingExpenseId(null);
    };

    const handleEditExpense = (expense: AnalysisExpenseDto) => {
        setEditingExpenseId(expense.id);
        setExpenseForm({
            description: expense.description,
            amount: String(expense.amount),
            category: expense.category,
            expenseDate: expense.expenseDate,
        });
    };

    const handleDeleteExpense = (expense: AnalysisExpenseDto) => {
        if (!window.confirm(`Delete "${expense.description}"?`)) {
            return;
        }
        deleteExpense.mutate(expense.id, {
            onSuccess: () => {
                if (editingExpenseId === expense.id) {
                    resetExpenseForm();
                }
            },
        });
    };

    const handleExpenseSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const description = expenseForm.description.trim();
        const amount = Number(expenseForm.amount);

        if (!description) {
            toast.error("Enter an expense description");
            return;
        }

        if (!Number.isFinite(amount) || amount <= 0) {
            toast.error("Enter a valid expense amount");
            return;
        }

        if (!expenseForm.expenseDate) {
            toast.error("Choose an expense date");
            return;
        }

        const payload: CreateExpensePayload = {
            description,
            amount,
            currency: primaryCurrency,
            category: expenseForm.category,
            expenseDate: expenseForm.expenseDate,
        };

        if (editingExpenseId) {
            updateExpense.mutate(
                { id: editingExpenseId, payload },
                { onSuccess: resetExpenseForm }
            );
            return;
        }

        createExpense.mutate(payload, { onSuccess: resetExpenseForm });
    };

    const methodBreakdown =
        overview?.revenueByMethod.filter(
            (entry) => entry.currency === primaryCurrency
        ) ?? [];
    const serviceBreakdown =
        overview?.revenueByService.filter(
            (entry) => entry.currency === primaryCurrency
        ) ?? [];
    const expenseBreakdown =
        overview?.expenseBreakdown.filter(
            (entry) => entry.currency === primaryCurrency
        ) ?? [];

    return (
        <div className={styles.cpoverviewcontainer}>
            <section aria-label="CP Analysis Card" className={styles.statcardbox}>
                {config.AdminCPStatCards?.map((card) => {
                    const meta =
                        AdminCPStatMeta[
                            card.key as keyof typeof AdminCPStatMeta
                        ];

                    return (
                        <StatCard
                            key={card.key}
                            header={card.title}
                            text={meta?.text}
                            icon={meta?.icon}
                            unit={meta?.unit}
                            iconColor={meta?.iconColor}
                            value={stats[card.key as keyof typeof stats]}
                        />
                    );
                })}
            </section>

            <section className={styles.analysisSection}>
                <div className={styles.analysisHeader}>
                    <div>
                        <h3>Reports &amp; Analysis</h3>
                        <p className={styles.muted}>
                            Revenue, expenses and profitability for the
                            selected period.
                        </p>
                    </div>

                    <div className={styles.filterRow}>
                        <label htmlFor="analysis-period">Period</label>
                        <select
                            id="analysis-period"
                            value={period}
                            onChange={(event) =>
                                setPeriod(
                                    event.target.value as AnalysisPeriodKey
                                )
                            }
                        >
                            {PERIOD_OPTIONS.map((option) => (
                                <option
                                    key={option.value}
                                    value={option.value}
                                >
                                    {option.label}
                                </option>
                            ))}
                        </select>

                        {period === "custom" && (
                            <>
                                <label htmlFor="analysis-start">From</label>
                                <input
                                    id="analysis-start"
                                    type="date"
                                    value={customStart}
                                    onChange={(event) =>
                                        setCustomStart(event.target.value)
                                    }
                                />
                                <label htmlFor="analysis-end">To</label>
                                <input
                                    id="analysis-end"
                                    type="date"
                                    value={customEnd}
                                    onChange={(event) =>
                                        setCustomEnd(event.target.value)
                                    }
                                />
                            </>
                        )}
                    </div>
                </div>

                {customRangeInvalid && (
                    <p className={styles.formError}>
                        Choose a valid custom range where the start date is on
                        or before the end date.
                    </p>
                )}

                {analysisQuery.isLoading && (
                    <InlineState message="Loading analysis data..." />
                )}

                {analysisQuery.isError && (
                    <InlineState
                        message="Failed to load analysis data."
                        onRetry={() => analysisQuery.refetch()}
                    />
                )}

                {overview && (
                    <>
                        <p className={styles.compareNote}>
                            {formatPercent(
                                overview.comparison.grossRevenueChangePercent
                            )}
                        </p>

                        <div className={styles.summaryGrid}>
                            <div className={styles.summaryCard}>
                                <span className={styles.summaryLabel}>
                                    Gross Revenue
                                </span>
                                <strong className={styles.summaryValue}>
                                    {formatMoney(
                                        moneyFor(
                                            overview.financial.grossRevenue,
                                            primaryCurrency
                                        ).amount,
                                        currencySymbol
                                    )}
                                </strong>
                                <span className={styles.muted}>
                                    {
                                        overview.financial
                                            .totalTransactions
                                    }{" "}
                                    successful transactions
                                </span>
                            </div>
                            <div className={styles.summaryCard}>
                                <span className={styles.summaryLabel}>
                                    Net Revenue
                                </span>
                                <strong className={styles.summaryValue}>
                                    {formatMoney(
                                        moneyFor(
                                            overview.financial.netRevenue,
                                            primaryCurrency
                                        ).amount,
                                        currencySymbol
                                    )}
                                </strong>
                                <span className={styles.muted}>
                                    {formatMoney(
                                        moneyFor(
                                            overview.financial.refunds,
                                            primaryCurrency
                                        ).amount,
                                        currencySymbol
                                    )}{" "}
                                    refunded
                                </span>
                            </div>
                            <div className={styles.summaryCard}>
                                <span className={styles.summaryLabel}>
                                    Service Revenue
                                </span>
                                <strong className={styles.summaryValue}>
                                    {formatMoney(
                                        moneyFor(
                                            overview.financial.serviceRevenue,
                                            primaryCurrency
                                        ).amount,
                                        currencySymbol
                                    )}
                                </strong>
                                <span className={styles.muted}>
                                    Excludes pickup delivery fees
                                </span>
                            </div>
                            <div className={styles.summaryCard}>
                                <span className={styles.summaryLabel}>
                                    Delivery Fees Collected
                                </span>
                                <strong className={styles.summaryValue}>
                                    {formatMoney(
                                        moneyFor(
                                            overview.financial
                                                .deliveryFeesCollected,
                                            primaryCurrency
                                        ).amount,
                                        currencySymbol
                                    )}
                                </strong>
                                <span className={styles.muted}>
                                    Pickup pass-through
                                </span>
                            </div>
                            <div className={styles.summaryCard}>
                                <span className={styles.summaryLabel}>
                                    Recorded Expenses
                                </span>
                                <strong className={styles.summaryValue}>
                                    {formatMoney(
                                        moneyFor(
                                            overview.financial.expenses,
                                            primaryCurrency
                                        ).amount,
                                        currencySymbol
                                    )}
                                </strong>
                                <span className={styles.muted}>
                                    Includes generated DELIVERY expenses
                                </span>
                            </div>
                            <div className={styles.summaryCard}>
                                <span className={styles.summaryLabel}>
                                    Net Profit
                                </span>
                                <strong className={styles.summaryValue}>
                                    {formatMoney(
                                        moneyFor(
                                            overview.financial.netProfit,
                                            primaryCurrency
                                        ).amount,
                                        currencySymbol
                                    )}
                                </strong>
                                <span className={styles.muted}>
                                    Net revenue minus recorded expenses
                                </span>
                            </div>
                            <div className={styles.summaryCard}>
                                <span className={styles.summaryLabel}>
                                    Outstanding Payments
                                </span>
                                <strong className={styles.summaryValue}>
                                    {formatMoney(
                                        moneyFor(
                                            overview.financial
                                                .outstandingPayments,
                                            primaryCurrency
                                        ).amount,
                                        currencySymbol
                                    )}
                                </strong>
                                <span className={styles.muted}>
                                    Current snapshot, not period-filtered
                                </span>
                            </div>
                        </div>

                        <section className={styles.insights}>
                            <span>
                                <RevenueChart
                                    data={overview.revenueOverTime.filter(
                                        (point) =>
                                            point.currency === primaryCurrency
                                    )}
                                />
                            </span>
                        </section>

                        <div className={styles.breakdownGrid}>
                            <div className={styles.breakdownCard}>
                                <h4>Revenue by payment method</h4>
                                {methodBreakdown.length === 0 ? (
                                    <p className={styles.breakdownEmpty}>
                                        No payments recorded for this period.
                                    </p>
                                ) : (
                                    <ul className={styles.breakdownList}>
                                        {methodBreakdown.map((entry) => (
                                            <li
                                                key={entry.method}
                                                className={styles.breakdownRow}
                                            >
                                                <span>{entry.label}</span>
                                                <span>
                                                    {formatMoney(
                                                        entry.amount,
                                                        currencySymbol
                                                    )}
                                                    <small className={styles.muted}>
                                                        {" "}
                                                        · {entry.transactions}{" "}
                                                        txns
                                                    </small>
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>

                            <div className={styles.breakdownCard}>
                                <h4>Service revenue (excludes delivery)</h4>
                                {serviceBreakdown.length === 0 ? (
                                    <p className={styles.breakdownEmpty}>
                                        No service revenue for this period.
                                    </p>
                                ) : (
                                    <ul className={styles.breakdownList}>
                                        {serviceBreakdown.map((entry) => (
                                            <li
                                                key={entry.serviceId}
                                                className={styles.breakdownRow}
                                            >
                                                <span>{entry.serviceName}</span>
                                                <span>
                                                    {formatMoney(
                                                        entry.amount,
                                                        currencySymbol
                                                    )}
                                                    <small className={styles.muted}>
                                                        {" "}
                                                        · {entry.bookings}{" "}
                                                        bookings
                                                    </small>
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>

                            <div className={styles.breakdownCard}>
                                <h4>Expenses by category</h4>
                                {expenseBreakdown.length === 0 ? (
                                    <p className={styles.breakdownEmpty}>
                                        No expenses recorded for this period.
                                    </p>
                                ) : (
                                    <ul className={styles.breakdownList}>
                                        {expenseBreakdown.map((entry) => (
                                            <li
                                                key={entry.category}
                                                className={styles.breakdownRow}
                                            >
                                                <span>
                                                    {categoryLabel(
                                                        entry.category
                                                    )}
                                                </span>
                                                <span>
                                                    {formatMoney(
                                                        entry.amount,
                                                        currencySymbol
                                                    )}
                                                    <small className={styles.muted}>
                                                        {" "}
                                                        · {entry.count}{" "}
                                                        records
                                                    </small>
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>

                        <section className={styles.expensesSection}>
                            <div className={styles.analysisHeader}>
                                <div>
                                    <h4>Expenses</h4>
                                    <p className={styles.muted}>
                                        Only admins can add, edit or delete
                                        expenses.
                                    </p>
                                </div>
                            </div>

                            <form
                                className={styles.expenseForm}
                                onSubmit={handleExpenseSubmit}
                            >
                                <div className={styles.formGrid}>
                                    <span className={styles.formGroup}>
                                        <label htmlFor="expense-description">
                                            Description
                                        </label>
                                        <input
                                            id="expense-description"
                                            type="text"
                                            value={expenseForm.description}
                                            onChange={(event) =>
                                                setExpenseForm((current) => ({
                                                    ...current,
                                                    description:
                                                        event.target.value,
                                                }))
                                            }
                                        />
                                    </span>

                                    <span className={styles.formGroup}>
                                        <label htmlFor="expense-amount">
                                            Amount ({currencySymbol})
                                        </label>
                                        <input
                                            id="expense-amount"
                                            type="number"
                                            min="0.01"
                                            step="0.01"
                                            value={expenseForm.amount}
                                            onChange={(event) =>
                                                setExpenseForm((current) => ({
                                                    ...current,
                                                    amount: event.target.value,
                                                }))
                                            }
                                        />
                                    </span>

                                    <span className={styles.formGroup}>
                                        <label htmlFor="expense-category">
                                            Category
                                        </label>
                                        <select
                                            id="expense-category"
                                            value={expenseForm.category}
                                            onChange={(event) =>
                                                setExpenseForm((current) => ({
                                                    ...current,
                                                    category:
                                                        event.target
                                                            .value as ExpenseCategoryValue,
                                                }))
                                            }
                                        >
                                            {EXPENSE_CATEGORIES.map(
                                                (category) => (
                                                    <option
                                                        key={category.value}
                                                        value={category.value}
                                                    >
                                                        {category.label}
                                                    </option>
                                                )
                                            )}
                                        </select>
                                    </span>

                                    <span className={styles.formGroup}>
                                        <label htmlFor="expense-date">
                                            Expense date
                                        </label>
                                        <input
                                            id="expense-date"
                                            type="date"
                                            value={expenseForm.expenseDate}
                                            onChange={(event) =>
                                                setExpenseForm((current) => ({
                                                    ...current,
                                                    expenseDate:
                                                        event.target.value,
                                                }))
                                            }
                                        />
                                    </span>
                                </div>

                                <div className={styles.expenseFormActions}>
                                    <button
                                        type="submit"
                                        className={styles.primaryAction}
                                        disabled={isSavingExpense}
                                    >
                                        {editingExpenseId
                                            ? "Save changes"
                                            : "Add expense"}
                                    </button>

                                    {editingExpenseId && (
                                        <button
                                            type="button"
                                            className={styles.secondaryAction}
                                            onClick={resetExpenseForm}
                                        >
                                            Cancel edit
                                        </button>
                                    )}
                                </div>
                            </form>

                            {overview.expenses.length === 0 ? (
                                <p className={styles.breakdownEmpty}>
                                    No expenses recorded for this period.
                                </p>
                            ) : (
                                <div className={styles.expenseTableWrap}>
                                    <table className={styles.expenseTable}>
                                        <thead>
                                            <tr>
                                                <th>Date</th>
                                                <th>Description</th>
                                                <th>Category</th>
                                                <th>Amount</th>
                                                <th>Added by</th>
                                                <th aria-label="Actions" />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {overview.expenses.map(
                                                (expense) => (
                                                    <tr key={expense.id}>
                                                        <td>
                                                            {
                                                                expense.expenseDate
                                                            }
                                                        </td>
                                                        <td>
                                                            {
                                                                expense.description
                                                            }
                                                        </td>
                                                        <td>
                                                            {categoryLabel(
                                                                expense.category
                                                            )}
                                                        </td>
                                                        <td>
                                                            {formatMoney(
                                                                expense.amount,
                                                                currencySymbolFor(
                                                                    expense.currency
                                                                )
                                                            )}
                                                        </td>
                                                        <td>
                                                            {expense.createdBy
                                                                .firstName ||
                                                            expense.createdBy
                                                                .lastName
                                                                ? `${expense.createdBy.firstName ?? ""} ${expense.createdBy.lastName ?? ""}`.trim()
                                                                : expense
                                                                      .createdBy
                                                                      .email}
                                                        </td>
                                                        <td
                                                            className={
                                                                styles.expenseActions
                                                            }
                                                        >
                                                            <button
                                                                type="button"
                                                                className={
                                                                    styles.smallBtn
                                                                }
                                                                onClick={() =>
                                                                    handleEditExpense(
                                                                        expense
                                                                    )
                                                                }
                                                            >
                                                                Edit
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={
                                                                    styles.smallBtnDanger
                                                                }
                                                                onClick={() =>
                                                                    handleDeleteExpense(
                                                                        expense
                                                                    )
                                                                }
                                                                disabled={
                                                                    deleteExpense.isPending
                                                                }
                                                            >
                                                                Delete
                                                            </button>
                                                        </td>
                                                    </tr>
                                                )
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    </>
                )}
            </section>
        </div>
    );
}
