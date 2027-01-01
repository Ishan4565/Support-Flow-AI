import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tooltip } from "radix-ui";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { Attachment, Message, Suggestion, TicketDetail } from "@/lib/types";
import TicketPage from "@/pages/ticket";

const T0 = "2026-01-01T00:00:00Z";
const photo = (id: number, patch: Partial<Attachment> = {}): Attachment => ({
  id, message_id: 1, original_name: `p${id}.png`, mime_type: "image/png", size: 9, width: 4, height: 3, uploader_role: "customer",
  created_at: T0, analysed_at: T0, analysis_status: "complete", analysis_detail: "test-model",
  analysis: {
    description: "A box with a torn corner.", relevance: "supports", relevance_reason: "It shows the box.", limits: "The product is not visible.",
    findings: [{ kind: "damaged_packaging", detail: "Corner is torn.", certainty: "visible" }, { kind: "dent", detail: "Side may be dented.", certainty: "possible" }],
  }, ...patch,
});
const message = (patch: Partial<Message> = {}): Message => ({ id: 1, ticket_id: 1, sender_id: 2, sender_role: "customer", body: "Mero box chyatieko xa", created_at: T0, language: "ne", script: "latin", attachments: [], ...patch });
const draft: Suggestion = { id: 7, ticket_id: 1, text: "Namaste Ana ji", original_text: "Namaste Ana ji", status: "draft", generator: "llm", generator_detail: "test-model", evidence_sufficient: true, sources: [], language: "ne", script: "latin", image_count: 1, created_at: T0, reviewed_at: null };

let ticket: TicketDetail;
let vision: string | null;
let uploads: { url: string; headers: Record<string, string>; form: FormData; finish: (status: number, body: unknown) => void }[];
const fetchMock = vi.fn((url: string, _init?: RequestInit) => Promise.resolve(new Response(JSON.stringify(
  /\/(similar|knowledge)$/.test(url) ? [] : url === "/api/health" ? { status: "ok", llm: vision, vision } : url.endsWith("upload-limits") ? { max_images: 5, max_bytes: 1000, types: ["image/png"] } : ticket))));

class FakeUpload {
  upload = {}; status = 0; responseText = ""; url = ""; headers: Record<string, string> = {}; onload?: () => void;
  open(_: string, url: string) { this.url = url; }
  setRequestHeader(k: string, v: string) { this.headers[k] = v; }
  send(form: FormData) {
    uploads.push({ url: this.url, headers: this.headers, form, finish: (status, body) => { this.status = status; this.responseText = JSON.stringify(body); this.onload!(); } });
  }
}

const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Tooltip.Provider>
    <MemoryRouter initialEntries={["/inbox/1"]}><Routes><Route path="/inbox/:id" element={<TicketPage />} /></Routes></MemoryRouter>
  </Tooltip.Provider></QueryClientProvider>);

beforeEach(() => {
  vision = "test-model"; uploads = []; fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock); vi.stubGlobal("XMLHttpRequest", FakeUpload);
  ticket = {
    id: 1, customer_id: 2, subject: "Torn", message: "Mero box chyatieko xa", customer_name: "Ana", customer_email: null, channel: "web", status: "open",
    category: "REFUND", priority: "medium", resolution: null, is_demo: false, created_at: T0, updated_at: T0, responses: [], feedback: [],
    messages: [message({ attachments: [photo(11)] })], record_images: [], writing: { language: "ne", script: "latin", mixed: true },
    prediction: { category: "REFUND", category_score: 0.9, intent: "get_refund", intent_score: 0.8, alternatives: [], needs_review: false, priority: "medium", priority_points: 1, priority_reasons: [], model_version: "v" },
  };
});

