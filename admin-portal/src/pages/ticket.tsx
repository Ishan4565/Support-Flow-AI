import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, Gauge, History, Info, Layers, Tags, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { CategoryTag, DemoTag, LanguageTag, PriorityBadge, Score, StatusBadge, Tag } from "@/components/badges";
import { Conversation } from "@/components/conversation";
import { Copilot } from "@/components/copilot";
import { Evidence } from "@/components/evidence";
import { Gallery } from "@/components/images";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/dialog";
import { Select } from "@/components/ui/form";
import { Card, CardHeader, ErrorState, Skeleton, Tooltip } from "@/components/ui/primitives";
import { api, ApiError, useAction } from "@/lib/api";
import { useShortcuts } from "@/lib/shortcuts";
import { CATEGORIES, PRIORITIES, STATUSES, type Feedback, type KBHit, type QueueState, type SimilarTicket, type TicketDetail } from "@/lib/types";
import { fullDate, timeAgo, titleCase } from "@/lib/utils";

function describe(f: Feedback): ReactNode {
  switch (f.kind) {
    case "category_correction": return <>Category changed from {titleCase(f.old_value!)} to <b className="font-medium text-foreground">{titleCase(f.new_value!)}</b></>;
    case "priority_correction": return <>Priority changed from {titleCase(f.old_value!)} to <b className="font-medium text-foreground">{titleCase(f.new_value!)}</b></>;
    case "approved": return f.edited ? "Reply approved with edits" : "Reply approved";
    case "rejected": return "Draft rejected";
    case "rating": return f.helpful ? "Suggestion marked helpful" : "Suggestion marked not helpful";
    case "customer_rating": return f.helpful ? "Customer was satisfied" : "Customer was not satisfied";
  }
}

function Triage({ ticket }: { ticket: TicketDetail }) {
  const p = ticket.prediction;
  const correct = useAction((change: { category?: string; priority?: string }) => api(`/tickets/${ticket.id}/corrections`, "POST", change), "Correction saved");
  return (
    <Card>
      <CardHeader title="Category" icon={Tags}><Tooltip content={`Predicted by ${p.model_version}. The score is the model's own probability, not a guarantee of being right.`}><button type="button" aria-label="About the model score" className="rounded-sm text-subtle"><Info className="size-4" /></button></Tooltip></CardHeader>
      <div className="px-4 pb-4">
        <Select label="Category" value={ticket.category} disabled={correct.isPending} onValueChange={(category) => correct.mutate({ category })} options={CATEGORIES.map((c) => ({ value: c, label: titleCase(c) }))} />
        {ticket.category !== p.category && <p className="mt-2 text-xs text-subtle">Corrected by an agent. The model predicted {titleCase(p.category)}.</p>}
        {p.needs_review && ticket.category === p.category && <p className="mt-2 text-xs text-warning">Low model score. Check that this is right.</p>}
        <ul className="mt-4 space-y-2">
          {p.alternatives.map((a) => <li key={a.category} className="flex items-center justify-between text-[13px] text-muted">{titleCase(a.category)}<Score value={a.score} label="Model score" /></li>)}
        </ul>
        <p className="mt-3 flex items-center justify-between border-t pt-3 text-[13px] text-muted">Likely issue<Tag>{titleCase(p.intent)}</Tag></p>
      </div>
      <div className="border-t">
        <CardHeader title="Priority" icon={Gauge}><Tooltip content="Estimated by fixed, visible rules. This is not a trained prediction."><span tabIndex={0} className="rounded-sm"><Tag>Rule-based</Tag></span></Tooltip></CardHeader>
        <div className="px-4 pb-4">
          <Select label="Priority" value={ticket.priority} disabled={correct.isPending} onValueChange={(priority) => correct.mutate({ priority })} options={PRIORITIES.map((v) => ({ value: v, label: <PriorityBadge priority={v} /> }))} />
          {ticket.priority !== p.priority && <p className="mt-2 text-xs text-subtle">Corrected by an agent. The rules gave {titleCase(p.priority)}.</p>}
          <ul className="mt-4 space-y-2 text-[13px] text-muted">
            {p.priority_reasons.length ? p.priority_reasons.map((r) => <li key={r.rule} className="flex justify-between gap-3">{r.rule}<span className="font-mono text-xs tabular-nums">{r.points > 0 ? "+" : ""}{r.points}</span></li>) : <li>No urgency signals found.</li>}
            <li className="flex justify-between border-t pt-2 text-foreground">Total<span className="font-mono text-xs tabular-nums">{p.priority_points}</span></li>
          </ul>
        </div>
      </div>
    </Card>
  );
}

