"use client";

import { CompanyUserMenuContext, useCompanyUserMenu } from "src/components/layouts/CompanyUser/context/CompanyUserMenuContext";
import Overview from "src/components/ui/Modals/CompanyUser/OverviewModal/OverviewModal";
import BookingModal from "src/components/ui/Modals/CompanyUser/BookingModal/BookingModal";
import DeliveryModal from "src/components/ui/Modals/CompanyUser/DeliveryModal/DeliveryModal";
import StaffServicesModal from "src/components/ui/Modals/CompanyUser/Staff/ServicesModal/ServicesModal";
import CalendarModal from "src/components/ui/Modals/CompanyUser/CalendarModal/CalendarModal";
import PaymentModal from "src/components/ui/Modals/CompanyUser/PaymentModal/PaymentModal";
import SettingsUI from "src/components/ui/SettingsUI/settingsUI";
import styles from '../../admin/(without-dashboard-layout)/controlpanel/settings/settings.module.css';
import ErrorState, { LoadingState } from "src/components/ui/ErrorState/ErrorState";
import CompanyUserPromotionsUI from "src/components/ui/Modals/CompanyUser/Promotions/Promotions";
import { useAuth } from "src/context/AuthContext";
import { useContext } from "react";
import { useGetbookings } from "src/hooks/booking/useBooking";


export default function StaffDashboard() {
    const { activeMenu } = useCompanyUserMenu();
    const companyContext = useContext(CompanyUserMenuContext) as React.ContextType<typeof CompanyUserMenuContext> | undefined;
    const bookingId = companyContext?.bookingInfo?.bookingId;
    const { data } = useGetbookings({
        id: bookingId,
        enabled: Boolean(bookingId)
    });
    const bookingUserId = data?.data && !Array.isArray(data.data)
        ? data.data.profile?.userId
        : undefined
    
    const amount = data?.data && !Array.isArray(data.data)
        ? data.data.finalAmount
        : undefined
    
    const currency = data?.data && !Array.isArray(data.data)
        ? data.data.currency
        : undefined

    const { authUser, authProfile, isLoading, isError, refetch } = useAuth();

    if (isLoading) return <LoadingState />;
    if (isError) {
        return (
            <ErrorState
                message="Failed to load your profile."
                onRetry={refetch}
            />
        )
    }

    if (!authUser || !authProfile) {
        return (
            <ErrorState
                message="We couldn't find your profile."
                onRetry={refetch}
            />
        );
    }

    return (
        <div>
            {activeMenu === "overview" && <Overview />}
            {activeMenu === "bookings" && <BookingModal />}
            {activeMenu === "delivery" && <DeliveryModal />}
            {activeMenu === "services" && <StaffServicesModal />}
            {activeMenu === "calendar" && <CalendarModal />}
            {activeMenu === "payment" && <PaymentModal user={authUser} bookingId={bookingId} bookingUserId={bookingUserId} amount={amount} currency={currency}/>}
            {activeMenu === "promotions" && <CompanyUserPromotionsUI />}
            {
                activeMenu === "settings" &&
                (<div id="settings" style={{ margin: "1em", minHeight: "100vh", display: "flex", borderRadius: "8px", overflow: "hidden", height: "fit-content" }}>
                    <section className={styles.pageContainer}>
                        <h3>Account Settings</h3>
                        <SettingsUI user={authUser} profile={authProfile} />
                    </section>
                </div>)}

        </div>
    )
}