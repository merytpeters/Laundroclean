import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useAuth } from "src/context/AuthContext";
import {
    adminCreateCalendarRowService,
    adminUpdateCalendarRowByIdService,
    adminCreateTimeSlotService,
    adminUpdateTimeSlotById,
    adminListUsersCalendarService,
    adminListTimeSlotsService,
    adminGetTimeSlotById,
    adminGetCalendarRowByIdService,
    adminDeleteCalendarRowById,
    adminDeleteTimeSlotById,
    staffCreateCalendarRowService,
    staffUpdateCalendarRowByIdService,
    staffCreateTimeSlotService,
    staffUpdateTimeSlotById,
    staffListUsersCalendarService,
    staffListTimeSlotsService,
    staffGetCalendarRowByIdService,
    staffGetTimeSlotById
} from "src/services/companyUser/calendarService/calendarService";
import { CalendarRowParams, CalendarRowPayload, TimeSlotPayload, TimeSlotsParam, UpdateCalendarRowPayload, UpdateTimeSlotPayload } from "src/types/calendar/calendar";
import { timeSlotKeys, calendarRowKeys } from "./keys";
import { toast } from "sonner";
import { CalendarRowWithTimeSlotsDto, TimeSlotsDto } from "src/types/calendar/calendar.dto";
import { PERMISSIONS } from "src/types/roles/permissions";

type CreateCalendarRowVariable = {
    payload: CalendarRowPayload
}

export function useCreateCalendarRow() {
    const queryClient = useQueryClient();
    const { authUser, hasPermission } = useAuth();

    const mutation = useMutation({
        mutationFn: async ({
            payload
        }: CreateCalendarRowVariable) => {
            if (authUser?.type === "COMPANYUSER") {
                if (authUser.uiRole === "ADMIN") {
                    return adminCreateCalendarRowService(payload);
                }

                const canCreateForOthers = hasPermission(PERMISSIONS.CALENDAR.CREATE);
                const restrictedPayload = canCreateForOthers
                    ? payload
                    : {
                        ...payload,
                        userId: authUser.id,
                    };

                return staffCreateCalendarRowService(restrictedPayload);
            }
        },

        onSuccess: async(data) => {
            await Promise.all([
                queryClient.invalidateQueries({
                    queryKey: calendarRowKeys.lists()
                }),
                queryClient.invalidateQueries({
                    queryKey: timeSlotKeys.lists()
                })
            ])
            toast.success(data?.message)
        }
    });

    return mutation
}

type CalendarRowsQueryVariables = {
    id?: string;
    params?: CalendarRowParams;
    enabled?: boolean;
}

const resolveCalendarRowParams = (
    params: CalendarRowParams | undefined,
    currentUserId: string,
    canViewOthers: boolean
): CalendarRowParams => {
    if (!params?.userId) {
        return canViewOthers ? (params ?? {}) : { ...params, userId: currentUserId };
    }

    if (!canViewOthers && params.userId !== currentUserId) {
        return { ...params, userId: currentUserId };
    }

    return params;
};

export function useCalendarRows({
    id,
    params,
    enabled = true,
}: CalendarRowsQueryVariables = {}) {
    const { authUser } = useAuth();

    const permissionList = authUser?.type === "COMPANYUSER"
        ? (authUser.role?.permissions ?? [])
        : [];

    const canViewOthers = permissionList.includes("*") || permissionList.includes(PERMISSIONS.CALENDAR.VIEW);
    const normalizedParams = authUser?.type === "COMPANYUSER"
        ? resolveCalendarRowParams(params, authUser.id, authUser.uiRole === "ADMIN" || canViewOthers)
        : params;

    return useQuery<CalendarRowWithTimeSlotsDto | CalendarRowWithTimeSlotsDto[] | null>({
        queryKey: id
            ? calendarRowKeys.detail(id)
            : calendarRowKeys.list(normalizedParams),
        queryFn: () => {
            if (authUser?.type !== "COMPANYUSER") {
                return Promise.resolve(null);
            }

            if (authUser.uiRole === "ADMIN") {
                return id
                    ? adminGetCalendarRowByIdService(id)
                    : adminListUsersCalendarService(normalizedParams);
            }

            return id
                ? staffGetCalendarRowByIdService(id)
                : staffListUsersCalendarService(normalizedParams);
        },
        enabled: enabled && authUser?.type === "COMPANYUSER",
        staleTime: 30_000,
    });
}