it("separates what is visible from what is only possible, and labels it as AI output", async () => {
  show();
  const item = await screen.findByRole("listitem", { name: "p11.png" });
  expect(screen.getByText("AI observations, not verified facts.")).toBeInTheDocument();
  expect(within(item).getByText("Visible in the image").parentElement).toHaveTextContent("Corner is torn.");
  expect(within(item).getByText("Possible, not certain").parentElement).toHaveTextContent("Side may be dented.");
  expect(within(item).getByText("Fits the complaint")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Analyse images" })).not.toBeInTheDocument();
});

it("says when an image was not analysed, and lets the agent try again", async () => {
  ticket.messages[0].attachments = [photo(11, { analysis_status: "failed", analysis: null, analysis_detail: "The analysis did not finish (TimeoutError)." })];
  show();
  expect(await screen.findByText("Not analysed.")).toBeInTheDocument();
  expect(screen.getByText(/did not finish/)).toBeInTheDocument();
  expect(screen.queryByText("AI observations, not verified facts.")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Analyse images" }));
  await waitFor(() => expect(fetchMock.mock.calls.some(([u, i]) => u === "/api/tickets/1/image-analysis" && i?.method === "POST")).toBe(true));
});

it("says no AI looked at the images when analysis is not configured, and offers no button for it", async () => {
  vision = null;
  ticket.messages[0].attachments = [photo(11, { analysis_status: "unavailable", analysis: null, analysis_detail: "No Anthropic API key is configured." })];
  show();
  expect(await screen.findByText("Image analysis is unavailable.")).toBeInTheDocument();
  expect(screen.getByText(/No Anthropic API key is configured/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Analyse images" })).not.toBeInTheDocument();
  expect(screen.queryByText("AI observations, not verified facts.")).not.toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Open p11.png" }).length).toBeGreaterThan(0);
});

it("opens customer images with the admin session", async () => {
  show();
  await userEvent.click((await screen.findAllByRole("button", { name: "Open p11.png" }))[0]);
  expect(within(await screen.findByRole("dialog")).getByAltText("p11.png")).toHaveAttribute("src", "/api/admin/attachments/11?app=admin");
});

it("replies with several images and no text", async () => {
  show();
  const files = ["a.png", "b.png"].map((n) => new File(["x"], n, { type: "image/png" }));
  await userEvent.upload(await screen.findByLabelText("Attach images: choose files"), files);
  await userEvent.click(screen.getByRole("button", { name: "Remove a.png" }));
  await userEvent.upload(screen.getByLabelText("Attach images: choose files"), files[0]);
  await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
  await waitFor(() => expect(uploads).toHaveLength(1));
  expect([uploads[0].url, uploads[0].headers["X-SupportFlow-App"]]).toEqual(["/api/admin/tickets/1/messages", "admin"]);
  expect(uploads[0].form.getAll("images").map((f) => (f as File).name)).toEqual(["b.png", "a.png"]);
  act(() => uploads[0].finish(201, message()));
  await waitFor(() => expect(screen.queryByAltText("a.png")).not.toBeInTheDocument());
});

it("adds staff-only images to the ticket", async () => {
  show();
  await userEvent.upload(await screen.findByLabelText("Add images for staff: choose files"), new File(["x"], "mail.png", { type: "image/png" }));
  expect(screen.getByText("The customer won't see these.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Add to ticket" }));
  await waitFor(() => expect(uploads[0]?.url).toBe("/api/tickets/1/attachments"));
});

it("shows the detected language and warns when a draft no longer matches it", async () => {
  ticket.responses = [draft];
  const page = show();
  expect(await screen.findByText(/Romanized Nepali, mixed|Romanized Nepali/, { selector: "span[tabindex] *" })).toBeInTheDocument();
  expect(screen.getByText("Written in Romanized Nepali")).toBeInTheDocument();
  expect(screen.getByText("Uses AI observations from 1 image")).toBeInTheDocument();
  expect(screen.queryByText(/Regenerate the draft to match/)).not.toBeInTheDocument();
  page.unmount();
  ticket = { ...ticket, writing: { language: "ne", script: "devanagari", mixed: false } };
  show();
  expect(await screen.findByText(/now writes in Nepali \(Devanagari\)/)).toBeInTheDocument();
});
