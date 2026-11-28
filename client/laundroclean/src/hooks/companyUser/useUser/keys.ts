import { GetUsersParams } from "src/types/users/user";

export const adminUseUserKeys = {
    all: ["users"] as const,
    lists: () => ["users", "list"] as const,
    // `type` is applied by the observer's select, not sent to the API, so it
    // must not create a separate cache entry for the same request.
    list: (params?: GetUsersParams, role?: string) => ["users", "list", role ?? "unknown", params] as const,
    detail: (id: string) => ["user", id] as const
}