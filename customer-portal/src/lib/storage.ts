/** Small browser-side conveniences. All of them fail quietly when storage is blocked. */

function read<T>(store: () => Storage, key: string, fallback: T): T {
  try {
    return (JSON.parse(store().getItem(key) ?? "null") as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(store: () => Storage, key: string, value: unknown) {
  try {
    store().setItem(key, JSON.stringify(value));
  } catch {
    // The feature is a convenience, so carry on without it.
  }
}

const local = () => localStorage;
const session = () => sessionStorage;

// The email survives closing the tab. The password is never stored here; that is
// the job of the browser's password manager.
const EMAIL = "supportflow.customer.email";
export const savedEmail = () => read(local, EMAIL, "");
export const saveEmail = (email: string) => write(local, EMAIL, email);

/** An unsent request, kept for this tab only and removed on sign-out. */
export interface Draft { subject: string; message: string }
const DRAFT = "supportflow.draft.";
export const loadDraft = (user: number) => read<Draft>(session, DRAFT + user, { subject: "", message: "" });
export const saveDraft = (user: number, draft: Draft) => write(session, DRAFT + user, draft);
export function clearDrafts() {
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith(DRAFT)).forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Nothing was stored.
  }
}

/** When each request was last opened here, so later changes can be pointed out. */
const SEEN = "supportflow.seen.";
export function markSeen(user: number, id: number, updatedAt: string) {
  write(local, SEEN + user, { ...read<Record<string, string>>(local, SEEN + user, {}), [id]: updatedAt });
}
export function updatedSinceSeen(user: number, id: number, updatedAt: string) {
  const seen = read<Record<string, string>>(local, SEEN + user, {})[id];
  return !!seen && new Date(updatedAt) > new Date(seen);
}
