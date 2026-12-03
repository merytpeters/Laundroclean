import { Router } from 'express';
import UserAuth from '../../middlewares/auth.js';
import validate from '../../middlewares/validate.js';
import { AnalysisValidation } from '../../validation/index.js';
import AnalysisController from './analysis.controller.js';

const router = Router();

router.use(UserAuth.requireCompanyAdmin());

router.get(
    '/overview',
    validate(AnalysisValidation.analysisQuerySchema, 'query'),
    AnalysisController.getOverview
);

router.get(
    '/expenses',
    validate(AnalysisValidation.analysisQuerySchema, 'query'),
    AnalysisController.listExpenses
);

router.post(
    '/expenses',
    validate(AnalysisValidation.createExpenseSchema, 'body'),
    AnalysisController.createExpense
);

router.patch(
    '/expenses/:id',
    validate(AnalysisValidation.expenseIdSchema, 'params'),
    validate(AnalysisValidation.updateExpenseSchema, 'body'),
    AnalysisController.updateExpense
);

router.delete(
    '/expenses/:id',
    validate(AnalysisValidation.expenseIdSchema, 'params'),
    AnalysisController.deleteExpense
);

export default router;
