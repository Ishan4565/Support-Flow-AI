import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, BrainCircuit, CircleCheck, Database, Plus, SearchCheck, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { CategoryTag, PriorityBadge } from "@/components/badges";
import { CategoryChart, IssuesChart, PriorityChart, VolumeChart } from "@/components/charts";
import { PageSkeleton, useNewTicket } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { api, useAction } from "@/lib/api";
import type { Analytics, Page, QueueState, Ticket } from "@/lib/types";
import { timeAgo } from "@/lib/utils";

const STEPS = [
  { icon: BrainCircuit, title: "Triage", text: "A trained classifier labels each ticket. Visible rules set its priority." },
  { icon: SearchCheck, title: "Ground", text: "Semantic search finds similar tickets and relevant articles." },
  { icon: ShieldCheck, title: "Review", text: "You edit, approve or reject every draft. Nothing is sent for you." },
];

function Onboarding() {
  const openNew = useNewTicket();
  const load = useAction(() => api("/demo", "POST"), "Demo workspace loaded");
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="mx-auto max-w-3xl pt-8 lg:pt-20">
      <h1 className="text-2xl font-semibold tracking-tight">Your workspace is empty</h1>
      <p className="mt-2 max-w-xl leading-relaxed text-muted">Add your first ticket to see it classified, prioritised and matched with your knowledge base. Or load a synthetic sample workspace to look around first.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="primary" onClick={openNew}><Plus />Create a ticket</Button>
        <Button onClick={() => load.mutate()} loading={load.isPending}>{!load.isPending && <Database />}Load demo workspace</Button>
      </div>
      <Card className="mt-10 grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {STEPS.map(({ icon: Icon, title, text }) => (
          <div key={title} className="p-5"><Icon className="size-4.5 text-accent" /><h2 className="mt-3 text-sm font-semibold">{title}</h2><p className="mt-1 text-[13px] leading-relaxed text-muted">{text}</p></div>
        ))}
      </Card>
    </motion.div>
  );
}

const Stat = ({ label, value, note, to }: { label: string; value: number; note: string; to: string }) => (
  <Link to={to} className="group rounded-lg border bg-card p-4 shadow-card transition-colors hover:border-border-strong hover:bg-raised">
    <div className="flex items-center justify-between text-[13px] text-muted">{label}<ArrowRight className="size-3.5 -translate-x-1 text-subtle opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" /></div>
    <div className="mt-1 text-2xl font-semibold tracking-tight">{value.toLocaleString()}</div>
    <div className="mt-0.5 text-xs text-subtle">{note}</div>
  </Link>
);

export default function Dashboard() {
  const openNew = useNewTicket();
  const stats = useQuery({ queryKey: ["analytics", 30], queryFn: () => api<Analytics>("/analytics?days=30") });
  const queue = useQuery({ queryKey: ["tickets", "attention"], queryFn: () => api<Page<Ticket>>("/tickets?status=open&sort=priority&page_size=8"), refetchInterval: 30_000 });
  if (stats.isPending) return <PageSkeleton />;
  if (stats.isError) return <ErrorState error={stats.error} retry={() => stats.refetch()} className="py-32" />;
  const { totals, volume, categories, priorities, issues } = stats.data;
  if (!totals.tickets) return <Onboarding />;
  return (
    <>
      <PageHeader title="Dashboard" description="What needs attention, and what customers are asking about.">
        <Button className="lg:hidden" variant="primary" onClick={openNew}><Plus />New ticket</Button>
      </PageHeader>
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total tickets" value={totals.tickets} note={`${totals.in_range} in the last 30 days`} to="/inbox" />
          <Stat label="Open" value={totals.open} note="Waiting for an agent" to="/inbox?status=open" />
          <Stat label="High priority" value={totals.high_priority} note="High or urgent, unresolved" to="/inbox?sort=priority" />
          <Stat label="AI-reviewed" value={totals.ai_reviewed} note="Draft approved or rejected" to="/analytics" />
        </div>
        <div className="grid items-start gap-3 lg:grid-cols-3">
          <div className="min-w-0 space-y-3 lg:col-span-2">
          <Card>
            <CardHeader title="Needs a reply" description="Open tickets, highest priority first"><Link to="/inbox?status=open&sort=priority" className="rounded-sm text-[13px] text-accent hover:underline">Work the queue</Link></CardHeader>
            {queue.isPending && <div className="space-y-2 px-4 pb-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8" />)}</div>}
            {queue.isError && !queue.data && <ErrorState error={queue.error} retry={() => queue.refetch()} />}
            {queue.data?.items.length === 0 && <EmptyState icon={CircleCheck} title="No open tickets" description="Every ticket has been answered or resolved." className="border-t" />}
            {!!queue.data?.items.length && <ul className="divide-y border-t">
              {queue.data.items.map((t) => (
                <li key={t.id}>
                  <Link to={`/inbox/${t.id}`} state={{ queue: queue.data.items.map((i) => i.id), search: "status=open&sort=priority" } satisfies QueueState} className="flex items-center gap-4 px-4 py-2 text-[13px] -outline-offset-2 transition-colors last:rounded-b-lg hover:bg-raised">
                    <span className="w-19 shrink-0"><PriorityBadge priority={t.priority} /></span>
                    <span className="min-w-0 flex-1 truncate font-medium">{t.subject}</span>
                    <span className="hidden w-32 truncate text-muted sm:block">{t.customer_name}</span>
                    <span className="hidden w-28 md:block"><CategoryTag category={t.category} /></span>
                    <span className="w-16 shrink-0 text-right whitespace-nowrap text-subtle">{timeAgo(t.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>}
          </Card>
            <VolumeChart data={volume} />
          </div>
          <div className="min-w-0 space-y-3">
            <PriorityChart data={priorities} />
            <IssuesChart data={issues} />
          </div>
        </div>
        <CategoryChart data={categories} wide />
      </motion.div>
    </>
  );
}
