import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tooltip } from "radix-ui";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { AuthGate } from "@/app";
import { Conversation } from "@/components/conversation";
import { api, queryClient } from "@/lib/api";
import type { TicketDetail } from "@/lib/types";

const admin = { id: 1, email: "admin@test.local", full_name: "Admin", role: "admin", is_active: true };
const customer = { ...admin, id: 2, email: "ana@test.local", full_name: "Ana Diaz", role: "customer" };

let session: typeof admin | null;
let down: boolean;
const fetchMock = vi.fn((url: string, init?: RequestInit) => {
  if (down) return Promise.reject(new TypeError("Failed to fetch"));
  const reply = (body: unknown, status = 200) => Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }));
  if (url === "/api/auth/login") {
    const { email, password } = JSON.parse(String(init?.body));
    if (password !== "right-password") return reply({ detail: "Incorrect email or password." }, 401);
    session = email === admin.email ? admin : customer;
    return reply(session);
  }
  if (!session) return reply({ detail: "Please log in." }, 401);
  if (url === "/api/auth/me") return reply(session);
  if (url.startsWith("/api/analytics")) return reply({ totals: { tickets: 0 } });
  return reply({ items: [] });
});

const show = () => render(
  <QueryClientProvider client={queryClient}>
    <Tooltip.Provider><MemoryRouter><AuthGate /></MemoryRouter></Tooltip.Provider>
  </QueryClientProvider>);
const signIn = async (email: string, password = "right-password") => {
  await userEvent.type(await screen.findByLabelText("Email address"), email);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
};

// The charts take seconds to load the first time on a busy computer. That is not what these tests measure.
beforeAll(() => import("@/pages/dashboard"), 60_000);

beforeEach(() => {
  session = null; down = false;
  localStorage.clear(); queryClient.clear(); fetchMock.mockClear(); vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("scrollTo", vi.fn());
});

it("sends an administrator to the dashboard", async () => {
  show();
  await signIn(admin.email);
  expect(await screen.findByText("Your workspace is empty", {}, { timeout: 10_000 })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
});

it("offers no registration and keeps customer sessions out", async () => {
  session = customer;
  show();
  expect(await screen.findByLabelText("Password")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /create/i })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to the customer portal" })).toHaveAttribute("href", "/");
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/auth/me"]);
  expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("X-SupportFlow-App")).toBe("admin");
});

it("remembers the email after the tab is closed, but never the password", async () => {
  const tab = show();
  await userEvent.type(await screen.findByLabelText("Email address"), admin.email);
  await userEvent.type(screen.getByLabelText("Password"), "right-password");
  tab.unmount();
  show();
  expect(await screen.findByLabelText("Email address")).toHaveValue(admin.email);
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("right-password");
});

it("explains a wrong password and stays on the sign-in page", async () => {
  show();
  await signIn(admin.email, "bad");
  expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");
});

it("waits for a backend that is still starting, then continues by itself", async () => {
  down = true;
  show();
  expect(await screen.findByText("Waiting for the server")).toBeInTheDocument();
  down = false;
  expect(await screen.findByLabelText("Password", {}, { timeout: 4000 })).toBeInTheDocument();
});

it("returns to sign-in when the session ends", async () => {
  session = admin;
  show();
  await screen.findByText("Your workspace is empty", {}, { timeout: 10_000 });
  session = null;
  await queryClient.invalidateQueries({ queryKey: ["analytics"] });
  expect(await screen.findByLabelText("Password")).toBeInTheDocument();
});

it("sends an administrator's reply and clears the box", async () => {
  session = admin;
  const onTextChange = vi.fn();
  const ticket = { id: 5, customer_id: 2, is_demo: false, customer_name: "Ana", message: "Hi", status: "open", messages: [] } as unknown as TicketDetail;
  render(<QueryClientProvider client={queryClient}><Conversation ticket={ticket} text="Hello" onTextChange={onTextChange} /></QueryClientProvider>);
  await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
  await waitFor(() => expect(onTextChange).toHaveBeenCalledWith(""));
  expect(fetchMock).toHaveBeenCalledWith("/api/admin/tickets/5/messages", expect.objectContaining({ method: "POST", body: JSON.stringify({ body: "Hello" }) }));
});

it("reports a dropped connection as a clear error", async () => {
  down = true;
  await expect(api("/auth/logout", "POST")).rejects.toThrow("Can't reach the server");
});
