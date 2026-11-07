import { QueryClient } from "@tanstack/react-query";

/** One client for the app. Mutations surface errors to the screen; no silent retries. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
    mutations: { retry: false },
  },
});
