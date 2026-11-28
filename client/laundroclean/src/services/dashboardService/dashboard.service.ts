import { adminApi } from "src/lib/api/adminApi";
import { staffApi } from "src/lib/api/staffApi";
import { ApiResponse } from "src/lib/api/requests";
import { AdminOverviewDto, StaffOverviewDto } from "src/types/dashboard/dashboard.dto";

export async function getAdminDashboardOverviewService(): Promise<ApiResponse<AdminOverviewDto>> {
    const res = await adminApi.getDashboardOverview();

    if (!res.success || !res.data) {
        throw new Error(res.message || "Failed to load admin dashboard overview");
    }

    return res;
}

export async function getStaffDashboardOverviewService(): Promise<ApiResponse<StaffOverviewDto>> {
    const res = await staffApi.getDashboardOverview();

    if (!res.success || !res.data) {
        throw new Error(res.message || "Failed to load staff dashboard overview");
    }

    return res;
}
