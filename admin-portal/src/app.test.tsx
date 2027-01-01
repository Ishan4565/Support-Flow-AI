import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tooltip } from "radix-ui";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Copilot } from "@/components/copilot";
import type { Suggestion, TicketDetail } from "@/lib/types";
import { shortDay, timeAgo, titleCase } from "@/lib/utils";
import Dashboard from "@/pages/dashboard";
import InboxPage from "@/pages/inbox";

const draft: Suggestion = {
  id: 7, ticket_id: 1, text: "Hello Ana", original_text: "Hello Ana", status: "draft", generator: "template",
  generator_detail: "", evidence_sufficient: true, sources: [{ entry_id: 3, title: "Refund FAQ", passage: "x", score: 0.8 }],
  language: "en", script: "latin", image_count: 0, created_at: "2026-01-01T00:00:00Z", reviewed_at: null,
};
const ticket: TicketDetail = {
  id: 1, customer_id: null, messages: [], record_images: [], writing: null, subject: "Refund", message: "Where is it?", customer_name: "Ana", customer_email: null, channel: "email",
  status: "open", category: "REFUND", priority: "medium", resolution: null, is_demo: false,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", responses: [draft], feedback: [],
  prediction: { category: "REFUND", category_score: 0.9, intent: "get_refund", intent_score: 0.8, alternatives: [], needs_review: false, priority: "medium", priority_points: 1, priority_reasons: [], model_version: "v" },
};

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const show = (ui: ReactNode, url = "/") => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <Tooltip.Provider><MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter></Tooltip.Provider>
  </QueryClientProvider>);
const listCalls = () => calls().filter((c) => c.url.includes("page_size=25"));
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({ url, method: init?.method, body: init?.body && JSON.parse(init.body) }));

beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("copilot", () => {
  it("approves the text the agent edited", async () => {
    fetchMock.mockImplementation(() => reply({}));
    show(<Copilot ticket={ticket} />);
    expect(screen.getByText("Refund FAQ")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Suggested reply"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Approve edited reply" }));
    expect(calls()).toEqual([{ url: "/api/responses/7/approve", method: "POST", body: { text: "Hello Ana!" } }]);
  });
  it("asks before discarding edits", async () => {
    show(<Copilot ticket={ticket} />);
    await userEvent.type(screen.getByLabelText("Suggested reply"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByText("Replace your edits?")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("warns when evidence is insufficient", () => {
    show(<Copilot ticket={{ ...ticket, responses: [{ ...draft, evidence_sufficient: false, sources: [] }] }} />);
    expect(screen.getByText("Not enough evidence.")).toBeInTheDocument();
  });
});

describe("inbox", () => {
  it("sends URL filters to the API and lists results", async () => {
    fetchMock.mockImplementation(() => reply({ items: [ticket], total: 1, page: 1, page_size: 25 }));
    show(<InboxPage />, "/inbox?status=open&priority=medium");
    expect(await screen.findByRole("link", { name: "Refund" })).toHaveAttribute("href", "/inbox/1");
    expect(listCalls()[0].url).toContain("status=open&priority=medium");
  });
  it("debounces search and offers a reset when nothing matches", async () => {
    fetchMock.mockImplementation(() => reply({ items: [], total: 0, page: 1, page_size: 25 }));
    show(<InboxPage />, "/inbox");
    await userEvent.type(screen.getByLabelText("Search tickets"), "abc");
    await waitFor(() => expect(listCalls().at(-1)!.url).toContain("q=abc"));
    expect(listCalls()).toHaveLength(2);
    await userEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
    expect(screen.getByLabelText("Search tickets")).toHaveValue("");
  });
  it("opens tickets from the keyboard and remembers the queue", async () => {
    fetchMock.mockImplementation(() => reply({ items: [ticket, { ...ticket, id: 2, subject: "Second" }], total: 2, page: 1, page_size: 25 }));
    const Where = () => { const l = useLocation(); return <output>{l.pathname} {JSON.stringify(l.state)}</output>; };
    show(<><InboxPage /><Where /></>, "/inbox?status=open");
    await screen.findByRole("link", { name: "Second" });
    await userEvent.type(screen.getByLabelText("Search tickets"), "j{Escape}{Backspace}"); // typing is not a shortcut
    await userEvent.clear(screen.getByLabelText("Search tickets"));
    screen.getByLabelText("Search tickets").blur();
    await userEvent.keyboard("jj{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent('/inbox/2 {"queue":[1,2],"search":"status=open"}');
  });
  it("changes a status without leaving the list", async () => {
    fetchMock.mockImplementation(() => reply({ items: [ticket], total: 1, page: 1, page_size: 25 }));
    show(<InboxPage />, "/inbox");
    expect(await screen.findByLabelText("Status of ticket 1")).toHaveTextContent("Open");
    expect(screen.getByRole("button", { name: /Pending/ })).toHaveTextContent("1");
  });
  it("shows API errors", async () => {
    fetchMock.mockImplementation(() => reply({ detail: "Database is locked" }, 500));
    show(<InboxPage />, "/inbox");
    expect(await screen.findByText("Database is locked")).toBeInTheDocument();
  });
});

it("dashboard shows onboarding instead of charts when empty", async () => {
  fetchMock.mockImplementation(() => reply({ totals: { tickets: 0 }, items: [] }));
  show(<Dashboard />);
  expect(await screen.findByText("Your workspace is empty")).toBeInTheDocument();
  expect(screen.queryByText("Ticket volume")).not.toBeInTheDocument();
});

it("formats labels and dates", () => {
  expect(titleCase("track_refund")).toBe("Track refund");
  expect(timeAgo("2026-01-01T00:00:00Z", Date.parse("2026-01-01T05:00:00Z"))).toBe("5h ago");
  expect(shortDay("2026-01-31")).toContain("31");
});
