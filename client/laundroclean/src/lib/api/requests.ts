import { Meta } from "src/types/shared";
import { clearAccessToken, getAccessToken, setAccessToken } from "./auth-store";

export interface ApiResponse<T> {
    success: boolean;
    data: T | null;
    message?: string;
    warning?: string | undefined;
    meta?: Meta | null;
    retryAfter?: number;
}

interface CustomRequestInit extends RequestInit {
    params?: Record<string, unknown> | object;
    skipAuthRetry?: boolean;
}

const BASE_URL = "/api/v1";

export const buildApiUrl = (endpoint: string) => {
    const cleanEndpoint = endpoint.replace(/^\/+/, "");
    return `${BASE_URL}/${cleanEndpoint}`;
};

let refreshPromise: Promise<boolean> | null = null;

const refreshAccessToken = async (): Promise<boolean> => {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
        try {
            const response = await fetch(`${BASE_URL}/auth/refresh`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            const json = await response.json() as ApiResponse<{ accessToken: string }>;

            if (!response.ok || !json.success || !json.data?.accessToken) {
                // Only clear the local token when the server confirms the session
                // is no longer valid. Don't clear on missing refresh-cookie 401s
                // because a just-issued access token may still be usable.
                if (response.status === 401 && json.message !== 'Refresh token is required') {
                    clearAccessToken();
                }
                if (response.status === 403) {
                    clearAccessToken();
                }
                return false;
            }

            setAccessToken(json.data.accessToken);
            return true;
        } catch {
            // Network/transient failure: keep any existing access token.
            return false;
        }
    })().finally(() => {
        refreshPromise = null;
    });

    return refreshPromise;
};

export async function apiRequest<T>(
    endpoint: string,
    options?: CustomRequestInit,
): Promise<ApiResponse<T>> {
    try {

        const params = options?.params;

        const fetchOptions  = {...options};
        delete fetchOptions.params;

        const cleanEndpoint = endpoint.replace(/^\/+/, "");
        let url = buildApiUrl(cleanEndpoint);
        const token = getAccessToken();

        if (params) {
            const cleanParams = Object.fromEntries(
                Object.entries(params).filter(([_, val]) => val !== undefined && val !== null)
            );
            const queryString = new URLSearchParams(cleanParams as Record<string, string>).toString();
            if (queryString) {
                url += `?${queryString}`;
            }
        }

        // log outgoing request body to help diagnose issues
        // console.log('[apiRequest] request body', fetchOptions?.body);

        const response = await fetch(url, {
            ...fetchOptions,
            credentials: 'include',
            headers: {
                ...(fetchOptions?.body instanceof FormData ? {} : {
                    'Content-Type': 'application/json',
                }),
                ...(token && {
                    Authorization: `Bearer ${token}`
                }),
                ...fetchOptions?.headers,
            },
        });

        // log request and response for easier debugging
        // console.log('[apiRequest] ', fetchOptions?.method ?? 'GET', url);
        const respText = await response.clone().text();
        //console.log('[apiRequest] response', response.status, respText);

        let json: ApiResponse<T>;
        try {
            json = respText ? JSON.parse(respText) : { success: false, data: null, message: 'No response body' } as ApiResponse<T>;
        } catch (parseErr) {
            json = await response.json();
        }

        if (!response.ok) {
            const shouldRetryWithRefresh =
                response.status === 401 &&
                !fetchOptions.skipAuthRetry &&
                cleanEndpoint !== 'auth/refresh';

            if (shouldRetryWithRefresh) {
                const refreshed = await refreshAccessToken();
                if (refreshed) {
                    return apiRequest<T>(endpoint, {
                        ...options,
                        skipAuthRetry: true,
                    });
                }
            }

            const rateLimitBody = json as unknown as { error?: string; retryAfter?: number | string };
            const retryAfter = Number(rateLimitBody.retryAfter);

            if (response.status === 429) {
                const retryMessage = Number.isFinite(retryAfter) && retryAfter > 0
                    ? `Rate limit exceeded. Please try again in ${retryAfter} seconds.`
                    : "Rate limit exceeded. Please try again shortly.";

                if (process.env.NODE_ENV === "development") {
                    console.warn(`[apiRequest] 429 ${fetchOptions?.method ?? "GET"} ${cleanEndpoint} retryAfter=${rateLimitBody.retryAfter ?? "unknown"}`);
                }

                const rateLimitError = new Error(retryMessage) as Error & { cause?: unknown };
                rateLimitError.cause = {
                    status: 429,
                    error: rateLimitBody.error ?? "Too many requests",
                    retryAfter: Number.isFinite(retryAfter) ? retryAfter : undefined,
                };
                throw rateLimitError;
            }

            const error = new Error(json.message || rateLimitBody.error || "Request failed") as Error & { cause?: unknown };
            if (rateLimitBody.retryAfter !== undefined) {
                error.cause = {
                    error: rateLimitBody.error ?? 'Too many requests',
                    retryAfter: Number(rateLimitBody.retryAfter),
                };
            }
            throw error;
        }

        if (response.status === 204) {
            return {
                success: false,
                data: null,
                message: json.message || "No content",
            };
        }

        return json
    } catch(err) {
        const cause = err instanceof Error
            ? err.cause as { retryAfter?: number | string } | undefined
            : undefined;

        return {
            success: false,
            data: null,
            message: err instanceof Error ? err.message : "Unknown error",
            ...(cause?.retryAfter !== undefined
                ? { retryAfter: Number(cause.retryAfter) }
                : {}),
        };
    }
}