function Related<T>({ title, icon, ticketId, kind, empty, render }: { title: string; icon: typeof Layers; ticketId: string; kind: "knowledge" | "similar"; empty: string; render: (item: T) => ReactNode }) {
  const query = useQuery({ queryKey: ["ticket", ticketId, kind], queryFn: () => api<T[]>(`/tickets/${ticketId}/${kind}`) });
  return (
    <Card>
      <CardHeader title={title} icon={icon} />
      {query.isPending && <div className="space-y-2 px-4 pb-4"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
      {query.isError && <p className="px-4 pb-4 text-[13px] text-muted">{query.error.message}</p>}
      {query.data?.length === 0 && <p className="px-4 pb-4 text-[13px] leading-relaxed text-subtle">{empty}</p>}
      {!!query.data?.length && <ul className="divide-y border-t">{query.data.map(render)}</ul>}
    </Card>
  );
}

/** Remounts per ticket, so a half-written reply can never follow you to another customer. */
export default function TicketPage() {
  const { id } = useParams();
  return <TicketView key={id} id={id!} />;
}

function TicketView({ id }: { id: string }) {
  const [reply, setReply] = useState("");
  const replyBox = useRef<HTMLTextAreaElement>(null);
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const query = useQuery({ queryKey: ["ticket", id], queryFn: () => api<TicketDetail>(`/tickets/${id}`), refetchInterval: 15_000 });
  const setStatus = useAction((status: string) => api(`/tickets/${id}`, "PATCH", { status }), "Status updated");
  const remove = useAction(() => api(`/tickets/${id}`, "DELETE"), "Ticket deleted", ["ticket", id]);
  const state = useLocation().state as QueueState | null;
  const inbox = `/inbox${state?.search ? `?${state.search}` : ""}`;
  const position = state?.queue.indexOf(Number(id)) ?? -1;
  const step = (by: number) => {
    const next = position < 0 ? undefined : state?.queue[position + by];
    return next === undefined ? undefined : () => navigate(`/inbox/${next}`, { state });
  };
  const previous = step(-1), next = step(1);
  useShortcuts({ k: previous, j: next, r: () => replyBox.current?.focus(), u: () => navigate(inbox) });
  const missing = query.error instanceof ApiError && query.error.status === 404;

  if (query.isPending) return <div role="status" aria-label="Loading ticket" className="space-y-4"><Skeleton className="h-14 w-96 max-w-full" /><div className="grid gap-4 lg:grid-cols-[1fr_20rem]"><Skeleton className="h-96" /><Skeleton className="h-96" /></div></div>;
  // A failed background refresh keeps the page, so unsaved edits are never lost.
  if (query.isError && (missing || !query.data)) return (
    <div className="py-24"><ErrorState error={query.error} retry={missing ? undefined : () => query.refetch()} /><p className="text-center"><Button asChild size="sm"><Link to={inbox}>Back to inbox</Link></Button></p></div>
  );
  const t = query.data;
  // The first message is the ticket text itself, so its images belong with it.
  const opening = t.messages[0]?.sender_role === "customer" && t.messages[0].body === t.message ? t.messages[0].attachments : [];
  const useDraft = (text: string) => {
    setReply((current) => (current.trim() ? `${current.trimEnd()}\n\n${text}` : text));
    replyBox.current?.focus();
  };
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-3">
        <Link to={inbox} className="inline-flex items-center gap-1.5 rounded-sm text-[13px] text-muted hover:text-foreground"><ArrowLeft className="size-3.5" />Inbox</Link>
        {position >= 0 && (
          <nav aria-label="Ticket queue" className="flex items-center gap-1 text-xs text-subtle">
            <span className="mr-1 tabular-nums">{position + 1} of {state!.queue.length}</span>
            <Button variant="ghost" size="icon" aria-label="Previous ticket" title="Previous (K)" disabled={!previous} onClick={previous}><ChevronLeft /></Button>
            <Button variant="ghost" size="icon" aria-label="Next ticket" title="Next (J)" disabled={!next} onClick={next}><ChevronRight /></Button>
          </nav>
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight wrap-anywhere">{t.subject}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-subtle"><span className="font-mono text-xs">#{t.id}</span><span title={fullDate(t.created_at)}>Received {timeAgo(t.created_at)} by {t.channel}</span>{t.writing && <LanguageTag {...t.writing} />}{t.is_demo && <DemoTag />}</div>
        </div>
        <div className="flex gap-2">
          {t.status !== "resolved" && <Button onClick={() => setStatus.mutate("resolved")} disabled={setStatus.isPending}><Check />Resolve</Button>}
          <Select label="Ticket status" className="w-36" value={t.status} disabled={setStatus.isPending} onValueChange={(v) => setStatus.mutate(v)} options={STATUSES.map((s) => ({ value: s, label: <StatusBadge status={s} /> }))} />
          <Button variant="ghost" size="icon" className="size-9" aria-label="Delete ticket" onClick={() => setDeleting(true)}><Trash2 /></Button>
        </div>
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem]">
        {/* Conversation and draft are stacked, and side by side on wide screens. */}
        <div className="grid min-w-0 items-start gap-3 2xl:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">{t.customer_name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>
              <div className="min-w-0"><p className="truncate font-medium">{t.customer_name}</p>{t.customer_email && <p className="truncate text-[13px] text-subtle">{t.customer_email}</p>}</div>
            </div>
            <p className="mt-3 leading-relaxed whitespace-pre-wrap wrap-anywhere">{t.message}</p>
            <Gallery images={opening} className="mt-3" />
            {t.resolution && <div className="mt-5 rounded-md border bg-background/50 px-4 py-3"><h2 className="text-xs font-medium text-good">Resolution</h2><p className="mt-1 text-[13px] leading-relaxed text-muted">{t.resolution}</p></div>}
          </Card>
          <Conversation ticket={t} text={reply} onTextChange={setReply} inputRef={replyBox} />
        </div>
        <div className="min-w-0 space-y-3">
          <Evidence ticket={t} />
          <Copilot ticket={t} onUse={t.customer_id !== null && !t.is_demo ? useDraft : undefined} />
          {!!t.feedback.length && (
            <Card>
              <CardHeader title="Activity" icon={History} />
              <ul className="space-y-3 px-4 pb-4">{t.feedback.map((f) => <li key={f.id} className="flex justify-between gap-4 text-[13px] text-muted"><span>{describe(f)}{f.comment && <span className="mt-0.5 block text-subtle">“{f.comment}”</span>}</span><time dateTime={f.created_at} title={fullDate(f.created_at)} className="shrink-0 text-xs text-subtle">{timeAgo(f.created_at)}</time></li>)}</ul>
            </Card>
          )}
        </div>
        </div>
        <div className="min-w-0 space-y-3">
          <Triage ticket={t} />
          <Related<KBHit> title="Knowledge base" icon={BookOpen} ticketId={id} kind="knowledge" empty="No articles are close enough to this ticket."
            render={(h) => <li key={h.entry_id} className="px-4 py-2.5"><div className="flex items-start justify-between gap-3"><p className="text-[13px] font-medium">{h.title}</p><Score value={h.score} label="Similarity" /></div><p className="mt-1 line-clamp-3 text-[13px] leading-relaxed text-subtle">{h.passage}</p>{!h.is_evidence && <p className="mt-1.5 text-xs text-subtle italic">Weak match, not used in drafts</p>}</li>} />
          <Related<SimilarTicket> title="Similar tickets" icon={Layers} ticketId={id} kind="similar" empty="No earlier tickets are close enough to this one."
            render={(s) => <li key={s.id}><Link to={`/inbox/${s.id}`} className="block px-4 py-2.5 transition-colors hover:bg-raised"><div className="flex items-start justify-between gap-3"><p className="text-[13px] font-medium">{s.subject}</p><Score value={s.score} label="Similarity" /></div><p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-subtle">{s.resolution ?? s.message}</p><div className="mt-2 flex items-center gap-3"><CategoryTag category={s.category} /><StatusBadge status={s.status} /></div></Link></li>} />
        </div>
      </div>
      <Confirm open={deleting} onOpenChange={setDeleting} title="Delete this ticket?" description="The ticket, its conversation, drafts and feedback are permanently deleted." action="Delete ticket" loading={remove.isPending} onConfirm={() => remove.mutate(undefined, { onSuccess: () => navigate(inbox) })} />
    </>
  );
}
