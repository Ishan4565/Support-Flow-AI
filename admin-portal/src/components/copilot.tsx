import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Check, CircleAlert, CircleCheck, CircleX, Copy, Languages, RefreshCw, Reply, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { languageName, Score, Tag } from "@/components/badges";
import { Button } from "@/components/ui/button";
import { Confirm, Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/form";
import { Card, CardHeader } from "@/components/ui/primitives";
import { api, useAction } from "@/lib/api";
import type { Suggestion, TicketDetail } from "@/lib/types";
import { cn, fullDate } from "@/lib/utils";

/** `onUse` puts an approved draft in the reply box. It is absent when the customer can't be reached here. */
export function Copilot({ ticket, onUse }: { ticket: TicketDetail; onUse?: (text: string) => void }) {
  const current = ticket.responses.at(0);
  const [text, setText] = useState(current?.text ?? "");
  const [rejecting, setRejecting] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => { setText(current?.text ?? ""); }, [current?.id]);

  const generate = useAction(() => api<Suggestion>(`/tickets/${ticket.id}/suggestion`, "POST"));
  const save = useAction(() => api(`/responses/${current!.id}`, "PATCH", { text }), "Draft saved");
  const approve = useAction(() => api(`/responses/${current!.id}/approve`, "POST", { text }), onUse ? "Reply approved. Use it in the conversation to send it." : "Reply approved. Copy it into your helpdesk to send it.");
  const reject = useAction(() => api(`/responses/${current!.id}/reject`, "POST", { reason: reason.trim() || null }), "Draft rejected");
  const rate = useAction((helpful: boolean) => api(`/tickets/${ticket.id}/feedback`, "POST", { helpful }), "Feedback saved");

  const draft = current?.status === "draft" ? current : undefined;
  const dirty = !!draft && text !== draft.text;
  const edited = !!draft && text.trim() !== draft.original_text.trim();
  const busy = generate.isPending || save.isPending || approve.isPending || reject.isPending;
  const rating = ticket.feedback.find((f) => f.kind === "rating")?.helpful;
  const regenerate = () => { setReplacing(false); generate.mutate(); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(current!.text); toast.success("Reply copied"); }
    catch { toast.error("Your browser blocked copying. Select the text and copy it manually."); }
  };

  return (
    <Card>
      <CardHeader title="Suggested reply" icon={Sparkles} description="A draft for you to review. It is never sent automatically.">
        {current && <Tag className="mt-0.5">{current.generator === "llm" ? current.generator_detail : "Template draft"}</Tag>}
      </CardHeader>
      <div className="px-4 pb-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={current ? `${current.id}-${current.status}` : "none"} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {!current && (
              <div className="rounded-md border border-dashed border-border-strong px-6 py-9 text-center">
                <p className="mx-auto max-w-sm text-[13px] leading-relaxed text-muted">Draft a reply from the knowledge-base articles that match this ticket. If none match closely enough, the draft says so.</p>
                <Button variant="primary" className="mt-4" loading={generate.isPending} onClick={() => generate.mutate()}>{!generate.isPending && <Sparkles />}{generate.isPending ? "Drafting" : "Draft a reply"}</Button>
              </div>
            )}

            {current && current.language && current.script && (
              <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                <span className="inline-flex items-center gap-1.5"><Languages className="size-3.5 text-subtle" />Written in {languageName(current.language, current.script)}</span>
                {!!current.image_count && <span>Uses AI observations from {current.image_count} image{current.image_count === 1 ? "" : "s"}</span>}
                {current.generator === "template" && current.generator_detail && <span className="text-subtle">{current.generator_detail}.</span>}
              </p>
            )}
            {draft && ticket.writing && draft.language && (draft.language !== ticket.writing.language || draft.script !== ticket.writing.script) && (
              <p role="status" className="mb-3 rounded-md border border-warning/25 bg-warning/8 px-3 py-2.5 text-[13px] leading-relaxed">The customer now writes in {languageName(ticket.writing.language, ticket.writing.script)}. Regenerate the draft to match.</p>
            )}

            {current && !current.evidence_sufficient && (
              <p className="mb-3 flex gap-2 rounded-md border border-warning/25 bg-warning/8 px-3 py-2.5 text-[13px] leading-relaxed text-foreground">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" /><span><strong className="font-medium">Not enough evidence.</strong> No article could be used for this ticket, so the draft makes no claims about policy. Add what you know before approving.</span>
              </p>
            )}

            {draft && (
              <>
                <Textarea aria-label="Suggested reply" value={text} onChange={(e) => setText(e.target.value)} maxLength={10000} className="field-sizing-content min-h-56" />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button variant="primary" onClick={() => approve.mutate()} loading={approve.isPending} disabled={busy || !text.trim()}>{!approve.isPending && <Check />}{edited ? "Approve edited reply" : "Approve"}</Button>
                  <Button onClick={() => setRejecting(true)} disabled={busy}>Reject</Button>
                  {dirty && <Button variant="ghost" onClick={() => save.mutate()} loading={save.isPending} disabled={busy || !text.trim()}>Save draft</Button>}
                  <Button variant="ghost" className="ml-auto" disabled={busy} loading={generate.isPending} onClick={() => (edited ? setReplacing(true) : generate.mutate())}>{!generate.isPending && <RefreshCw />}Regenerate</Button>
                </div>
              </>
            )}

            {current && !draft && (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                  {current.status === "approved" ? <CircleCheck className="size-4 text-good" /> : <CircleX className="size-4 text-critical" />}
                  <span>{current.status === "approved" ? (current.text.trim() !== current.original_text.trim() ? "Approved with edits" : "Approved") : "Rejected"} {current.reviewed_at && fullDate(current.reviewed_at)}</span>
                </div>
                <p className={cn("rounded-md border bg-background/50 px-4 py-3.5 leading-relaxed whitespace-pre-wrap", current.status === "rejected" && "text-subtle")}>{current.text}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {current.status === "approved" && <>{onUse && <Button variant="primary" onClick={() => onUse(current.text)}><Reply />Use in reply</Button>}<Button variant={onUse ? "secondary" : "primary"} onClick={copy}><Copy />Copy reply</Button></>}
                  <Button onClick={() => generate.mutate()} loading={generate.isPending}>{!generate.isPending && <RefreshCw />}Draft another</Button>
                </div>
              </>
            )}

            {!!current?.sources.length && (
              <div className="mt-5 border-t pt-4">
                <h3 className="mb-2 text-xs font-medium text-subtle">Sources used in this draft</h3>
                <ul className="space-y-2">
                  {current.sources.map((s) => (
                    <li key={s.entry_id} className="flex items-center gap-2.5 text-[13px]"><BookOpen className="size-3.5 shrink-0 text-accent" /><span className="min-w-0 flex-1 truncate" title={s.passage}>{s.title}</span><Score value={s.score} label="Similarity" /></li>
                  ))}
                </ul>
              </div>
            )}
            {current && (
              <div className="mt-4 flex items-center gap-1 border-t pt-3 text-[13px] text-muted">
                <span className="mr-auto">Was this suggestion helpful?</span>
                <Button variant="ghost" size="icon" aria-label="Helpful" aria-pressed={rating === true} disabled={rate.isPending || rating === true} className={cn(rating === true && "text-good disabled:opacity-100")} onClick={() => rate.mutate(true)}><ThumbsUp /></Button>
                <Button variant="ghost" size="icon" aria-label="Not helpful" aria-pressed={rating === false} disabled={rate.isPending || rating === false} className={cn(rating === false && "text-critical disabled:opacity-100")} onClick={() => rate.mutate(false)}><ThumbsDown /></Button>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <Dialog open={rejecting} onOpenChange={setRejecting} title="Reject this draft?" description="Your reason is stored with the ticket and counted in analytics.">
        <Field label="Reason" hint="Optional">{(id) => <Textarea id={id} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: quotes the wrong policy" />}</Field>
        <div className="mt-4 flex justify-end gap-2"><Button onClick={() => setRejecting(false)}>Cancel</Button><Button variant="danger" loading={reject.isPending} onClick={() => reject.mutate(undefined, { onSuccess: () => { setRejecting(false); setReason(""); } })}>Reject draft</Button></div>
      </Dialog>
      <Confirm open={replacing} onOpenChange={setReplacing} title="Replace your edits?" description="Regenerating discards the changes you made to this draft." action="Replace draft" onConfirm={regenerate} />
    </Card>
  );
}
