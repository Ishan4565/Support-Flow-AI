import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { App } from "@/app";
import { queryClient, type CurrentUser, type RequestDetail } from "@/lib/api";
import { timeAgo } from "@/lib/utils";

const ana: CurrentUser = { id: 2, email: "ana@test.local", full_name: "Ana Diaz", role: "customer", is_active: true };
const T0 = "2026-01-01T00:00:00Z";
const T1 = "2026-01-02T00:00:00Z";

let session: CurrentUser | null;
let down: boolean;
let requests: RequestDetail[];

const make = (patch: Partial<RequestDetail> = {}): RequestDetail => ({
  id: 5, subject: "Late parcel", status: "open", category: "DELIVERY", priority: "medium", created_at: T0, updated_at: T0, customer_rating: null,
  messages: [{ id: 1, ticket_id: 5, sender_id: 2, sender_role: "customer", body: "Where is it?", created_at: T0, attachments: [] }], ...patch,
});

const fetchMock = vi.fn((url: string, init?: RequestInit) => {
  if (down) return Promise.reject(new TypeError("Failed to fetch"));
  const reply = (body: unknown, status = 200) => Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }));
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  if (url === "/api/auth/login") {
    if (body.password !== "right-password") return reply({ detail: "Incorrect email or password." }, 401);
    session = ana;
    return reply(session);
  }
  if (url === "/api/auth/register") { session = { ...ana, full_name: body.full_name }; return reply(session, 201); }
  if (!session) return reply({ detail: "Please log in." }, 401);
  if (url === "/api/auth/me") return reply(session);
  if (url === "/api/customer/tickets" && init?.method === "POST") {
    const created = make({ id: 9, subject: body.subject, messages: [{ ...make().messages[0], body: body.message }] });
    requests.unshift(created);
    return reply(created, 201);
  }
  if (url === "/api/customer/tickets") return reply(requests);
  const [, id, action] = url.match(/^\/api\/customer\/tickets\/(\d+)(?:\/(\w+))?$/) ?? [];
  const request = requests.find((r) => r.id === Number(id));
  if (!request) return reply({ detail: "Ticket not found." }, 404);
  if (action === "messages") request.messages = [...request.messages, { ...request.messages[0], id: 50, body: body.body }];
  if (action === "close") request.status = "resolved";
  if (action === "feedback") request.customer_rating = body.helpful;
  return reply({ ...request });
});

const show = (path = "/") => render(
  <QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
const posted = (url: string) => fetchMock.mock.calls.filter(([u, i]) => u === url && i?.method === "POST").map(([, i]) => i?.body && JSON.parse(String(i.body)));
const signIn = async (password = "right-password") => {
  await userEvent.type(await screen.findByLabelText("Email address"), ana.email);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
};

beforeEach(() => {
  session = null; down = false; requests = [];
  localStorage.clear(); sessionStorage.clear(); queryClient.clear(); fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock); vi.stubGlobal("scrollTo", vi.fn());
});

it("welcomes visitors with a public page", async () => {
  show();
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Good help starts with a real conversation.");
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/signin");
});

