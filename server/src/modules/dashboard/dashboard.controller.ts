import asyncHandler from '../../utils/asyncHandler.js';
import DashboardService from './dashboard.service.js';
import type {
    AdminOverviewResponse,
    StaffOverviewResponse,
} from './dashboard.types.js';

const adminOverview = asyncHandler<AdminOverviewResponse>(async (_req, res) => {
    const overview = await DashboardService.getAdminOverview();

    return res.status(200).json({
        success: true,
        data: overview,
        message: 'Admin dashboard overview retrieved successfully',
    });
});

const staffOverview = asyncHandler<StaffOverviewResponse>(async (req, res) => {
    const staffUserId = req.user?.id;
    if (!staffUserId) {
        return res.status(401).json({
            success: false,
            message: 'Not authenticated',
        });
    }

    const overview = await DashboardService.getStaffOverview(staffUserId);

    return res.status(200).json({
        success: true,
        data: overview,
        message: 'Staff dashboard overview retrieved successfully',
    });
});

export default {
    adminOverview,
    staffOverview,
};
