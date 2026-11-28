import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 1000 * 60 * 5,
            refetchOnWindowFocus: false,
            // Never replay a request the server explicitly rejected as a client
            // error (especially 429); transient failures still get one retry.
            retry: (failureCount, error) => {
                if (error instanceof Error) {
                    const status = (error.cause as { status?: number } | undefined)?.status;
                    if (status !== undefined && status >= 400 && status < 500) return false;
                    // Some services rethrow only the message, so keep 429s non-retryable there too.
                    if (error.message.startsWith("Rate limit exceeded")) return false;
                }
                return failureCount < 1;
            },
        }
    }
});