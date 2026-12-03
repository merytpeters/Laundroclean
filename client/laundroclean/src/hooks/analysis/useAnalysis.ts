import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "src/context/AuthContext";
import { ApiResponse } from "src/lib/api/requests";
import {
    createAnalysisExpenseService,
    deleteAnalysisExpenseService,
    getAnalysisOverviewService,
    updateAnalysisExpenseService,
} from "src/services/adminAnalysisService/analysis.service";
import {
    AnalysisOverviewDto,
    AnalysisQueryParams,
    CreateExpensePayload,
    UpdateExpensePayload,
} from "src/types/analysis/analysis.dto";
import { Role } from "src/types/roles/role";
import { analysisKeys } from "./keys";

type UpdateExpenseVariables = {
    id: string;
    payload: UpdateExpensePayload;
};

export function useAnalysisOverview(
    params: AnalysisQueryParams,
    enabled: boolean
) {
    const { authUser } = useAuth();
    const isAdmin =
        authUser?.type === "COMPANYUSER" && authUser.uiRole === Role.ADMIN;

    return useQuery<ApiResponse<AnalysisOverviewDto>>({
        queryKey: analysisKeys.overview(params),
        queryFn: () => getAnalysisOverviewService(params),
        enabled: enabled && isAdmin,
        staleTime: 30_000,
    });
}

export function useCreateExpense() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (payload: CreateExpensePayload) =>
            createAnalysisExpenseService(payload),
        onSuccess(data) {
            queryClient.invalidateQueries({ queryKey: analysisKeys.all });
            toast.success(data.message ?? "Expense created");
        },
        onError(error: Error) {
            toast.error(error.message || "Could not create expense");
        },
    });
}

export function useUpdateExpense() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ id, payload }: UpdateExpenseVariables) =>
            updateAnalysisExpenseService(id, payload),
        onSuccess(data) {
            queryClient.invalidateQueries({ queryKey: analysisKeys.all });
            toast.success(data.message ?? "Expense updated");
        },
        onError(error: Error) {
            toast.error(error.message || "Could not update expense");
        },
    });
}

export function useDeleteExpense() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => deleteAnalysisExpenseService(id),
        onSuccess(data) {
            queryClient.invalidateQueries({ queryKey: analysisKeys.all });
            toast.success(data.message ?? "Expense deleted");
        },
        onError(error: Error) {
            toast.error(error.message || "Could not delete expense");
        },
    });
}
