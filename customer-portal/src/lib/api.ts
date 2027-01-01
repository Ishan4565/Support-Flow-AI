import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { clearDrafts } from "@/lib/storage";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "include",
      // The app name selects this portal's own session, separate from the admin portal's.
      headers: {
        "X-SupportFlow-App": "customer",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("We can't reach the server. Check your connection and try again.", 0);
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);

  if (!res.ok) throw readError(data, res.status);
  return data as T;
}

/** The server's explanation, or a general one when it sent none. */
export function readError(data: unknown, status: number) {
  const detail = (data as { detail?: string | { loc: string[]; msg: string }[] } | null)?.detail;
  const message = Array.isArray(detail)
    ? detail.map((d) => `${d.loc.at(-1)}: ${d.msg}`).join(". ")
    : detail ?? "Something went wrong on our side. Please try again in a moment.";
  return new ApiError(message, status);
}

export interface CurrentUser {
  id: number;
  email: string;
  full_name: string;
  role: "admin" | "customer";
  is_active: boolean;
}

export type RequestStatus = "open" | "pending" | "resolved";

export interface SupportRequest {
  id: number;
  subject: string;
  status: RequestStatus;
  category: string;
  priority: string;
  created_at: string;
  updated_at: string;
}

export interface Attachment {
  id: number;
  original_name: string;
  mime_type: string;
  size: number;
  width: number;
  height: number;
  uploader_role: "admin" | "customer";
  created_at: string;
}
export const attachmentUrl = (id: number) => `/api/customer/attachments/${id}`;

export interface Message {
  id: number;
  ticket_id: number;
  sender_id: number | null;
  sender_role: "admin" | "customer";
  body: string;
  created_at: string;
  attachments: Attachment[];
}

export interface RequestDetail extends SupportRequest {
  messages: Message[];
  customer_rating: boolean | null;
}

export const USER_KEY = ["current-user"];
export const REQUESTS_KEY = ["requests"];
export const requestKey = (id: number) => ["request", id];

/** True for errors that asking again cannot fix, such as "not signed in". */
export const isClientError = (e: unknown) =>
  e instanceof ApiError && e.status >= 400 && e.status < 500;

/** A 401 while signed in means the session ended, so return to the sign-in page. */
function handleSessionEnd(error: unknown) {
  if (error instanceof ApiError && error.status === 401 && queryClient.getQueryData(USER_KEY)) {
    void queryClient.resetQueries({ queryKey: USER_KEY });
  }
}

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleSessionEnd }),
  mutationCache: new MutationCache({ onError: handleSessionEnd }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (count, error) => count < 1 && !isClientError(error),
    },
  },
});

/** Ends the session. On failure the user stays signed in and is told so. */
export async function logout() {
  try {
    await api("/auth/logout", "POST");
  } catch (e) {
    toast.error(`You are still signed in. ${e instanceof Error ? e.message : ""}`);
    return;
  }
  clearDrafts();
  queryClient.clear();
  window.location.assign("/");
}
