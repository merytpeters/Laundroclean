export const analysisKeys = {
    all: ["analysis"] as const,
    overview: (params: unknown) =>
        ["analysis", "overview", params] as const,
    expenses: (params: unknown) =>
        ["analysis", "expenses", params] as const,
};
