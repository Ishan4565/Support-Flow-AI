import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, CloudOff, Heart, Send, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Gallery, ImagePicker } from "@/components/images";
import { Button, Card, Confirm, fieldClass, FormError, Notice, Skeleton, StatusPill } from "@/components/ui";
import { api, ApiError, requestKey, REQUESTS_KEY, type CurrentUser, type Message, type RequestDetail } from "@/lib/api";
import { markSeen } from "@/lib/storage";
import { send as sendForm, useImages } from "@/lib/upload";
import { cn, fullDate, timeAgo, titleCase, useTitle } from "@/lib/utils";

function Bubble({ message }: { message: Message }) {
  const own = message.sender_role === "customer";
  return (
    <li className={cn("flex items-end gap-3", own && "justify-end")}>
      {!own && <img src="/favicon.svg" alt="" className="size-9 shrink-0 max-sm:hidden" />}
      <div className={cn("max-w-[90%] sm:max-w-[78%]", own && "text-right")}>
        <p className="mb-1.5 text-sm text-subtle"><span className="font-semibold text-ink">{own ? "You" : "Support team"}</span> · <time dateTime={message.created_at} title={fullDate(message.created_at)}>{timeAgo(message.created_at)}</time></p>
        {message.body && <p className={cn("inline-block rounded-card px-5 py-3.5 text-left leading-relaxed wrap-anywhere whitespace-pre-wrap", own ? "rounded-br-md bg-brand text-white" : "rounded-bl-md bg-sunken")}>{message.body}</p>}
        <Gallery images={message.attachments} className={cn(message.body && "mt-2", own && "justify-end")} />
      </div>
    </li>
  );
}

function Rating({ request }: { request: RequestDetail }) {
  const client = useQueryClient();
  const [helpful, setHelpful] = useState<boolean | null>(null);
  const [comment, setComment] = useState("");
  const rate = useMutation({
    mutationFn: () => api<RequestDetail>(`/customer/tickets/${request.id}/feedback`, "POST", { helpful, comment: comment.trim() || null }),
    onSuccess: (updated) => client.setQueryData(requestKey(request.id), updated),
  });

  if (request.customer_rating !== null) return (
    <p role="status" className="mt-5 flex items-center gap-2.5 font-medium text-brand-hover"><Heart className="size-5 shrink-0" />Thanks for your feedback. You said you were {request.customer_rating ? "satisfied" : "not satisfied"}.</p>
  );
  const choice = (value: boolean) => cn("inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full border font-semibold transition sm:flex-none sm:px-7",
    helpful === value ? "border-brand bg-brand text-white" : "border-line-strong/60 bg-surface hover:border-brand");
  return (
    <form onSubmit={(e) => { e.preventDefault(); rate.mutate(); }} className="mt-5 space-y-4">
      <p id="rating" className="font-semibold">Were you satisfied with our support?</p>
      <div role="group" aria-labelledby="rating" className="flex gap-2.5">
        <button type="button" aria-pressed={helpful === true} onClick={() => setHelpful(true)} className={choice(true)}><ThumbsUp className="size-4.5" />Yes</button>
        <button type="button" aria-pressed={helpful === false} onClick={() => setHelpful(false)} className={choice(false)}><ThumbsDown className="size-4.5" />No</button>
      </div>
      {helpful !== null && (
        <>
          <textarea aria-label="Comment (optional)" maxLength={1000} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Anything you'd like to add? (optional)" className={cn(fieldClass, "resize-y py-3")} />
          {rate.isError && <FormError>{rate.error.message}</FormError>}
          <Button type="submit" loading={rate.isPending}>Send feedback</Button>
        </>
      )}
    </form>
  );
}

function Progress({ request }: { request: RequestDetail }) {
  const reply = request.messages.find((m) => m.sender_role === "admin");
  const closed = request.status === "resolved";
  const steps = [
    { label: "We received it", note: fullDate(request.created_at), done: true },
    { label: reply ? "Our team replied" : "Our team replies", note: reply ? fullDate(reply.created_at) : closed ? "Closed before a reply" : "Not yet", done: !!reply },
    { label: "Closed", note: closed ? "This request is closed" : "When you're happy with the answer", done: closed },
  ];
  return (
    <ol>
      {steps.map(({ label, note, done }, i) => (
        <li key={label} className="relative flex gap-3.5 pb-6 last:pb-0">
          {i < steps.length - 1 && <span aria-hidden className={cn("absolute top-7 bottom-0 left-3.25 w-0.5", steps[i + 1].done ? "bg-brand" : "bg-line")} />}
          <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border-2", done ? "border-brand bg-brand text-white" : "border-line bg-surface")}>{done && <Check aria-label="Done" className="size-4" />}</span>
          <div><p className={cn("font-semibold", !done && "text-subtle")}>{label}</p><p className="text-[15px] text-subtle">{note}</p></div>
        </li>
      ))}
    </ol>
  );
}

/** Remounts per request, so a half-written reply can never follow the customer to another one. */
export default function RequestPage({ user }: { user: CurrentUser }) {
  const { id } = useParams();
  return <RequestView key={id} id={Number(id)} user={user} />;
}

