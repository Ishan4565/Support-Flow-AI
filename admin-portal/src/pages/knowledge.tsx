import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BookOpen, CircleQuestionMark, FileText, FileUp, Pencil, Plus, RefreshCw, Search, SearchX, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { DemoTag, Score, Tag } from "@/components/badges";
import { Button } from "@/components/ui/button";
import { Confirm, Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { api, useAction } from "@/lib/api";
import type { KBEntry, KBHit } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

const KINDS = [{ value: "faq", label: "FAQ" }, { value: "document", label: "Document" }];
const EMPTY = { title: "", content: "", kind: "faq" };
const MAX_CHARS = 100_000;

function EntryDialog({ open, onOpenChange, entry }: { open: boolean; onOpenChange: (o: boolean) => void; entry?: KBEntry }) {
  const [form, setForm] = useState(entry ? { title: entry.title, content: entry.content, kind: entry.kind as string } : EMPTY);
  const file = useRef<HTMLInputElement>(null);
  const save = useAction(() => (entry ? api<KBEntry>(`/kb/${entry.id}`, "PUT", form) : api<KBEntry>("/kb", "POST", form)), (e) => `Indexed as ${e.chunk_count} ${e.chunk_count === 1 ? "passage" : "passages"}`);
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(undefined, { onSuccess: () => { onOpenChange(false); setForm(EMPTY); } }); };
  const readFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const content = await f.text();
    if (content.length > MAX_CHARS) return void toast.error("That file is over 100,000 characters. Split it into smaller documents.");
    setForm({ kind: "document", title: f.name.replace(/\.[^.]+$/, "").slice(0, 200), content });
  };
  const doc = form.kind === "document";
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={entry ? "Edit article" : "Add to knowledge base"} description="Write it as you would say it to a customer. Drafts may quote it word for word." className="max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-40"><Field label="Type">{(id) => <Select id={id} label="Type" value={form.kind} onValueChange={(kind) => setForm((f) => ({ ...f, kind }))} options={KINDS} />}</Field></div>
          <input ref={file} type="file" accept=".txt,.md,text/plain,text/markdown" className="hidden" onChange={readFile} aria-label="Import text file" />
          <Button onClick={() => file.current?.click()}><FileUp />Import .txt or .md</Button>
        </div>
        <Field label={doc ? "Title" : "Question"}>{(id) => <Input id={id} required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />}</Field>
        <Field label={doc ? "Content" : "Answer"} hint={doc ? "Separate topics with a blank line" : undefined}>{(id) => <Textarea id={id} required minLength={10} maxLength={MAX_CHARS} rows={doc ? 12 : 6} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />}</Field>
        <div className="flex justify-end gap-2"><Button onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" variant="primary" loading={save.isPending}>Save and index</Button></div>
      </form>
    </Dialog>
  );
}

