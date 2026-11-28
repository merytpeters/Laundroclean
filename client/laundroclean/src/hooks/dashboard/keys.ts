export const dashboardKeys = {
    all: ["dashboard"] as const,
    overview: (role: string, userId?: string) =>
        ["dashboard", "overview", role, userId ?? "anonymous"] as const,
};
