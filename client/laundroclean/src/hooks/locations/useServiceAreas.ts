import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiResponse } from "src/lib/api/requests";
import {
  activateServiceAreaByIdService,
  createServiceAreaService,
  deactivateServiceAreaByIdService,
  getServiceAreaByIdService,
  listServiceAreasService,
  resolveServiceAreaService,
  updateServiceAreaByIdService,
} from "src/services/locations/locations.service";
import { GetLocationListParams, GetLocationParams, ResolveServiceAreaPayload, ServiceAreaPayload, UpdateServiceAreaPayload } from "src/types/location/location";
import { ServiceAreaDto, ServiceAreasDto } from "src/types/location/location.dto";
import { serviceAreaKeys } from "./keys";
import { toast } from "sonner";

type CreateServiceAreaVariables = { payload: ServiceAreaPayload };

export function useCreateServiceArea() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ payload }: CreateServiceAreaVariables) => {
      const res = await createServiceAreaService(payload);
      if (!res?.success) throw new Error(res?.message || "Failed to create service area");
      return res;
    },
    onSuccess(data) {
      queryClient.invalidateQueries({ queryKey: serviceAreaKeys.lists() });
      toast.success(data?.message || "Service area created");
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to create service area");
    }
  });
}

type ServiceAreaQuery = { id?: string; params?: GetLocationListParams | GetLocationParams; enabled?: boolean };

export function useServiceAreas({ id, params, enabled = true }: ServiceAreaQuery) {
  return useQuery<ApiResponse<ServiceAreaDto | ServiceAreasDto>>({
    queryKey: id ? serviceAreaKeys.detail(id) : serviceAreaKeys.list(params),
    queryFn: async () => {
      const res = id ? await getServiceAreaByIdService(id, params) : await listServiceAreasService(params);
      if (!res?.success) throw new Error(res?.message || "Failed to load service areas");
      return res;
    },
    enabled,
  });
}

export function useResolveServiceArea() {
  return useMutation({
    mutationFn: async (payload: ResolveServiceAreaPayload) => {
      const res = await resolveServiceAreaService(payload);
      if (!res?.success) throw new Error(res?.message || "Failed to check service area");
      return res;
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to check service area");
    }
  });
}

export function useUpdateServiceArea() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: UpdateServiceAreaPayload }) => {
      const res = await updateServiceAreaByIdService(id, payload);
      if (!res?.success) throw new Error(res?.message || "Failed to update service area");
      return res;
    },
    onSuccess(data) {
      queryClient.invalidateQueries({ queryKey: serviceAreaKeys.all });
      toast.success(data?.message || "Service area updated");
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to update service area");
    }
  });
}

export function useDeactivateServiceArea() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await deactivateServiceAreaByIdService(id);
      if (!res || (typeof res !== "string" && !res.success)) throw new Error(typeof res === "string" ? res : res?.message || "Failed to deactivate service area");
      return res;
    },
    onSuccess() {
      queryClient.invalidateQueries({ queryKey: serviceAreaKeys.all });
      toast.success("Service area deactivated");
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to deactivate service area");
    }
  });
}

export function useActivateServiceArea() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await activateServiceAreaByIdService(id);
      if (!res?.success) throw new Error(res?.message || "Failed to activate service area");
      return res;
    },
    onSuccess(data) {
      queryClient.invalidateQueries({ queryKey: serviceAreaKeys.all });
      toast.success(data?.message || "Service area activated");
    },
    onError(error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to activate service area");
    }
  });
}
