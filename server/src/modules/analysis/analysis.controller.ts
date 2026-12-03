import asyncHandler from '../../utils/asyncHandler.js';
import AnalysisService from './analysis.service.js';
import type {
    AnalysisOverviewResponse,
    AnalysisQuery,
    ExpenseDto,
} from './analysis.types.js';
import type {
    CreateExpenseSchema,
    UpdateExpenseSchema,
} from '../../validation/analysis/analysis.validation.js';

const getOverview = asyncHandler<AnalysisOverviewResponse>(async (req, res) => {
    const query = req.query as unknown as AnalysisQuery;
    const overview = await AnalysisService.getOverview(query);

    return res.status(200).json({
        success: true,
        data: overview,
        message: 'Analysis overview retrieved successfully',
    });
});

const listExpenses = asyncHandler<ExpenseDto[]>(async (req, res) => {
    const query = req.query as unknown as AnalysisQuery;
    const expenses = await AnalysisService.listExpenses(query);

    return res.status(200).json({
        success: true,
        data: expenses,
        message: 'Expenses retrieved successfully',
    });
});

const createExpense = asyncHandler<ExpenseDto>(async (req, res) => {
    const userId = req.user?.id;
    if (!userId) {
        return res.status(401).json({
            success: false,
            message: 'Not authenticated',
        });
    }

    const payload = req.body as CreateExpenseSchema;
    const expense = await AnalysisService.createExpense(payload, userId);

    return res.status(201).json({
        success: true,
        data: expense,
        message: 'Expense created successfully',
    });
});

const updateExpense = asyncHandler<ExpenseDto>(async (req, res) => {
    const { id } = req.params as { id: string };
    const payload = req.body as UpdateExpenseSchema;
    const expense = await AnalysisService.updateExpense(id, payload);

    return res.status(200).json({
        success: true,
        data: expense,
        message: 'Expense updated successfully',
    });
});

const deleteExpense = asyncHandler<string>(async (req, res) => {
    const { id } = req.params as { id: string };
    const deletedId = await AnalysisService.deleteExpense(id);

    return res.status(200).json({
        success: true,
        data: deletedId,
        message: 'Expense deleted successfully',
    });
});

export default {
    getOverview,
    listExpenses,
    createExpense,
    updateExpense,
    deleteExpense,
};
