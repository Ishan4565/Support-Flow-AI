import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Eye, Inbox as InboxIcon, Search, SearchX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CategoryTag, DemoTag, PriorityBadge, StatusBadge } from "@/components/badges";
import { useNewTicket } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card, EmptyState, ErrorState, Kbd, PageHeader, Skeleton, Tooltip } from "@/components/ui/primitives";
import { api, useAction } from "@/lib/api";
import { useShortcuts } from "@/lib/shortcuts";
import { CATEGORIES, PRIORITIES, STATUSES, type Page, type QueueState, type Ticket } from "@/lib/types";
import { cn, fullDate, timeAgo, titleCase } from "@/lib/utils";

const PAGE_SIZE = 25;
const FILTERS = [
  { key: "priority", all: "Any priority", values: PRIORITIES },
  { key: "category", all: "Any category", values: CATEGORIES },
] as const;
const SORTS = [{ value: "newest", label: "Newest first" }, { value: "oldest", label: "Oldest first" }, { value: "priority", label: "Highest priority" }];
const STATUS_OPTIONS = STATUSES.map((s) => ({ value: s, label: <StatusBadge status={s} /> }));

export default function InboxPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const openNew = useNewTicket();
  const search = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(-1);
  const q = params.get("q") ?? "";
  const [term, setTerm] = useState(q);
  const status = params.get("status") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const update = (changes: Record<string, string>) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    next.delete("page");
    for (const [k, v] of Object.entries(changes)) if (v) next.set(k, v); else next.delete(k);
    return next;
  }, { replace: true });

  useEffect(() => setTerm(q), [q]);
  useEffect(() => {
    if (term.trim() === q) return;
    const timer = setTimeout(() => update({ q: term.trim() }), 250);
    return () => clearTimeout(timer);
  }, [term]);

  const query = new URLSearchParams(params);
  query.set("page", String(page));
  query.set("page_size", String(PAGE_SIZE));
  const tickets = useQuery({ queryKey: ["tickets", query.toString()], queryFn: () => api<Page<Ticket>>(`/tickets?${query}`), placeholderData: keepPreviousData, refetchInterval: 30_000 });
  const counts = useQueries({ queries: ["", ...STATUSES].map((s) => ({
    queryKey: ["tickets", "count", s], queryFn: () => api<Page<Ticket>>(`/tickets?page_size=1${s && `&status=${s}`}`), refetchInterval: 30_000,
  })) });
  const setStatus = useAction((v: { id: number; status: string }) => api(`/tickets/${v.id}`, "PATCH", { status: v.status }), "Status updated");

  const items = tickets.data?.items ?? [];
  const filtered = !!q || !!status || FILTERS.some((f) => params.get(f.key));
  const total = tickets.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // Lets the ticket page step through this list and return to the same view.
  const queue: QueueState = { queue: items.map((t) => t.id), search: params.toString() };
  const open = (t: Ticket) => navigate(`/inbox/${t.id}`, { state: queue });

  useEffect(() => setActive(-1), [query.toString()]);
  const move = (step: number) => {
    const next = Math.min(items.length - 1, Math.max(0, active + step));
    setActive(next);
    document.getElementById(`ticket-${items[next]?.id}`)?.scrollIntoView({ block: "nearest" });
  };
  useShortcuts({
    "/": () => search.current?.focus(),
    j: () => move(1), ArrowDown: () => move(1),
    k: () => move(-1), ArrowUp: () => move(-1),
    Enter: items[active] && (() => open(items[active])),
  });

  return (
    <>
      <PageHeader title="Inbox" description={tickets.data ? `${total} ${total === 1 ? "ticket" : "tickets"}${filtered ? " match your filters" : ""}` : "Loading tickets"}>
        <p className="hidden items-center gap-3 text-xs text-subtle xl:flex"><span><Kbd>J</Kbd> <Kbd>K</Kbd> move</span><span><Kbd>Enter</Kbd> open</span><span><Kbd>/</Kbd> search</span><span><Kbd>C</Kbd> new</span></p>
      </PageHeader>

      <Card className="overflow-hidden">
        <div role="group" aria-label="Filter by status" className="flex overflow-x-auto border-b px-2">
          {["", ...STATUSES].map((s, i) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => update({ status: s })}
              className={cn("-mb-px flex h-10 items-center gap-2 border-b-2 px-3 text-[13px] font-medium whitespace-nowrap -outline-offset-2 transition-colors", status === s ? "border-primary-hover text-foreground" : "border-transparent text-muted hover:text-foreground")}>
              {s ? titleCase(s) : "All"}{counts[i].data && <span className="rounded-sm bg-raised px-1.5 py-0.5 text-xs text-muted tabular-nums">{counts[i].data.total}</span>}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 border-b p-2.5">
          <div className="relative w-full sm:w-auto sm:min-w-56 sm:flex-1">
            <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-subtle" />
            <Input ref={search} type="search" aria-label="Search tickets" placeholder="Search subject, message, customer or #ID" className="h-8 pl-8.5 text-[13px]" value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()} />
          </div>
          {FILTERS.map((f) => (
            <Select key={f.key} label={`Filter by ${f.key}`} className={cn("h-8 w-[calc(50%-0.25rem)] text-[13px] sm:w-34", params.get(f.key) && "border-primary-hover")}
              value={params.get(f.key) ?? "all"} onValueChange={(v) => update({ [f.key]: v === "all" ? "" : v })}
              options={[{ value: "all", label: f.all }, ...f.values.map((v) => ({ value: v, label: titleCase(v) }))]} />
          ))}
          <Select label="Sort tickets" className="h-8 w-full text-[13px] sm:w-38" value={params.get("sort") ?? "newest"} onValueChange={(v) => update({ sort: v === "newest" ? "" : v })} options={SORTS} />
        </div>

        <div className={cn("transition-opacity", tickets.isPlaceholderData && "opacity-60")}>
          {tickets.isPending && <div role="status" aria-label="Loading tickets" className="space-y-2 p-3">{Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="h-7" />)}</div>}
          {tickets.isError && !tickets.data && <ErrorState error={tickets.error} retry={() => tickets.refetch()} />}
          {tickets.isSuccess && !items.length && (filtered || page > 1
            ? <EmptyState icon={SearchX} title="No tickets match" description="Try a different search term or remove a filter."><Button size="sm" onClick={() => setParams({}, { replace: true })}>Clear filters</Button></EmptyState>
            : <EmptyState icon={InboxIcon} title="No tickets yet" description="New tickets are classified and prioritised the moment they arrive."><Button size="sm" variant="primary" onClick={openNew}>Create a ticket</Button></EmptyState>)}
          {!!items.length && (
            <table className="w-full table-fixed text-left text-[13px]">
              <thead className="hidden border-b bg-sidebar text-xs text-subtle md:table-header-group">
                <tr><th className="w-14 py-2 pl-4 font-medium">ID</th><th className="py-2 font-medium">Ticket</th><th className="hidden w-36 py-2 font-medium lg:table-cell">Customer</th><th className="w-32 py-2 font-medium">Category</th><th className="w-24 py-2 font-medium">Priority</th><th className="w-32 py-2 font-medium">Status</th><th className="w-22 py-2 pr-4 text-right font-medium">Received</th></tr>
              </thead>
              <tbody className="divide-y">
                {items.map((t, i) => (
                  <tr key={t.id} id={`ticket-${t.id}`} onClick={() => open(t)} className={cn("cursor-pointer transition-colors hover:bg-raised", i === active && "bg-raised shadow-[inset_2px_0_0_var(--color-primary-hover)]")}>
                    <td className="hidden py-2 pl-4 font-mono text-xs text-subtle md:table-cell">{t.id}</td>
                    <td className="px-4 py-2.5 md:py-2 md:pr-4 md:pl-0">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <Link to={`/inbox/${t.id}`} state={queue} onClick={(e) => e.stopPropagation()} className="max-w-full shrink-0 truncate rounded-sm font-medium md:max-w-[65%]">{t.subject}</Link>
                        {t.is_demo && <span className="shrink-0"><DemoTag /></span>}
                        <span className="hidden min-w-0 truncate text-subtle md:inline">{t.message}</span>
                      </div>
                      <p className="mt-0.5 truncate text-subtle lg:hidden">{t.customer_name}<span className="md:hidden"> · {t.message}</span></p>
                      <div className="mt-2 flex items-center gap-3 md:hidden"><PriorityBadge priority={t.priority} /><StatusBadge status={t.status} /><span className="ml-auto text-xs text-subtle">{timeAgo(t.created_at)}</span></div>
                    </td>
                    <td className="hidden truncate py-2 pr-3 text-muted lg:table-cell">{t.customer_name}</td>
                    <td className="hidden py-2 md:table-cell">
                      <span className="flex items-center gap-1.5"><CategoryTag category={t.category} />
                        {t.prediction.needs_review && t.category === t.prediction.category && <Tooltip content="Low model score. Check this category."><span tabIndex={0} aria-label="Low model score" className="rounded-sm"><Eye className="size-3.5 text-warning" /></span></Tooltip>}
                      </span>
                    </td>
                    <td className="hidden py-2 md:table-cell"><PriorityBadge priority={t.priority} /></td>
                    <td className="hidden py-1 pr-3 md:table-cell" onClick={(e) => e.stopPropagation()}>
                      <Select label={`Status of ticket ${t.id}`} className="h-7 w-full border-transparent bg-transparent px-1.5 hover:border-border-strong" value={t.status} disabled={setStatus.isPending} onValueChange={(v) => setStatus.mutate({ id: t.id, status: v })} options={STATUS_OPTIONS} />
                    </td>
                    <td className="hidden py-2 pr-4 text-right whitespace-nowrap text-subtle md:table-cell" title={fullDate(t.created_at)}>{timeAgo(t.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
      {pages > 1 && (
        <nav aria-label="Pagination" className="mt-3 flex items-center justify-end gap-2 text-[13px] text-muted">
          <span className="mr-2 tabular-nums">Page {page} of {pages}</span>
          <Button size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => update({ page: page > 2 ? String(page - 1) : "" })}><ChevronLeft /></Button>
          <Button size="icon" aria-label="Next page" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}><ChevronRight /></Button>
        </nav>
      )}
    </>
  );
}
