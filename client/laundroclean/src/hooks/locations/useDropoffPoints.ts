import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiResponse } from "src/lib/api/requests";
import {
  activateDropOffPointByIdService,
  createDropOffPointService,
  deactivateDropOffPointByIdService,
  getDropOffPointByIdService,
  listDropOffPointsService,
  updateDropOffPointByIdService,
} from "src/services/locations/locations.service";
import { dropOffLocationKeys } from "./keys";
import { DropOffPointPayload, GetLocationListParams, GetLocationParams, UpdateDropOffPointPayload } from "src/types/location/location";
import { DropoffPointDto, DropoffPointsDto } from "src/types/location/location.dto";
import { toast } from "sonner";

type DropoffPointQuery = { id?: string; params?: GetLocationListParams | GetLocationParams; enabled?: boolean };

export const useDropoffPoints = ({ id, params, enabled = true }: DropoffPointQuery) => {
  return useQuery<ApiResponse<DropoffPointDto | DropoffPointsDto>>({
    queryKey: id ? dropOffLocationKeys.detail(id) : dropOffLocationKeys.list(params),
    queryFn: async () => {
      const res = id ? await getDropOffPointByIdService(id, params) : await listDropOffPointsService(params);
      if (!res?.success) throw new Error(res?.message || "Failed to load drop-off points");
      return res;
    },
    enabled,
  });
};

type CreateDropOffPointVariables = { payload: DropOffPointPayload };

export function useCreateDropOffPoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ payload }: CreateDropOffPointVariables) => {
      const res = await createDropOffPointService(payload);
      if (!res?.success) throw new Error(res?.message || "Failed to create drop-off point");
      return res;
    },
    onSuccess(data) {
      queryClient.invalidateQueries({ queryKey: dropOffLocationKeys.lists() });
      toast.success(data?.message || "Drop-off point created");
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to create drop-off point");
    }
  });
}

export function useUpdateDropOffPoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: UpdateDropOffPointPayload }) => {
      const res = await updateDropOffPointByIdService(id, payload);
      if (!res?.success) throw new Error(res?.message || "Failed to update drop-off point");
      return res;
    },
    onSuccess(data) {
      queryClient.invalidateQueries({ queryKey: dropOffLocationKeys.all });
      toast.success(data?.message || "Drop-off point updated");
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to update drop-off point");
    }
  });
}

export function useDeactivateDropOffPoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await deactivateDropOffPointByIdService(id);
      if (!res || (typeof res !== "string" && !res.success)) throw new Error(typeof res === "string" ? res : res?.message || "Failed to deactivate drop-off point");
      return res;
    },
    onSuccess() {
      queryClient.invalidateQueries({ queryKey: dropOffLocationKeys.all });
      toast.success("Drop-off point deactivated");
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to deactivate drop-off point");
    }
  });
}

export function useActivateDropOffPoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await activateDropOffPointByIdService(id);
      if (!res?.success) throw new Error(res?.message || "Failed to activate drop-off point");
      return res;
    },
    onSuccess(data) {
      queryClient.invalidateQueries({ queryKey: dropOffLocationKeys.all });
      toast.success(data?.message || "Drop-off point activated");
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to activate drop-off point");
    }
  });
}