type UpdateCalendarRowVariables = {
    calendarId: string;
    payload: UpdateCalendarRowPayload;
}

export function useUpdateCalendarRow() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    return useMutation({
        mutationFn: async ({ calendarId, payload }: UpdateCalendarRowVariables) => {
            if (authUser?.type !== "COMPANYUSER") return null;

            if (authUser.uiRole === "ADMIN") {
                return adminUpdateCalendarRowByIdService(calendarId, payload);
            }

            return staffUpdateCalendarRowByIdService(calendarId, payload);
        },
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: calendarRowKeys.lists() });
        }
    });
}

export function useDeleteCalendarRow() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    return useMutation({
        mutationFn: async (calendarId: string) => {
            if (authUser?.type !== "COMPANYUSER") return null;

            if (authUser.uiRole === "ADMIN") {
                return adminDeleteCalendarRowById(calendarId);
            }

            return null;
        },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: calendarRowKeys.lists() }),
                queryClient.invalidateQueries({ queryKey: timeSlotKeys.lists() }),
            ]);
            toast.success("Calendar row deleted");
        }
    });
}

type TimeSlotQueryVariables = {
    id?: string;
    params?: TimeSlotsParam;
    enabled?: boolean;
}

export function useTimeSlots({
    id,
    params,
    enabled = true,
}: TimeSlotQueryVariables = {}) {
    const { authUser } = useAuth();

    return useQuery<TimeSlotsDto | TimeSlotsDto[] | null>({
        queryKey: id
            ? timeSlotKeys.detail(id)
            : timeSlotKeys.list(params),
        queryFn: () => {
            if (authUser?.type !== "COMPANYUSER") {
                return Promise.resolve(null);
            }

            if (authUser.uiRole === "ADMIN") {
                return id
                    ? adminGetTimeSlotById(id)
                    : adminListTimeSlotsService(params);
            }

            return id
                ? staffGetTimeSlotById(id)
                : staffListTimeSlotsService(params);
        },
        enabled: enabled && authUser?.type === "COMPANYUSER",
        staleTime: 30_000,
    });
}

type CreateTimeSlotVariable = {
    payload: TimeSlotPayload;
}

export function useCreateTimeSlot() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    return useMutation({
        mutationFn: async ({ payload }: CreateTimeSlotVariable) => {
            if (authUser?.type !== "COMPANYUSER") return null;

            if (authUser.uiRole === "ADMIN") {
                return adminCreateTimeSlotService(payload);
            }

            return staffCreateTimeSlotService(payload);
        },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: timeSlotKeys.lists() }),
                queryClient.invalidateQueries({ queryKey: calendarRowKeys.lists() }),
            ]);
            toast.success("Timeslot created");
        }
    });
}

type UpdateTimeSlotVariables = {
    timeslotId: string;
    payload: UpdateTimeSlotPayload;
}

export function useUpdateTimeSlot() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    return useMutation({
        mutationFn: async ({ timeslotId, payload }: UpdateTimeSlotVariables) => {
            if (authUser?.type !== "COMPANYUSER") return null;

            if (authUser.uiRole === "ADMIN") {
                return adminUpdateTimeSlotById(timeslotId, payload);
            }

            return staffUpdateTimeSlotById(timeslotId, payload);
        },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: timeSlotKeys.lists() }),
                queryClient.invalidateQueries({ queryKey: calendarRowKeys.lists() }),
            ]);
            toast.success("Timeslot updated");
        }
    });
}

export function useDeleteTimeSlot() {
    const queryClient = useQueryClient();
    const { authUser } = useAuth();

    return useMutation({
        mutationFn: async (timeslotId: string) => {
            if (authUser?.type !== "COMPANYUSER") return null;

            if (authUser.uiRole === "ADMIN") {
                return adminDeleteTimeSlotById(timeslotId);
            }

            return null;
        },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: timeSlotKeys.lists() }),
                queryClient.invalidateQueries({ queryKey: calendarRowKeys.lists() }),
            ]);
            toast.success("Timeslot deleted");
        }
    });
}