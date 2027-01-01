import { MessageCirclePlus, Plus, Search, SearchX } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { RequestList, RequestsLoader, useRequests } from "@/components/request-list";
import { Button, fieldClass, Notice } from "@/components/ui";
import type { CurrentUser, SupportRequest } from "@/lib/api";
import { cn, useTitle } from "@/lib/utils";

const VIEWS = [
  { id: "all", label: "All", match: () => true },
  { id: "active", label: "Active", match: (r: SupportRequest) => r.status !== "resolved" },
  { id: "closed", label: "Closed", match: (r: SupportRequest) => r.status === "resolved" },
];

export default function RequestsPage({ user }: { user: CurrentUser }) {
  useTitle("My requests");
  const query = useRequests();
  const [params, setParams] = useSearchParams();
  const term = params.get("q") ?? "";
  const view = VIEWS.find((v) => v.id === params.get("view")) ?? VIEWS[0];
  const update = (key: string, value: string) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });

  return (
    <>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold tracking-tight">My requests</h1>
        <Button asChild className="md:hidden"><Link to="/requests/new"><Plus />New request</Link></Button>
      </div>
      <RequestsLoader query={query}>
        {(all) => {
          if (!all.length) return (
            <Notice icon={MessageCirclePlus} title="No requests yet" action={<Button asChild><Link to="/requests/new">Send your first request</Link></Button>}>When you ask for help, the whole conversation will be here.</Notice>
          );
          const needle = term.trim().toLowerCase();
          const shown = all.filter((r) => view.match(r) && (!needle || r.subject.toLowerCase().includes(needle) || String(r.id) === needle.replace("#", "")));
          return (
            <>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div role="group" aria-label="Show" className="flex gap-1 self-start rounded-full bg-sunken p-1">
                  {VIEWS.map((v) => (
                    <button key={v.id} type="button" aria-pressed={v === view} onClick={() => update("view", v.id === "all" ? "" : v.id)}
                      className={cn("h-10 rounded-full px-4 text-[15px] font-semibold transition", v === view ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink")}>
                      {v.label} <span className="font-normal text-subtle tabular-nums">{all.filter(v.match).length}</span>
                    </button>
                  ))}
                </div>
                <div className="relative sm:w-80">
                  <Search className="pointer-events-none absolute top-3.5 left-4 size-5 text-subtle" />
                  <input type="search" aria-label="Search your requests" placeholder="Search by subject or number" value={term} onChange={(e) => update("q", e.target.value)} className={cn(fieldClass, "h-12 pl-12")} />
                </div>
              </div>
              {shown.length
                ? <RequestList requests={shown} userId={user.id} />
                : <Notice icon={SearchX} title="Nothing matches" action={<Button variant="secondary" onClick={() => setParams({}, { replace: true })}>Show all requests</Button>}>Try a different word, or look in all of your requests.</Notice>}
            </>
          );
        }}
      </RequestsLoader>
    </>
  );
}
