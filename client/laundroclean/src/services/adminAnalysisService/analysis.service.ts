import { adminApi } from "src/lib/api/adminApi";
import { ApiResponse } from "src/lib/api/requests";
import {
    AnalysisExpenseDto,
    AnalysisOverviewDto,
    AnalysisQueryParams,
    CreateExpensePayload,
    UpdateExpensePayload,
} from "src/types/analysis/analysis.dto";

export async function getAnalysisOverviewService(
    params: AnalysisQueryParams
): Promise<ApiResponse<AnalysisOverviewDto>> {
    const res = await adminApi.getAnalysisOverview(params);

    if (!res.success || !res.data) {
        throw new Error(res.message || "Failed to load analysis overview");
    }

    return res;
}

export async function listAnalysisExpensesService(
    params: AnalysisQueryParams
): Promise<ApiResponse<AnalysisExpenseDto[]>> {
    const res = await adminApi.listAnalysisExpenses(params);

    if (!res.success || !res.data) {
        throw new Error(res.message || "Failed to load expenses");
    }

    return res;
}

export async function createAnalysisExpenseService(
    payload: CreateExpensePayload
): Promise<ApiResponse<AnalysisExpenseDto>> {
    const res = await adminApi.createAnalysisExpense(payload);

    if (!res.success || !res.data) {
        throw new Error(res.message || "Failed to create expense");
    }

    return res;
}

export async function updateAnalysisExpenseService(
    id: string,
    payload: UpdateExpensePayload
): Promise<ApiResponse<AnalysisExpenseDto>> {
    const res = await adminApi.updateAnalysisExpense(id, payload);

    if (!res.success || !res.data) {
        throw new Error(res.message || "Failed to update expense");
    }

    return res;
}

export async function deleteAnalysisExpenseService(
    id: string
): Promise<ApiResponse<string>> {
    const res = await adminApi.deleteAnalysisExpense(id);

    if (!res.success || !res.data) {
        throw new Error(res.message || "Failed to delete expense");
    }

    return res;
}
