"use client";

import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    Tooltip,
    Legend,
    ResponsiveContainer,
    PieChart,
    Pie,
} from "recharts";
import styles from "./RevenueChart.module.css";
import { useState } from "react";
import type { AnalysisRevenuePointDto } from "src/types/analysis/analysis.dto";
import { mapCurrencySymbol } from "src/types/laundrocleanServices/laundroservices";

interface FinancialData {
    date: string;
    grossRevenue: number;
    serviceRevenue: number;
    deliveryFeesCollected: number;
    refunds: number;
    expenses: number;
    netRevenue: number;
    netIncome: number;
}

type TimeUnit = "days" | "months" | "years";

type RevenueChartProps = {
    data: AnalysisRevenuePointDto[];
};

export default function RevenueChart({ data }: RevenueChartProps) {
    const [timeUnit, setTimeUnit] = useState<TimeUnit>("months");

    if (data.length === 0) {
        return (
            <section className={styles.revenueChartContainer}>
                <section className={styles.salesGraph}>
                    <h4>Sales Analytics</h4>
                    <p>No revenue has been recorded for this period.</p>
                </section>
            </section>
        );
    }

    const currency = data[0]?.currency ?? "NAIRA";
    let currencySymbol = "";
    try {
        currencySymbol = mapCurrencySymbol(currency);
    } catch {
        currencySymbol = "";
    }

    const formatValue = (value: number): string =>
        `${currencySymbol}${Number(value).toLocaleString("en-NG", {
            maximumFractionDigits: 2,
        })}`;

    const computedChartData: FinancialData[] = data.map((item) => ({
        date: item.date,
        grossRevenue: item.grossRevenue,
        serviceRevenue: item.serviceRevenue,
        deliveryFeesCollected: item.deliveryFeesCollected,
        refunds: item.refunds,
        netRevenue: item.netRevenue,
        expenses: item.expenses,
        netIncome: item.netProfit,
    }));

    const totals = computedChartData.reduce(
        (acc, item) => {
            acc.gross += item.grossRevenue;
            acc.sales += item.netRevenue;
            acc.income += item.netIncome;
            acc.expenses += item.expenses;
            return acc;
        },
        { gross: 0, income: 0, expenses: 0, sales: 0 }
    );

    const pieChartData = [
        { name: "Gross Paid", value: Math.max(0, totals.gross), fill: "#4CAF50" },
        { name: "Net Revenue", value: Math.max(0, totals.sales), fill: "#d3a21ad8" },
        { name: "Net Income", value: Math.max(0, totals.income), fill: "#9C27B0" },
        { name: "Expenses", value: Math.max(0, totals.expenses), fill: "#F44336" },
    ];

    const formatTimeAxis = (tickItem: string): string => {
        const date = new Date(tickItem);

        if (isNaN(date.getTime())) {
            return tickItem;
        }

        if (timeUnit === "days") {
            return date.toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
            });
        }

        if (timeUnit === "months") {
            return date.toLocaleDateString("en-GB", { month: "short" });
        }

        if (timeUnit === "years") {
            return date.getFullYear().toString();
        }
        return tickItem;
    };

    const formatTooltipLabel = (
        labelValue: React.ReactNode
    ): React.ReactNode => {
        const labelStr = String(labelValue as unknown);
        const date = new Date(labelStr);
        return isNaN(date.getTime())
            ? labelStr
            : date.toLocaleDateString("en-GB");
    };

    const handleUnitChange = (
        event: React.ChangeEvent<HTMLSelectElement>
    ): void => {
        setTimeUnit(event.target.value as TimeUnit);
    };

    return (
        <section className={styles.revenueChartContainer}>
            <section className={styles.salesGraph}>
                <div className={styles.controls}>
                    <span className={styles.timeoptions}>
                        <h4>Sales Analytics</h4>
                        <select value={timeUnit} onChange={handleUnitChange}>
                            <option value="days">Day View</option>
                            <option value="months">Month View</option>
                            <option value="years">Year View</option>
                        </select>
                    </span>
                    <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={computedChartData}>
                            <XAxis dataKey="date" tickFormatter={formatTimeAxis} />
                            <YAxis tickFormatter={(value: number) => formatValue(value)} />
                            <Tooltip
                                labelFormatter={formatTooltipLabel}
                                formatter={(value) => [
                                    formatValue(Number(value)),
                                    "Amount",
                                ]}
                            />
                            <Legend verticalAlign="top" height={36} />
                            <Line
                                type="monotone"
                                dataKey="grossRevenue"
                                name="Gross Revenue"
                                stroke="#8884d4d8"
                            />
                            <Line
                                type="monotone"
                                dataKey="serviceRevenue"
                                name="Service Revenue"
                                stroke="#36a2eb"
                            />
                            <Line
                                type="monotone"
                                dataKey="deliveryFeesCollected"
                                name="Delivery Fees"
                                stroke="#ff9f40"
                            />
                            <Line
                                type="monotone"
                                dataKey="refunds"
                                name="Refunds"
                                stroke="#ff6384"
                            />
                            <Line
                                type="monotone"
                                dataKey="netRevenue"
                                name="Net Revenue"
                                stroke="#d3a21ad8"
                            />
                            <Line
                                type="monotone"
                                dataKey="netIncome"
                                name="Net Profit"
                                stroke="#3cd31ad8"
                            />
                            <Line
                                type="monotone"
                                dataKey="expenses"
                                name="Expenses"
                                stroke="#d3361ad8"
                            />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            </section>

            <section className={styles.salesBarchart}>
                <h4>Cumulative Volume Overview</h4>
                <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                        <Pie
                            data={pieChartData}
                            dataKey="value"
                            nameKey="name"
                            cx="40%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={3}
                        />

                        <Tooltip
                            formatter={(value) => [
                                formatValue(Number(value)),
                                "Total Amount",
                            ]}
                        />

                        <Legend
                            layout="vertical"
                            align="right"
                            verticalAlign="middle"
                            wrapperStyle={{ fontSize: "10px" }}
                            formatter={(value) => {
                                const item = pieChartData.find(
                                    (entry) => entry.name === value
                                );

                                return `${value}: ${formatValue(item?.value ?? 0)}`;
                            }}
                        />
                    </PieChart>
                </ResponsiveContainer>
            </section>
        </section>
    );
}