it("continues to the requested page after signing in, using customer endpoints only", async () => {
  requests = [make()];
  show("/requests/5");
  await signIn();
  expect(await screen.findByRole("heading", { name: "Late parcel" })).toBeInTheDocument();
  expect(fetchMock.mock.calls.filter(([u]) => !/^\/api\/(auth|customer)\//.test(u))).toEqual([]);
  expect(fetchMock.mock.calls.every(([, i]) => new Headers(i?.headers).get("X-SupportFlow-App") === "customer")).toBe(true);
});

it("creates an account and lands on an empty home page", async () => {
  show("/register");
  await userEvent.type(await screen.findByLabelText("Full name"), "Ana Diaz");
  await userEvent.type(screen.getByLabelText("Email address"), ana.email);
  await userEvent.type(screen.getByLabelText("Password"), "right-password");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByText("Hello, Ana")).toBeInTheDocument();
  expect(await screen.findByText("No requests yet")).toBeInTheDocument();
});

it("explains a wrong password", async () => {
  show("/signin");
  await signIn("bad");
  expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");
});

it("remembers the email after the tab is closed, but never the password", async () => {
  const tab = show("/signin");
  await userEvent.type(await screen.findByLabelText("Email address"), ana.email);
  await userEvent.type(screen.getByLabelText("Password"), "right-password");
  tab.unmount();
  show("/signin");
  expect(await screen.findByLabelText("Email address")).toHaveValue(ana.email);
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("right-password");
});

it("does not treat an administrator session as a customer", async () => {
  session = { ...ana, role: "admin" };
  show("/requests");
  expect(await screen.findByLabelText("Password")).toBeInTheDocument();
});

it("suggests a subject from the topic, keeps the draft, and opens the new request", async () => {
  session = ana;
  const tab = show("/requests/new?topic=refund");
  expect(await screen.findByLabelText("Subject")).toHaveValue("Question about a refund");
  await userEvent.type(screen.getByLabelText("What happened?"), "Money is missing");
  await userEvent.click(screen.getByRole("button", { name: "Payments" }));
  expect(screen.getByLabelText("Subject")).toHaveValue("Problem with a payment");
  await userEvent.type(screen.getByLabelText("Subject"), " today");
  await userEvent.click(screen.getByRole("button", { name: "Orders" }));
  expect(screen.getByLabelText("Subject")).toHaveValue("Problem with a payment today");
  tab.unmount();
  show("/requests/new");
  expect(await screen.findByLabelText("What happened?")).toHaveValue("Money is missing");
  await userEvent.click(screen.getByRole("button", { name: "Send request" }));
  expect(await screen.findByRole("heading", { name: "Problem with a payment today" })).toBeInTheDocument();
  expect(posted("/api/customer/tickets")).toEqual([{ subject: "Problem with a payment today", message: "Money is missing", channel: "web" }]);
  expect(JSON.stringify({ ...sessionStorage })).not.toContain("Money is missing");
});

it("sends a reply, closes the request after confirming, and takes a rating", async () => {
  session = ana; requests = [make()];
  show("/requests/5");
  await userEvent.type(await screen.findByLabelText("Add a message"), "Any news?{Control>}{Enter}{/Control}");
  expect(await screen.findByText("Any news?", { selector: "li p" })).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText("Add a message")).toHaveValue(""));

  await userEvent.click(screen.getByRole("button", { name: "Close request" }));
  expect(posted("/api/customer/tickets/5/close")).toHaveLength(0);
  await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close request" }));
  await userEvent.click(await screen.findByRole("button", { name: "Yes" }));
  await userEvent.type(screen.getByLabelText("Comment (optional)"), "Great");
  await userEvent.click(screen.getByRole("button", { name: "Send feedback" }));
  expect(await screen.findByText(/You said you were satisfied/)).toBeInTheDocument();
  expect(posted("/api/customer/tickets/5/feedback")).toEqual([{ helpful: true, comment: "Great" }]);
  expect(screen.queryByLabelText("Add a message")).not.toBeInTheDocument();
});

it("filters the list and points out requests that changed", async () => {
  session = ana;
  requests = [make({ updated_at: T1 }), make({ id: 6, subject: "Old refund", status: "resolved" })];
  localStorage.setItem("supportflow.seen.2", JSON.stringify({ 5: T0, 6: T0 }));
  show("/requests");
  expect(await screen.findByRole("link", { name: /Late parcel/ })).toHaveTextContent("Updated");
  expect(screen.getByRole("link", { name: /Old refund/ })).not.toHaveTextContent("Updated");
  await userEvent.click(screen.getByRole("button", { name: /Closed/ }));
  expect(screen.queryByText("Late parcel")).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Search your requests"), "zzz");
  expect(await screen.findByText("Nothing matches")).toBeInTheDocument();
});

it("explains a request that is missing or belongs to someone else", async () => {
  session = ana;
  show("/requests/77");
  expect(await screen.findByText("We can't find that request")).toBeInTheDocument();
});

it("returns to sign-in when the session ends", async () => {
  session = ana;
  show("/requests");
  await screen.findByText("No requests yet");
  session = null;
  await queryClient.invalidateQueries({ queryKey: ["requests"] });
  expect(await screen.findByLabelText("Password")).toBeInTheDocument();
});

it("waits for a backend that is still starting, then continues by itself", async () => {
  down = true;
  show();
  expect(await screen.findByText("We'll be right with you")).toBeInTheDocument();
  down = false;
  expect(await screen.findByRole("link", { name: "Sign in" }, { timeout: 4000 })).toBeInTheDocument();
});

it("describes ages in words", () => {
  expect(timeAgo(T0, Date.parse("2026-01-01T01:00:00Z"))).toBe("1 hour ago");
  expect(timeAgo(T0, Date.parse("2026-01-04T00:00:00Z"))).toBe("3 days ago");
});
