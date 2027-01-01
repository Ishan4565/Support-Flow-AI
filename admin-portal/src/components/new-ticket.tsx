import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { api, useAction } from "@/lib/api";
import { CHANNELS, type TicketDetail } from "@/lib/types";
import { titleCase } from "@/lib/utils";

const EMPTY = { customer_name: "", customer_email: "", subject: "", message: "", channel: "email" };

export function NewTicketDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [form, setForm] = useState(EMPTY);
  const navigate = useNavigate();
  const set = (key: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const create = useAction(
    () => api<TicketDetail>("/tickets", "POST", { ...form, customer_email: form.customer_email.trim() || null }),
    (t) => `Ticket #${t.id} classified as ${titleCase(t.category)}`,
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(undefined, { onSuccess: (t) => { onOpenChange(false); setForm(EMPTY); navigate(`/inbox/${t.id}`); } });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New ticket" description="The ticket is classified and prioritised as soon as you save it.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer name">{(id) => <Input id={id} required maxLength={120} value={form.customer_name} onChange={set("customer_name")} />}</Field>
          <Field label="Email" hint="Optional">{(id) => <Input id={id} type="email" maxLength={200} value={form.customer_email} onChange={set("customer_email")} />}</Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <Field label="Subject">{(id) => <Input id={id} required maxLength={200} value={form.subject} onChange={set("subject")} />}</Field>
          <Field label="Channel">{(id) => <Select id={id} label="Channel" value={form.channel} onValueChange={(channel) => setForm((f) => ({ ...f, channel }))} options={CHANNELS.map((c) => ({ value: c, label: titleCase(c) }))} />}</Field>
        </div>
        <Field label="Message">{(id) => <Textarea id={id} required minLength={5} maxLength={8000} rows={6} value={form.message} onChange={set("message")} placeholder="Paste the customer's message" />}</Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" loading={create.isPending}>Create ticket</Button>
        </div>
      </form>
    </Dialog>
  );
}
