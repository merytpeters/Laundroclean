import { Router } from 'express';
import { PERMISSIONS } from '../../constants/permissions.js';
import UserAuth from '../../middlewares/auth.js';
import DashboardController from './dashboard.controller.js';

const router = Router();

router.use(UserAuth.authenticate());
router.use(UserAuth.requireCompanyUser());
router.use(UserAuth.requirePermission(PERMISSIONS.BOOKING.VIEW));

router.get('/overview', DashboardController.staffOverview);

export default router;
