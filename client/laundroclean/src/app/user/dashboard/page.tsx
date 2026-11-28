"use client";

import { DashboardServices } from "src/components/ui/flexboxes/ServicesFlexbox";
import styles from "./dashboard.module.css";
import { mapCurrencySymbol, mapPricingType } from "src/types/laundrocleanServices/laundroservices";
import ActiveOrder from "src/components/ui/flexboxes/ActiveOrder";
import PromoCard from "src/components/ui/flexboxes/PromoCard";
import { useServices } from "src/hooks/laundroCleanServices/useServices";
import { useGetClientbookings } from "src/hooks/booking/useBooking";
import { usePromoCodes } from "src/hooks/promoCodes/usePromoCode";
import { InlineState } from "src/components/ui/ErrorState/ErrorState";
import { transformFieldInArray } from "src/utils/mapData";
import { BookingDto } from "src/types/booking/booking.dto";
import { ACTIVE_STATUS, mapDeliveryType } from "src/types/booking/bookingStatus";

export default function ClientDashboard() {
    const servicesQuery = useServices({
        params: {
            page: 1,
            limit: 10,
            includeDeleted: 'false'
        }
    });
    const services = servicesQuery.data?.data ?? [];

    const bookingsQuery = useGetClientbookings({});
    const bookingDetails = Array.isArray(bookingsQuery.data?.data)
        ? bookingsQuery.data.data
        : [];

    const mappedCurrency = transformFieldInArray(bookingDetails, "currency", mapCurrencySymbol);
    const mappedDelivery: BookingDto[] = transformFieldInArray(
        mappedCurrency,
        "deliveryType",
        mapDeliveryType
    );
    const activeOrdersData = mappedDelivery.filter((booking) =>
        ACTIVE_STATUS.includes(booking.status)
    );

    const promosQuery = usePromoCodes();
    const promoCodes = Array.isArray(promosQuery.data?.data)
        ? promosQuery.data.data
        : [];
    const now = new Date();
    const activePromos = promoCodes.filter((promo) => {
        const expiresAt = new Date(promo.expiresAt);
        const startsAt = promo.startsAt ? new Date(promo.startsAt) : undefined;

        return promo.isActive
            && !promo.deletedAt
            && expiresAt > now
            && (!startsAt || startsAt <= now)
            && (promo.usageLimit === undefined || (promo.timesUsed ?? 0) < promo.usageLimit);
    });

    return (
        <div className={styles.clientdashboardcontainer}>
            <section aria-describedby="laundrocleanservices display" className={styles.servicesdisplaysection}>
                <span className={styles.displaytext}><b> <i>Here&apos;s</i> our Laundry Services.</b></span>
                <span className={styles.servicesdisplaybox}>
                    {servicesQuery.isLoading ? (
                        <InlineState message="Loading services..." />
                    ) : servicesQuery.isError ? (
                        <InlineState
                            message="We couldn't load services."
                            onRetry={() => void servicesQuery.refetch()}
                        />
                    ) : services.length !== 0 ? (
                        services.slice(0, 8).map((service) => (
                            <DashboardServices
                                key={service.id}
                                name={service.name}
                                description={service?.description}
                                pricingType={
                                    service.prices?.[0]
                                        ? mapPricingType(service.prices?.[0]?.pricingType) : ""}
                                amount={service.prices?.[0]
                                    ? service.prices?.[0]?.amount : 0}
                                currency={service.prices?.[0]
                                    ? mapCurrencySymbol(service.prices?.[0]?.currency) : ""}
                            />
                        ))
                    ) : (
                        <span><b><i>All available services will be displayed here</i></b></span>
                    )}
                </span>
                <a href="/user/laundroclean-services#all-services" className={styles.seeallbutton}>See all</a>
            </section>
            <section className={styles.activeorderssection}>
                <span className={styles.sectionheader}><b>Active Orders</b></span>
                <section className={styles.activeordersdisplaybox}>
                    {/* Active Orders/Order status: Orders that are not yet delivered but confirmed (paid) */}
                    {bookingsQuery.isLoading ? (
                        <InlineState message="Loading your active orders..." />
                    ) : bookingsQuery.isError ? (
                        <InlineState
                            message="We couldn't load your orders."
                            onRetry={() => void bookingsQuery.refetch()}
                        />
                    ) : activeOrdersData.length !== 0 ? (
                        <ActiveOrder data={activeOrdersData} />
                    ) : (
                        <span><i>Active Orders will show here</i></span>
                    )}
                </section>
                <a href="/user/bookings" className={styles.seeallbutton}>See all</a>
            </section>
            <section className={styles.specialofferssection}>
                <span className={styles.sectionheader}> <b> Special Offer </b></span>
                <section className={styles.promocarddisplaybox}>
                    {promosQuery.isLoading ? (
                        <InlineState message="Loading offers..." />
                    ) : promosQuery.isError ? (
                        <InlineState
                            message="We couldn't load offers."
                            onRetry={() => void promosQuery.refetch()}
                        />
                    ) : activePromos.length !== 0 ? (
                        <PromoCard promos={activePromos} />
                    ) : (
                        <span><i>No active offers right now.</i></span>
                    )}
                </section>
                <a href="/user/promotions" className={styles.seeallbutton}>See all</a>
            </section>
        </div>
    )
}
