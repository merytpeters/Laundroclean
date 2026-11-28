"use client";

import StatCard from "src/components/ui/flexboxes/StatCard";
import { AdminCPStatMeta } from "src/components/ui/StatMeta";
import { roleConfig } from "src/lib/company-user/role-config";
import styles from 'src/app/admin/(without-dashboard-layout)/controlpanel/reports-analysis/reportsanalysis.module.css';
import RevenueChart from "src/components/ui/Charts/RevenueChart";
import PromoUsageChart from "src/components/ui/Charts/PromoUsageChart";
import { useAuth } from "src/context/AuthContext";
import { LoadingState } from "src/components/ui/ErrorState/ErrorState";
import ErrorState from "src/components/ui/ErrorState/ErrorState";
import { useGetUsers } from "src/hooks/companyUser/useUser/useUser";
import { useGetbookings } from "src/hooks/booking/useBooking";

export default function ControlPanel() {
    const { authUser, isLoading, refetch, isError } = useAuth();

    const { data } = useGetUsers({});
    const allUsers = data?.data

    const { data: bookingData } = useGetbookings({});

    const allBooking = Array.isArray(bookingData?.data)
        ? bookingData.data
        : [];

    const stats = {
        totalRevenue: 0,
        totalStaff : allUsers?.filter(
            (user) => {
                return user.user.type === "COMPANYUSER"
            }
        ).length,
        
        totalUsers: allUsers?.filter(
            (user) => {
                return user.user
            }
        ).length,

        totalFulfilledBookings: allBooking.filter(
            (booking) =>
                booking.status === "CUSTOMER_PICKED_UP_FROM_POINT" || booking.status === "COMPLETED" || booking.status === "DELIVERED"
        ).length,
    }
    //console.log({ authUser, isLoading, isError });

    if (isLoading) {
        return (
            <LoadingState />
        )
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
    console.log(authUser.uiRole)
    return (
        <div className={styles.cpoverviewcontainer}>
            <section aria-label="CP Analysis Card" className={styles.statcardbox}>
                {config.AdminCPStatCards?.map((card) => {
                    const meta = AdminCPStatMeta[card.key as keyof typeof AdminCPStatMeta];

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
            <section className={styles.insights}>
                <span>
                    <RevenueChart />
                </span>
            </section>
            <section>
                <PromoUsageChart />
            </section>
            <section className={styles.recentactivities}>
                {/*<span> Recent Activities</span>*/}
            </section>
        </div>
    )
}