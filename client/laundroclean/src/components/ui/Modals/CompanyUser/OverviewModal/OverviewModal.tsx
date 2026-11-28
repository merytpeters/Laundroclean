"use client";
import StatCard from "src/components/ui/flexboxes/StatCard";
import { roleConfig } from "src/lib/company-user/role-config";
import { useCompanyUserMenu } from "src/components/layouts/CompanyUser/context/CompanyUserMenuContext";
import { statMeta } from "src/components/ui/StatMeta";
import styles from "./OverviewModal.module.css"
import ScheduleCard from "src/components/ui/flexboxes/ScheduleCard";
import { mapDeliveryType, mapBookingStatus } from "src/types/booking/bookingStatus";
import ClientInfoCard from "src/components/ui/flexboxes/ClientInfoCard";
import Button from "src/components/ui/Button/Button";
import { controlpanelbasepath } from "src/components/ui/Modals/CompanyUser/Admin/ControlPanel/ControlPanelSidebar";
import {
    useAdminDashboardOverview,
    useStaffDashboardOverview,
} from "src/hooks/dashboard/useDashboard";
import { InlineState } from "src/components/ui/ErrorState/ErrorState";
import type {
    DashboardRevenueDto,
    DashboardScheduleItemDto,
} from "src/types/dashboard/dashboard.dto";
import type { CurrencyTypeValue } from "src/types/laundrocleanServices/laundroservices";

const CURRENCY_LABELS: Record<CurrencyTypeValue, string> = {
    NAIRA: "₦",
    DOLLAR: "$",
    POUNDS: "£",
};

function formatRevenue(revenue: DashboardRevenueDto[]): string {
    if (revenue.length === 0) return "0";

    return revenue
        .map((item) => {
            const amount = item.amount.toLocaleString(undefined, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
            });
            return `${CURRENCY_LABELS[item.currency]}${amount}`;
        })
        .join(" · ");
}

function formatTime(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "UTC",
    });
}

export default function Overview() {
    const { user } = useCompanyUserMenu();
    const isAdmin = user?.uiRole === "ADMIN";
    const isStaff = user?.uiRole === "STAFF";

    const adminOverview = useAdminDashboardOverview(isAdmin);
    const staffOverview = useStaffDashboardOverview(isStaff);

    if (!user.uiRole) return null;

    if (isAdmin && adminOverview.isLoading) {
        return <InlineState message="Loading dashboard overview..." />;
    }

    if (isAdmin && adminOverview.isError) {
        return (
            <InlineState
                message="We couldn't load the dashboard overview."
                onRetry={() => void adminOverview.refetch()}
            />
        );
    }

    if (isStaff && staffOverview.isLoading) {
        return <InlineState message="Loading your assigned work..." />;
    }

    if (isStaff && staffOverview.isError) {
        return (
            <InlineState
                message="We couldn't load your assigned work."
                onRetry={() => void staffOverview.refetch()}
            />
        );
    }

    const config = roleConfig[user.uiRole];
    const adminData = isAdmin ? adminOverview.data?.data : undefined;
    const staffData = isStaff ? staffOverview.data?.data : undefined;

    const stats: Record<string, number | string> = isAdmin
        ? {
            dailyRevenue: formatRevenue(adminData?.stats.dailyRevenue ?? []),
            activeBookings: adminData?.stats.activeBookings ?? 0,
            activeClient: adminData?.stats.activeClient ?? 0,
            dailyBookings: adminData?.stats.dailyBookings ?? 0,
        }
        : {
            assignedBookings: staffData?.stats.assignedBookings ?? 0,
            assignedCustomers: staffData?.stats.assignedCustomers ?? 0,
            dailyBookings: staffData?.stats.dailyBookings ?? 0,
        };

    const mappedSchedule = (adminData?.schedule ?? staffData?.schedule ?? []).map(
        (item: DashboardScheduleItemDto) => {
            const deliveryType = mapDeliveryType(item.deliveryType);
            return {
                ...item,
                time: formatTime(item.time),
                deliveryType,
                status: mapBookingStatus(item.status, { deliveryType }),
            };
        }
    );

    const customers = (adminData?.customers ?? staffData?.customers ?? []).map(
        (customer) => ({
            id: customer.id,
            firstName: customer.firstName,
            lastName: customer.lastName,
            email: customer.email,
            isActive: customer.isActive,
        })
    );

    const clientInfoHeaderData = {
        header: config.clientInfoCardTitle,
        subheading: config.clientInfoCardMessage,
    }

    return (
        <div className={styles.overviewmodalcontainer}>
            <section aria-label="Analysis Card" className={styles.statcardbox}>
                {config.statCards?.map((card) => {
                    const meta = statMeta[card.key as keyof typeof statMeta];
                    const isRevenueCard = card.key === "dailyRevenue";

                    return (
                        <StatCard
                            key={card.key}
                            header={card.title}
                            text={isRevenueCard ? "" : meta?.text}
                            icon={meta?.icon}
                            iconColor={meta.iconColor}
                            unit={isRevenueCard ? "" : meta?.unit}
                            value={stats[card.key]}
                        />
                    );
                })}
            </section>
            {user?.uiRole === "ADMIN" && <Button text="View Reports" className={styles.viewreportbtn} href={`${controlpanelbasepath}/reports-analysis`} />}

            <section aria-label="Information Section" className={styles.infosection}>
                <ScheduleCard
                    items={mappedSchedule}
                    emptyMessage={
                        isStaff
                            ? "No bookings assigned to you today."
                            : "No bookings scheduled for today."
                    }
                />
                <ClientInfoCard
                    title={clientInfoHeaderData}
                    items={customers}
                    emptyMessage={
                        isStaff
                            ? "No customers assigned to you yet."
                            : "No customers with bookings yet."
                    }
                />
            </section>
        </div>
    );
}
