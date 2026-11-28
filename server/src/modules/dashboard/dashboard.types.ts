import type { BookingStatus, Currency, DeliveryType } from '@prisma/client';

export type DashboardRevenue = {
    currency: Currency;
    amount: number;
};

export type DashboardScheduleItem = {
    id: string;
    time: string;
    customerName: string;
    serviceType: string;
    status: BookingStatus;
    deliveryType: DeliveryType;
};

export type DashboardCustomerItem = {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
    isActive: boolean;
};

export type AdminOverviewStats = {
    dailyRevenue: DashboardRevenue[];
    activeBookings: number;
    activeClient: number;
    dailyBookings: number;
};

export type AdminOverviewResponse = {
    stats: AdminOverviewStats;
    schedule: DashboardScheduleItem[];
    customers: DashboardCustomerItem[];
};

export type StaffOverviewStats = {
    assignedBookings: number;
    assignedCustomers: number;
    dailyBookings: number;
};

export type StaffOverviewResponse = {
    stats: StaffOverviewStats;
    schedule: DashboardScheduleItem[];
    customers: DashboardCustomerItem[];
};
