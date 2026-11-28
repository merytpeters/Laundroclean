import { Router } from 'express';
import UserAuth from '../../middlewares/auth.js';
import DashboardController from './dashboard.controller.js';

const router = Router();

router.use(UserAuth.requireCompanyAdmin());

router.get('/overview', DashboardController.adminOverview);

export default router;
