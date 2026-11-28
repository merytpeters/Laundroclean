import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useAuth } from "src/context/AuthContext";
import {
    setMinimumPickupDaysService,
    adminSearchBookingService,
    adminCreateBookingService,
    adminGetBookingById,
    adminUpdateBooking,
    adminCancelBookingService,
    adminUpdateBookingStatusService,
    adminRestoreBookingService,
    adminHardDeleteBookingService,
    clientCancelBookingService,
    clientGetBookingsService,
    clientGetBookingByIdService,
    clientCreateBookingService,
    clientUpdateBookingByIdService,
    clientUpdateBookingStatusService,
    staffCreateBookingService,
    staffUpdateBooking,
    staffGetBookingById,
    staffSearchBookingService,
    staffUpdateBookingStatusService,
    getBookingSettingsService,
    clientGetBookingSettingsService
} from "src/services/bookingService/booking.service";

import { BookingPayload, BookingStatusPayload, ClientUserListBookingsQueryParam, CompanyListBookingsQueryParam, minimumPickupdaysPayload } from "src/types/booking/booking";
import { bookingKeys, bookingSettingsKeys, BookingQueryScope } from "./keys";
import { toast } from "sonner";
import { ApiResponse } from "src/lib/api/requests";
import { BookingDto, BookingSettingsDto, ListBookingsDto } from "src/types/booking/booking.dto";


type AuthUser = ReturnType<typeof useAuth>["authUser"];

function getBookingScope(authUser: AuthUser): BookingQueryScope {
    return {
        role:
            authUser?.type === "COMPANYUSER"
                ? authUser.uiRole ?? "COMPANYUSER"
                : authUser?.type,
        userId: authUser?.id,
    };
}

type CreateBookingVariable = {
    payload: BookingPayload;
}
export function useCreateBooking() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    const mutation = useMutation({
        mutationFn: async ({
            payload
        }: CreateBookingVariable) => {
            if (authUser?.type === "COMPANYUSER") {
                if (authUser.uiRole === "ADMIN") {
                    return adminCreateBookingService(payload);
                }
                return staffCreateBookingService(payload);
            }
            return clientCreateBookingService(payload);
        },

        onSuccess(data) {
            queryClient.invalidateQueries({
                queryKey: bookingKeys.all,
            });
            const messageToast = toast.success(data?.message);
            if (data.warning) {
                toast.dismiss(messageToast);
                setTimeout(() => {
                    toast.warning(data?.warning);
                }, 3000)
            }
        },

        onError(error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : 'Something went wrong'
            );
        }
    });

    return mutation
}


type MinimumPickUpDaysVariable = {
    payload: minimumPickupdaysPayload
}

export function useSetMinimumPickupDays() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    const mutation = useMutation({
        mutationFn: async ({
            payload
        }: MinimumPickUpDaysVariable) => {
            if (authUser?.type === "COMPANYUSER") {
                if (authUser.uiRole === "ADMIN") {
                    return setMinimumPickupDaysService(payload);
                }
            }
        },

        onSuccess(data) {
            queryClient.invalidateQueries({
                queryKey: bookingSettingsKeys.current(),
            });
            toast.success(data?.message)
        }
    });

    return mutation
}


export function useGetBookingSettings() {
    const { authUser } = useAuth();

    return useQuery<ApiResponse<BookingSettingsDto> | null>({
        queryKey: bookingSettingsKeys.current(),
        queryFn: () => {
            if (authUser?.type === "COMPANYUSER") {
                return getBookingSettingsService()
            }
            return clientGetBookingSettingsService();
        },
    })
}


type GetBookingsVariables = {
    id?: string;
    params?: CompanyListBookingsQueryParam;
    enabled?: boolean;
}
export function useGetbookings({
    id,
    params,
    enabled = true
}: GetBookingsVariables) {
    const { authUser } = useAuth();
    const scope = getBookingScope(authUser);

    return useQuery<ApiResponse<BookingDto | ListBookingsDto> | null>({
        queryKey: id
            ? bookingKeys.detail(id, scope)
            : bookingKeys.list(params, scope),
        queryFn: () => {
            if (authUser?.type === "COMPANYUSER") {
                if (authUser.uiRole === "ADMIN") {
                    return id ? adminGetBookingById(id) : adminSearchBookingService(params)
                }
                return id ? staffGetBookingById(id) : staffSearchBookingService(params)
            }
            return null;
        },
        enabled
    });
}


type GetClientBookingsVariables = {
    id?: string;
    params?: ClientUserListBookingsQueryParam;
    enabled?: boolean;
}

export function useGetClientbookings({
    id,
    params,
    enabled = true
}: GetClientBookingsVariables) {
    const { authUser } = useAuth();
    const scope = getBookingScope(authUser);

    return useQuery<ApiResponse<BookingDto | ListBookingsDto> | null>({
        queryKey: id
            ? bookingKeys.detail(id, scope)
            : bookingKeys.list(params, scope),
        queryFn: () =>
            id
                ? clientGetBookingByIdService(id)
                : params
                    ? clientGetBookingsService(params)
                    : clientGetBookingsService(),
        enabled
    });
}

export function useCancelBookings() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    const mutation = useMutation({
        mutationFn: async(bookingId: string) => {
            if (authUser?.type === "COMPANYUSER") {
                if (authUser?.uiRole === "ADMIN") {
                    return adminCancelBookingService(bookingId)
                }
            }
            return clientCancelBookingService(bookingId)
        },
        onSuccess(data) {
            queryClient.invalidateQueries({
                queryKey: bookingKeys.all,
            });
            const messageToast = toast.success(data?.message);
            if (data?.warning) {
                toast.dismiss(messageToast);
                setTimeout(() => {
                    toast.warning(data?.warning);
                }, 3000)
            }
        },

        onError(error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : 'Something went wrong'
            );
        }
    });
    return mutation
}

export function useHardDeleteBookings() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    const mutation = useMutation({
        mutationFn: async() => {
            if (authUser?.type === "COMPANYUSER") {
                if (authUser?.uiRole === "ADMIN") {
                    return adminHardDeleteBookingService()
                }
            }
        },
        onSuccess(data) {
            queryClient.invalidateQueries({
                queryKey: bookingKeys.all,
            });
            toast.success(data?.message);
        },

        onError(error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : 'Something went wrong'
            );
        }
    });
    return mutation
}

type BookingStatusUpdateVariable = {
    bookingId: string;
    payload: BookingStatusPayload
}

export function useUpdateBookingStatus() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    const mutation = useMutation({
        mutationFn: async ({
            bookingId,
            payload
        }: BookingStatusUpdateVariable) => {
            if (authUser?.type === "COMPANYUSER") {
                if (authUser.uiRole === "ADMIN") {
                    return adminUpdateBookingStatusService(bookingId, payload);
                }
                return staffUpdateBookingStatusService(bookingId, payload);
            }
            return clientUpdateBookingStatusService(bookingId, payload);
        },

        onSuccess(data) {
            queryClient.invalidateQueries({
                queryKey: bookingKeys.all,
            });
            const messageToast = toast.success(data?.message);
            if (data?.warning) {
                toast.dismiss(messageToast);
                setTimeout(() => {
                    toast.warning(data?.warning);
                }, 3000)
            }
        },

        onError(error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : 'Something went wrong'
            );
        }
    });

    return mutation
}

// updateBookingMutation to do