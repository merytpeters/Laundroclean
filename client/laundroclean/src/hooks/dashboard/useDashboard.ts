import { useQuery } from "@tanstack/react-query";
import { useAuth } from "src/context/AuthContext";
import { ApiResponse } from "src/lib/api/requests";
import {
    getAdminDashboardOverviewService,
    getStaffDashboardOverviewService,
} from "src/services/dashboardService/dashboard.service";
import { AdminOverviewDto, StaffOverviewDto } from "src/types/dashboard/dashboard.dto";
import { Role } from "src/types/roles/role";
import { dashboardKeys } from "./keys";

export function useAdminDashboardOverview(enabled: boolean) {
    const { authUser } = useAuth();
    const isAdmin =
        authUser?.type === "COMPANYUSER" && authUser.uiRole === Role.ADMIN;

    return useQuery<ApiResponse<AdminOverviewDto>>({
        queryKey: dashboardKeys.overview(Role.ADMIN, authUser?.id),
        queryFn: getAdminDashboardOverviewService,
        enabled: enabled && isAdmin,
    });
}

export function useStaffDashboardOverview(enabled: boolean) {
    const { authUser } = useAuth();
    const isStaff =
        authUser?.type === "COMPANYUSER" && authUser.uiRole === Role.STAFF;

    return useQuery<ApiResponse<StaffOverviewDto>>({
        queryKey: dashboardKeys.overview(Role.STAFF, authUser?.id),
        queryFn: getStaffDashboardOverviewService,
        enabled: enabled && isStaff,
    });
}
