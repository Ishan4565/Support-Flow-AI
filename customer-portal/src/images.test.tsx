import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { App } from "@/app";
import { queryClient, type Attachment, type RequestDetail } from "@/lib/api";

const T0 = "2026-01-01T00:00:00Z";
const ana = { id: 2, email: "ana@test.local", full_name: "Ana Diaz", role: "customer", is_active: true };
const photo = (id: number, original_name: string): Attachment => ({ id, original_name, mime_type: "image/png", size: 9, width: 4, height: 3, uploader_role: "customer", created_at: T0 });
const message = (id: number, body: string, attachments: Attachment[] = []) => ({ id, ticket_id: 5, sender_id: 2, sender_role: "customer" as const, body, created_at: T0, attachments });
const file = (name: string, type = "image/png", size = 10) => new File([new Uint8Array(size)], name, { type });

let request: RequestDetail;
let uploads: FakeUpload[];

/** Stands in for XMLHttpRequest. Each test decides when and how the upload ends. */
class FakeUpload {
  upload: { onprogress?: (e: object) => void } = {};
  headers: Record<string, string> = {};
  status = 0; responseText = ""; url = ""; form!: FormData;
  onload?: () => void; onerror?: () => void;
  open(_: string, url: string) { this.url = url; }
  setRequestHeader(k: string, v: string) { this.headers[k] = v; }
  send(form: FormData) { this.form = form; uploads.push(this); }
  finish(status: number, body: unknown) { this.status = status; this.responseText = JSON.stringify(body); this.onload!(); }
}

const show = (path: string) => render(
  <QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);

beforeEach(() => {
  uploads = [];
  request = { id: 5, subject: "Torn box", status: "open", category: "REFUND", priority: "medium", created_at: T0, updated_at: T0, customer_rating: null, messages: [message(1, "Look")] };
  sessionStorage.clear(); queryClient.clear();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("XMLHttpRequest", FakeUpload);
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(
    url === "/api/auth/me" ? ana
      : url === "/api/customer/upload-limits" ? { max_images: 2, max_bytes: 1000, types: ["image/jpeg", "image/png", "image/webp"] }
        : url === "/api/customer/tickets" ? [request] : request)))));
});

it("previews and removes photos, then sends the rest with the new request", async () => {
  show("/requests/new");
  await userEvent.type(await screen.findByLabelText("Subject"), "Torn box");
  await userEvent.type(screen.getByLabelText("What happened?"), "The box is torn");
  await userEvent.upload(screen.getByLabelText("Choose photos"), [file("a.png"), file("b.png")]);
  expect(screen.getByAltText("a.png")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Remove a.png" }));
  expect(screen.queryByAltText("a.png")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Send request" }));
  await waitFor(() => expect(uploads).toHaveLength(1));
  const [sent] = uploads;
  expect([sent.url, sent.headers["X-SupportFlow-App"]]).toEqual(["/api/customer/tickets", "customer"]);
  expect(sent.form.get("message")).toBe("The box is torn");
  expect(sent.form.getAll("images").map((f) => (f as File).name)).toEqual(["b.png"]);
  act(() => sent.upload.onprogress!({ lengthComputable: true, loaded: 1, total: 4 }));
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
  act(() => sent.finish(201, request));
  expect(await screen.findByRole("heading", { name: "Torn box" })).toBeInTheDocument();
});

it("explains files that can't be attached", async () => {
  show("/requests/5");
  const input = await screen.findByLabelText("Choose photos");
  await screen.findByText(/Up to 2 JPEG/);
  fireEvent.change(input, { target: { files: [file("notes.pdf", "application/pdf"), file("big.png", "image/png", 2000), file("a.png"), file("b.png"), file("c.png")] } });
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("notes.pdf can't be used");
  expect(alert).toHaveTextContent("big.png is larger than");
  expect(alert).toHaveTextContent("up to 2 images");
  expect(screen.getAllByRole("button", { name: /^Remove/ })).toHaveLength(2);
});

it("sends a photo without text, and keeps it when the upload fails", async () => {
  show("/requests/5");
  await userEvent.upload(await screen.findByLabelText("Choose photos"), file("a.png"));
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(uploads).toHaveLength(1));
  act(() => uploads[0].finish(415, { detail: "a.png is not a JPEG, PNG or WebP image." }));
  expect(await screen.findByRole("alert")).toHaveTextContent("a.png is not a JPEG");
  expect(screen.getByAltText("a.png")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(uploads).toHaveLength(2));
  act(() => uploads[1].finish(201, message(2, "")));
  await waitFor(() => expect(screen.queryByAltText("a.png")).not.toBeInTheDocument());
});

it("shows photos in the conversation and opens them large", async () => {
  request.messages = [message(1, "Look", [photo(11, "front.png"), photo(12, "back.png")])];
  show("/requests/5");
  await userEvent.click(await screen.findByRole("button", { name: "Open front.png" }));
  const viewer = await screen.findByRole("dialog");
  expect(within(viewer).getByAltText("front.png")).toHaveAttribute("src", "/api/customer/attachments/11");
  await userEvent.click(within(viewer).getByRole("button", { name: "Next photo" }));
  expect(within(viewer).getByAltText("back.png")).toBeInTheDocument();
  await userEvent.click(within(viewer).getByRole("button", { name: "Close photo" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