function Entry({ entry, onEdit, onDelete }: { entry: KBEntry; onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const reindex = useAction(() => api(`/kb/${entry.id}/reindex`, "POST"), "Article re-indexed");
  const Icon = entry.kind === "faq" ? CircleQuestionMark : FileText;
  return (
    <li className="flex gap-3.5 px-4 py-4">
      <Icon className="mt-0.5 size-4 shrink-0 text-accent" aria-label={entry.kind === "faq" ? "FAQ" : "Document"} />
      <div className="min-w-0 flex-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="block w-full rounded-sm text-left">
          <span className="font-medium wrap-anywhere">{entry.title}</span>
          <span className={cn("mt-1 block text-[13px] leading-relaxed wrap-anywhere text-muted", open ? "whitespace-pre-wrap" : "line-clamp-2")}>{entry.content}</span>
        </button>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
          <span>{entry.chunk_count} {entry.chunk_count === 1 ? "passage" : "passages"}</span><span>{entry.indexed_at ? `Indexed ${timeAgo(entry.indexed_at)}` : "Not indexed"}</span>{entry.is_demo && <DemoTag />}
        </div>
      </div>
      <div className="flex shrink-0">
        <Button variant="ghost" size="icon" aria-label={`Edit ${entry.title}`} title="Edit" onClick={onEdit}><Pencil /></Button>
        <Button variant="ghost" size="icon" aria-label={`Re-index ${entry.title}`} title="Re-index" disabled={reindex.isPending} onClick={() => reindex.mutate()}><RefreshCw className={cn(reindex.isPending && "animate-spin")} /></Button>
        <Button variant="ghost" size="icon" aria-label={`Delete ${entry.title}`} title="Delete" onClick={onDelete}><Trash2 /></Button>
      </div>
    </li>
  );
}

export default function Knowledge() {
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<KBEntry | null>(null);
  const [editing, setEditing] = useState<KBEntry | null>(null);
  const [term, setTerm] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { const timer = setTimeout(() => setQ(term.trim()), 300); return () => clearTimeout(timer); }, [term]);
  const entries = useQuery({ queryKey: ["kb"], queryFn: () => api<KBEntry[]>("/kb") });
  const searching = q.length >= 2;
  const hits = useQuery({ queryKey: ["kb-search", q], queryFn: () => api<KBHit[]>(`/kb/search?q=${encodeURIComponent(q)}`), enabled: searching, placeholderData: keepPreviousData });
  const reindex = useAction(() => api<{ entries: number; passages: number }>("/kb/reindex", "POST"), (r) => `Re-indexed ${r.entries} articles`);
  const remove = useAction((id: number) => api(`/kb/${id}`, "DELETE"), "Article deleted");
  const passages = entries.data?.reduce((n, e) => n + e.chunk_count, 0) ?? 0;
  return (
    <>
      <PageHeader title="Knowledge base" description={entries.data ? `${entries.data.length} articles, ${passages} searchable passages` : "The evidence behind every suggested reply."}>
        {!!entries.data?.length && <Button onClick={() => reindex.mutate()} loading={reindex.isPending}>{!reindex.isPending && <RefreshCw />}Re-index all</Button>}
        <Button variant="primary" onClick={() => setAdding(true)}><Plus />Add article</Button>
      </PageHeader>
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-subtle" />
        <Input type="search" aria-label="Search knowledge base" className="pl-9" placeholder="Search by meaning, for example: my parcel is lost" value={term} maxLength={500} onChange={(e) => setTerm(e.target.value)} />
      </div>
      <Card>
        {searching ? (
          <>
            {hits.isPending && <div role="status" aria-label="Searching" className="space-y-3 p-5"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
            {hits.isError && <ErrorState error={hits.error} retry={() => hits.refetch()} />}
            {hits.data?.length === 0 && <EmptyState icon={SearchX} title="Nothing close enough" description="No article is similar in meaning to this search. It may be a gap worth filling." />}
            <ul className="divide-y">{hits.data?.map((h) => (
              <li key={h.entry_id} className="px-4 py-4"><div className="flex items-start justify-between gap-4"><p className="font-medium">{h.title}</p><Score value={h.score} label="Similarity" /></div><p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted">{h.passage}</p>{!h.is_evidence && <Tag className="mt-2">Weak match</Tag>}</li>
            ))}</ul>
          </>
        ) : (
          <>
            {entries.isPending && <div role="status" aria-label="Loading articles" className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>}
            {entries.isError && <ErrorState error={entries.error} retry={() => entries.refetch()} />}
            {entries.data?.length === 0 && <EmptyState icon={BookOpen} title="No articles yet" description="Add FAQs and policies. Suggested replies use only what is written here."><Button size="sm" variant="primary" onClick={() => setAdding(true)}>Add an article</Button></EmptyState>}
            <ul className="divide-y">{entries.data?.map((e) => <Entry key={e.id} entry={e} onEdit={() => setEditing(e)} onDelete={() => setTarget(e)} />)}</ul>
          </>
        )}
      </Card>
      <EntryDialog open={adding} onOpenChange={setAdding} />
      {editing && <EntryDialog key={editing.id} open entry={editing} onOpenChange={(o) => !o && setEditing(null)} />}
      <Confirm open={!!target} onOpenChange={(o) => !o && setTarget(null)} title="Delete this article?" description={`“${target?.title ?? ""}” will no longer be used in search or drafts.`} action="Delete article" loading={remove.isPending} onConfirm={() => target && remove.mutate(target.id, { onSuccess: () => setTarget(null) })} />
    </>
  );
}
