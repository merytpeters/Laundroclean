import type { BookingStatusDto, DeliveryTypeDto } from "src/types/booking/booking.dto";
import type { CurrencyTypeValue } from "src/types/laundrocleanServices/laundroservices";

export type DashboardRevenueDto = {
    currency: CurrencyTypeValue;
    amount: number;
};

export type DashboardScheduleItemDto = {
    id: string;
    time: string;
    customerName: string;
    serviceType: string;
    status: BookingStatusDto;
    deliveryType: DeliveryTypeDto;
};

export type DashboardCustomerItemDto = {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
    isActive: boolean;
};

export type AdminOverviewStatsDto = {
    dailyRevenue: DashboardRevenueDto[];
    activeBookings: number;
    activeClient: number;
    dailyBookings: number;
};

export type AdminOverviewDto = {
    stats: AdminOverviewStatsDto;
    schedule: DashboardScheduleItemDto[];
    customers: DashboardCustomerItemDto[];
};

export type StaffOverviewStatsDto = {
    assignedBookings: number;
    assignedCustomers: number;
    dailyBookings: number;
};

export type StaffOverviewDto = {
    stats: StaffOverviewStatsDto;
    schedule: DashboardScheduleItemDto[];
    customers: DashboardCustomerItemDto[];
};
