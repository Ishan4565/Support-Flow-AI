
import {
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "ApiError";
  }
}

// Production uses the deployed backend URL.
// Local development falls back to the Vite /api proxy.
const API_BASE_URL = (
  import.meta.env.VITE_API_URL ?? ""
).replace(/\/+$/, "");

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  let res: Response;

  try {
    const normalizedPath = path.startsWith("/")
      ? path
      : `/${path}`;

    res = await fetch(
      `${API_BASE_URL}/api${normalizedPath}`,
      {
        method,
        credentials: "include",
        // The app name selects this portal's own session,
        // separate from the customer portal's.
        headers: {
          "X-SupportFlow-App": "admin",
          ...(body === undefined
            ? {}
            : { "Content-Type": "application/json" }),
        },
        body:
          body === undefined
            ? undefined
            : JSON.stringify(body),
      },
    );
  } catch {
    throw new ApiError(
      "Can't reach the server. Check that the backend is running.",
      0,
    );
  }

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => null);

  if (!res.ok) throw readError(data, res.status);

  return data as T;
}

/** The server's explanation, or a general one when it sent none. */
export function readError(data: unknown, status: number) {
  const detail = (
    data as {
      detail?: string | { loc: string[]; msg: string }[];
    } | null
  )?.detail;

  const message = Array.isArray(detail)
    ? detail
        .map((d) => `${d.loc.at(-1)}: ${d.msg}`)
        .join(". ")
    : detail ?? "The server isn't responding.";

  return new ApiError(message, status);
}

export interface CurrentUser {
  id: number;
  email: string;
  full_name: string;
  role: "admin" | "customer";
  is_active: boolean;
}

export const USER_KEY = ["current-user"];

/** True for errors that asking again cannot fix, such as "not signed in". */
export const isClientError = (e: unknown) =>
  e instanceof ApiError && e.status >= 400 && e.status < 500;

/** A 401 while signed in means the session ended, so return to the sign-in page. */
export function handleSessionEnd(
  client: QueryClient,
  error: unknown,
) {
  if (
    error instanceof ApiError &&
    error.status === 401 &&
    client.getQueryData(USER_KEY)
  ) {
    void client.resetQueries({ queryKey: USER_KEY });
  }
}

/** Ends the session. On failure the user stays signed in and is told so. */
export async function logout() {
  try {
    await api("/auth/logout", "POST");
  } catch (e) {
    toast.error(
      `You are still signed in. ${
        e instanceof Error ? e.message : ""
      }`,
    );
    return;
  }

  queryClient.clear();
  window.location.assign(import.meta.env.BASE_URL);
}

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (e) => handleSessionEnd(queryClient, e),
  }),
  mutationCache: new MutationCache({
    onError: (e) => handleSessionEnd(queryClient, e),
  }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (count, error) =>
        count < 1 && !isClientError(error),
    },
  },
});

export function useAction<V = void, R = unknown>(
  fn: (v: V) => Promise<R>,
  success?: string | ((r: R) => string),
  deletedKey?: unknown[],
) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: fn,
    onSuccess: async (result) => {
      if (success) {
        toast.success(
          typeof success === "function"
            ? success(result)
            : success,
        );
      }

      const deleted = (key: readonly unknown[]) =>
        !!deletedKey &&
        deletedKey.every((k, i) => key[i] === k);

      if (deletedKey) {
        await client.invalidateQueries({
          queryKey: deletedKey,
          refetchType: "none",
        });
      }

      await client.invalidateQueries({
        predicate: (q) => !deleted(q.queryKey),
      });
    },
    onError: (e) => {
      toast.error(
        e instanceof Error
          ? e.message
          : "Something went wrong.",
      );
    },
  });
}
