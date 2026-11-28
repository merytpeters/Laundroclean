import { ClientUserListBookingsQueryParam, CompanyListBookingsQueryParam } from "src/types/booking/booking";

export type BookingQueryScope = {
    role?: string;
    userId?: string;
};

export const bookingKeys = {
    all: ["bookings"] as const,
    lists: (scope?: BookingQueryScope) => [
        "bookings",
        "list",
        scope?.role ?? "anonymous",
        scope?.userId ?? "anonymous",
    ] as const,
    list: (
        params?: ClientUserListBookingsQueryParam | CompanyListBookingsQueryParam,
        scope?: BookingQueryScope
    ) => [
        "bookings",
        "list",
        scope?.role ?? "anonymous",
        scope?.userId ?? "anonymous",
        params,
    ] as const,
    detail: (id: string, scope?: BookingQueryScope) => [
        "bookings",
        "detail",
        scope?.role ?? "anonymous",
        scope?.userId ?? "anonymous",
        id,
    ] as const,
}

export const bookingSettingsKeys = {
    all: ["booking-settings"] as const,
    current: () => [...bookingSettingsKeys.all, "current"] as const,
};
