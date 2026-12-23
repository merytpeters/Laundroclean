import { GetLocationListParams, GetLocationParams } from "src/types/location/location";

export const serviceAreaKeys = {
    all: ["serviceAreas"] as const,
    lists: () => [...serviceAreaKeys.all, "list"] as const,
    list: (params?: GetLocationListParams | GetLocationParams) => [...serviceAreaKeys.lists(), params ?? {}] as const,
    details: () => [...serviceAreaKeys.all, "detail"] as const,
    detail: (id: string) => [...serviceAreaKeys.details(), id] as const,
}

export const dropOffLocationKeys = {
    all: ["dropOffPoints"] as const,
    lists: () => [...dropOffLocationKeys.all, "list"] as const,
    list: (params?: GetLocationListParams | GetLocationParams) => [...dropOffLocationKeys.lists(), params ?? {}] as const,
    details: () => [...dropOffLocationKeys.all, "detail"] as const,
    detail: (id: string) => [...dropOffLocationKeys.details(), id] as const,
}
