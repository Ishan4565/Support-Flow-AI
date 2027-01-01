import { MessagesSquare, Send } from "lucide-react";
import { useState, type FormEvent, type RefObject } from "react";
import { languageName } from "@/components/badges";
import { Gallery, ImagePicker } from "@/components/images";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { Card, CardHeader } from "@/components/ui/primitives";
import { useAction } from "@/lib/api";
import type { Message, TicketDetail } from "@/lib/types";
import { send as sendForm, useImages } from "@/lib/upload";
import { cn, fullDate, timeAgo } from "@/lib/utils";

interface Props {
  ticket: TicketDetail;
  text: string;
  onTextChange: (text: string) => void;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}

export function Conversation({ ticket, text, onTextChange, inputRef }: Props) {
  const images = useImages();
  const [progress, setProgress] = useState(0);
  const ready = !!text.trim() || !!images.items.length;
  const send = useAction(() => { setProgress(0); return sendForm<Message>(`/admin/tickets/${ticket.id}/messages`, { body: text }, images.files, setProgress); }, "Reply sent to the customer");
  // The opening message is already shown at the top of the ticket.
  const messages = ticket.messages.filter((m, i) => !(i === 0 && m.sender_role === "customer" && m.body === ticket.message));
  const submit = (e: FormEvent) => { e.preventDefault(); if (ready && !send.isPending) send.mutate(undefined, { onSuccess: () => { onTextChange(""); images.clear(); } }); };
  const reachable = ticket.customer_id !== null && !ticket.is_demo;
  return (
    <Card>
      <CardHeader title="Conversation" icon={MessagesSquare} description={reachable ? "Replies appear in the customer's portal." : undefined} />
      {!!messages.length && (
        <ul className="space-y-3 border-t px-4 py-3">
          {messages.map((m) => (
            <li key={m.id} className={cn("max-w-[85%] rounded-lg border px-4 py-3", m.sender_role === "admin" ? "ml-auto bg-accent-soft" : "bg-background/50")}>
              <div className="mb-1 flex justify-between gap-4 text-xs text-subtle"><span className="font-medium text-muted">{m.sender_role === "admin" ? "Support team" : ticket.customer_name}{m.language && m.script && <span className="ml-2 font-normal text-subtle">{languageName(m.language, m.script)}</span>}</span><time dateTime={m.created_at} title={fullDate(m.created_at)}>{timeAgo(m.created_at)}</time></div>
              {m.body && <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">{m.body}</p>}
              <Gallery images={m.attachments} className={cn(m.body && "mt-2.5")} />
            </li>
          ))}
        </ul>
      )}
      {reachable ? (
        <form onSubmit={submit} className="border-t p-4">
          {!messages.length && <p className="mb-3 text-[13px] text-subtle">No replies yet.</p>}
          <Textarea ref={inputRef} aria-label="Reply to customer" maxLength={10000} value={text} onChange={(e) => onTextChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e); }} placeholder="Write a reply. Ctrl+Enter sends it." className="field-sizing-content" />
          <div className="mt-2"><ImagePicker images={images} progress={progress} sending={send.isPending} /></div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-subtle">{ticket.status === "resolved" ? "Sending reopens this ticket as Pending." : "Sending sets the ticket to Pending."}</p>
            <Button type="submit" variant="primary" loading={send.isPending} disabled={!ready}>{!send.isPending && <Send />}Send reply</Button>
          </div>
        </form>
      ) : (
        <p className="px-4 pb-4 text-[13px] leading-relaxed text-subtle">{ticket.is_demo ? "This is a synthetic demo ticket, so there is no customer to reply to." : "This customer has no portal account. Copy an approved reply and send it through the original channel."}</p>
      )}
    </Card>
  );
}
