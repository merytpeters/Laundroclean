import { ApiResponse } from "src/lib/api/requests";
import { locationApi } from "src/lib/api/shared/locationApi";
import { DropOffPointPayload, DropOffPointResponse, DropOffPointsResponse, GetLocationListParams, GetLocationParams, ResolveServiceAreaPayload, ResolveServiceAreaResponse, ServiceAreaPayload, ServiceAreaResponse, ServiceAreasResponse, UpdateDropOffPointPayload, UpdateServiceAreaPayload } from "src/types/location/location";

export async function createDropOffPointService(payload: DropOffPointPayload): Promise<ApiResponse<DropOffPointResponse>> {
    return locationApi.createDropOffPoint(payload);
}

export async function listDropOffPointsService(params?: GetLocationListParams): Promise<ApiResponse<DropOffPointsResponse>> {
    return locationApi.listDropOffPoints(params);
}

export async function getDropOffPointByIdService(dropoffId: string, params?: GetLocationParams): Promise<ApiResponse<DropOffPointResponse>> {
    return locationApi.getDropOffPointById(dropoffId, params);
}

export async function updateDropOffPointByIdService(dropoffId: string, payload: UpdateDropOffPointPayload): Promise<ApiResponse<DropOffPointResponse>> {
    return locationApi.updateDropOffPointById(dropoffId, payload);
}

export async function deactivateDropOffPointByIdService(dropoffId: string): Promise<ApiResponse<DropOffPointResponse | string>> {
    return locationApi.deactivateDropOffPointById(dropoffId);
}

export async function activateDropOffPointByIdService(dropoffId: string): Promise<ApiResponse<DropOffPointResponse>> {
    return locationApi.activateDropOffPointById(dropoffId);
}

export async function createServiceAreaService(payload: ServiceAreaPayload): Promise<ApiResponse<ServiceAreaResponse>> {
    return locationApi.createServiceArea(payload);
}

export async function listServiceAreasService(params?: GetLocationListParams): Promise<ApiResponse<ServiceAreasResponse>> {
    return locationApi.listServiceAreas(params);
}

export async function getServiceAreaByIdService(serviceareaId: string, params?: GetLocationParams): Promise<ApiResponse<ServiceAreaResponse>> {
    return locationApi.getServiceAreaById(serviceareaId, params);
}

export async function resolveServiceAreaService(payload: ResolveServiceAreaPayload): Promise<ApiResponse<ResolveServiceAreaResponse>> {
    return locationApi.resolveServiceArea(payload);
}

export async function updateServiceAreaByIdService(serviceareaId: string, payload: UpdateServiceAreaPayload): Promise<ApiResponse<ServiceAreaResponse>> {
    return locationApi.updateServiceAreaById(serviceareaId, payload);
}

export async function deactivateServiceAreaByIdService(serviceareaId: string): Promise<ApiResponse<ServiceAreaResponse | string>> {
    return locationApi.deactivateServiceAreaById(serviceareaId);
}

export async function activateServiceAreaByIdService(serviceareaId: string): Promise<ApiResponse<ServiceAreaResponse>> {
    return locationApi.activateServiceAreaById(serviceareaId);
}