function RequestView({ id, user }: { id: number; user: CurrentUser }) {
  const client = useQueryClient();
  const [reply, setReply] = useState("");
  const images = useImages();
  const [progress, setProgress] = useState(0);
  const [closing, setClosing] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: requestKey(id),
    queryFn: () => api<RequestDetail>(`/customer/tickets/${id}`),
    enabled: Number.isInteger(id),
    refetchInterval: 15_000,
  });
  const request = query.data;
  useTitle(request?.subject ?? "Request");

  const refresh = () => Promise.all([
    client.invalidateQueries({ queryKey: requestKey(id) }),
    client.invalidateQueries({ queryKey: REQUESTS_KEY }),
  ]);
  const send = useMutation({
    mutationFn: () => { setProgress(0); return sendForm<Message>(`/customer/tickets/${id}/messages`, { body: reply }, images.files, setProgress); },
    onSuccess: async () => { setReply(""); images.clear(); await refresh(); },
    onError: refresh, // The team may have closed the request in the meantime.
  });
  const close = useMutation({
    mutationFn: () => api(`/customer/tickets/${id}/close`, "POST"),
    onSuccess: async () => { await refresh(); setClosing(false); },
  });

  useEffect(() => { if (request) markSeen(user.id, id, request.updated_at); }, [user.id, id, request?.updated_at]);

  // Open on the newest message, and follow the thread as messages arrive.
  const count = request?.messages.length ?? 0;
  useEffect(() => { if (thread.current) thread.current.scrollTop = thread.current.scrollHeight; }, [count]);

  const back = <Link to="/requests" className="mb-5 inline-flex items-center gap-2 rounded-md font-semibold text-muted hover:text-ink"><ArrowLeft className="size-4.5" />My requests</Link>;

  if (!request) {
    const missing = !Number.isInteger(id) || (query.error instanceof ApiError && [404, 422].includes(query.error.status));
    if (missing) return <>{back}<Notice role="alert" icon={CloudOff} title="We can't find that request">It may have been removed, or it belongs to another account.</Notice></>;
    if (query.isError) return <>{back}<Notice role="alert" icon={CloudOff} title="This request didn't load" action={<Button onClick={() => query.refetch()} loading={query.isFetching}>Try again</Button>}>{query.error.message}</Notice></>;
    return <>{back}<div role="status" aria-label="Loading conversation" className="space-y-4"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-96 rounded-card" /></div></>;
  }

  const closed = request.status === "resolved";
  const answered = request.messages.at(-1)?.sender_role === "admin";
  const ready = !!reply.trim() || !!images.items.length;
  const submit = (e: FormEvent) => { e.preventDefault(); if (ready && !send.isPending) send.mutate(); };

  return (
    <>
      {back}
      <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
        <h1 className="max-w-3xl min-w-0 text-3xl font-bold tracking-tight wrap-anywhere sm:text-4xl">{request.subject}</h1>
        <StatusPill status={request.status} />
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <Card>
          <div ref={thread} tabIndex={0} role="region" aria-label="Conversation" className="rounded-t-card p-5 sm:p-7 lg:max-h-[60vh] lg:overflow-y-auto">
            <ul aria-live="polite" className="space-y-6">{request.messages.map((m) => <Bubble key={m.id} message={m} />)}</ul>
          </div>
          {closed ? (
            <div className="rounded-b-card border-t bg-brand-soft/50 p-5 sm:p-7">
              <p className="text-lg font-semibold">This request is closed.</p>
              <p className="mt-1 text-muted">Need more help? <Link to="/requests/new" className="rounded-sm font-semibold text-brand underline underline-offset-4">Start a new request</Link></p>
              <Rating request={request} />
            </div>
          ) : (
            <form onSubmit={submit} className="border-t p-5 sm:p-7">
              <label htmlFor="reply" className="mb-2 block font-semibold">{answered ? "Reply to our team" : "Add a message"}</label>
              <textarea id="reply" maxLength={10_000} rows={3} value={reply} onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e); }}
                placeholder={answered ? "Write your reply" : "Remembered something else? Add it here"} className={cn(fieldClass, "field-sizing-content max-h-80 min-h-24 resize-y py-3.5 leading-relaxed")} />
              <div className="mt-3"><ImagePicker images={images} progress={progress} sending={send.isPending} /></div>
              {send.isError && <div className="mt-3"><FormError>{send.error.message}</FormError></div>}
              <div className="mt-3 flex items-center justify-between gap-4">
                <p className="text-[15px] text-subtle">{answered ? "Your reply goes straight to our team." : "Our team has your request. Replies appear here."}</p>
                <Button type="submit" loading={send.isPending} disabled={!ready}>{!send.isPending && <Send />}Send</Button>
              </div>
            </form>
          )}
        </Card>

        <aside className="space-y-5">
          <Card className="p-6"><h2 className="mb-5 text-lg font-semibold">Progress</h2><Progress request={request} /></Card>
          <Card className="p-6">
            <h2 className="mb-4 text-lg font-semibold">Details</h2>
            <dl className="space-y-3">
              {[["Number", `#${request.id}`], ["Category", titleCase(request.category)], ["Priority", titleCase(request.priority)], ["Last update", timeAgo(request.updated_at)]].map(([k, v]) =>
                <div key={k} className="flex justify-between gap-4"><dt className="text-subtle">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            </dl>
            {!closed && <Button variant="secondary" className="mt-6 w-full" onClick={() => setClosing(true)}><Check />Close request</Button>}
          </Card>
        </aside>
      </div>
      <Confirm open={closing} onOpenChange={setClosing} title="Close this request?" description="You can still read the conversation, but you can't add to it. If the problem comes back, start a new request."
        action="Close request" onConfirm={() => close.mutate()} loading={close.isPending} error={close.error?.message} />
    </>
  );
}
