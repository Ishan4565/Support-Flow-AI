import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChartNoAxesCombined, ExternalLink, MessageSquareWarning } from "lucide-react";
import { Tabs } from "radix-ui";
import { Link, useSearchParams } from "react-router-dom";
import { CategoryChart, IssuesChart, PriorityChart, VolumeChart } from "@/components/charts";
import { PageSkeleton } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { Card, CardHeader, EmptyState, ErrorState, PageHeader } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { Analytics, ModelReport } from "@/lib/types";
import { percent, titleCase } from "@/lib/utils";

const Figure = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="px-4 py-4"><dt className="text-[13px] text-muted">{label}</dt><dd className="mt-1 text-xl font-semibold tracking-tight">{value}</dd>{note && <dd className="mt-0.5 text-xs text-subtle">{note}</dd>}</div>
);

function Reviews({ data }: { data: Analytics }) {
  const f = data.feedback;
  const reviewed = f.approved + f.rejected;
  const any = reviewed + f.category_corrected_tickets + f.priority_corrected_tickets + f.helpful + f.not_helpful > 0;
  const share = (n: number, of: number) => (of ? `${percent(n / of)} of ${of}` : undefined);
  return (
    <Card>
      <CardHeader title="Agent feedback" description="How often people accept or correct the AI, all time" />
      {!any ? (
        <EmptyState className="pt-6" icon={MessageSquareWarning} title="No reviews yet" description="Approve, reject or correct a suggestion on any ticket and the results appear here."><Button asChild size="sm"><Link to="/inbox?status=open">Review open tickets</Link></Button></EmptyState>
      ) : (
        <>
          <dl className="grid grid-cols-2 border-t md:grid-cols-4">
            <Figure label="Drafts approved" value={String(f.approved)} note={share(f.approved, reviewed)} />
            <Figure label="Edited first" value={String(f.approved_with_edits)} note={share(f.approved_with_edits, f.approved)} />
            <Figure label="Drafts rejected" value={String(f.rejected)} note={share(f.rejected, reviewed)} />
            <Figure label="Rated helpful" value={String(f.helpful)} note={share(f.helpful, f.helpful + f.not_helpful)} />
          </dl>
          <div className="grid border-t md:grid-cols-[15rem_1fr]">
            <dl className="border-b md:border-r md:border-b-0">
              <Figure label="Categories corrected" value={String(f.category_corrected_tickets)} note={share(f.category_corrected_tickets, data.totals.tickets)} />
              <Figure label="Priorities corrected" value={String(f.priority_corrected_tickets)} note={share(f.priority_corrected_tickets, data.totals.tickets)} />
            </dl>
            <div className="p-5"><h3 className="text-[13px] font-medium">Most frequent corrections</h3>
              {f.corrections.length ? <ul className="mt-3 space-y-2">{f.corrections.map((c) => <li key={c.kind + c.from + c.to} className="flex items-center gap-2 text-[13px] text-muted"><span className="w-16 text-subtle">{titleCase(c.kind)}</span>{titleCase(c.from)}<ArrowRight aria-label="to" className="size-3.5 text-subtle" /><span className="text-foreground">{titleCase(c.to)}</span><span className="ml-auto tabular-nums">{c.count}</span></li>)}</ul> : <p className="mt-2 text-[13px] text-subtle">No labels have been corrected.</p>}
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

function Satisfaction({ data }: { data: Analytics }) {
  const { satisfied, not_satisfied, comments } = data.customer_feedback;
  const rated = satisfied + not_satisfied;
  return (
    <Card>
      <CardHeader title="Customer feedback" description="Ratings customers leave on closed tickets, all time" />
      {!rated ? <p className="px-4 pb-5 text-[13px] text-subtle">No customer has rated a ticket yet.</p> : (
        <div className="grid border-t md:grid-cols-[15rem_1fr]">
          <dl className="border-b md:border-r md:border-b-0">
            <Figure label="Satisfied" value={percent(satisfied / rated)} note={`${satisfied} of ${rated} ${rated === 1 ? "rating" : "ratings"}`} />
          </dl>
          <div className="p-5"><h3 className="text-[13px] font-medium">Latest comments</h3>
            {comments.length ? <ul className="mt-3 space-y-2">{comments.map((c) => <li key={c.ticket_id} className="text-[13px] text-muted"><Link to={`/inbox/${c.ticket_id}`} className="rounded-sm font-medium text-foreground hover:underline">#{c.ticket_id}</Link> <span className={c.helpful ? "text-good" : "text-critical"}>{c.helpful ? "Satisfied" : "Not satisfied"}</span> <span className="wrap-anywhere">{c.comment}</span></li>)}</ul> : <p className="mt-2 text-[13px] text-subtle">No comments were left.</p>}
          </div>
        </div>
      )}
    </Card>
  );
}

function Operations() {
  const [params, setParams] = useSearchParams();
  const days = ["7", "30", "90"].includes(params.get("days") ?? "") ? params.get("days")! : "30";
  const query = useQuery({ queryKey: ["analytics", Number(days)], queryFn: () => api<Analytics>(`/analytics?days=${days}`) });
  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} className="py-24" />;
  const d = query.data;
  if (!d.totals.tickets) return <Card><EmptyState className="py-20" icon={ChartNoAxesCombined} title="Nothing to chart yet" description="Charts appear once your workspace has tickets."><Button asChild size="sm"><Link to="/">Set up workspace</Link></Button></EmptyState></Card>;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 text-[13px] text-muted"><span>{d.totals.in_range} {d.totals.in_range === 1 ? "ticket" : "tickets"} in this period</span>
        <Select label="Time range" className="w-36" value={days} onValueChange={(v) => setParams({ days: v }, { replace: true })} options={[["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]].map(([value, label]) => ({ value, label }))} /></div>
      <VolumeChart data={d.volume} />
      {d.totals.in_range > 0 && <div className="grid gap-4 md:grid-cols-2"><CategoryChart data={d.categories} /><div className="flex flex-col gap-4"><PriorityChart data={d.priorities} /><IssuesChart data={d.issues.slice(0, 6)} className="flex-1" /></div></div>}
      <Satisfaction data={d} />
      <Reviews data={d} />
    </div>
  );
}

function ModelTab() {
  const query = useQuery({ queryKey: ["model"], queryFn: () => api<ModelReport>("/model"), staleTime: Infinity });
  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} className="py-24" />;
  const m = query.data, c = m.category, x = m.external_check;
  return (
    <div className="space-y-4">
      {x && (
        <Card className="p-5">
          <h2 className="text-sm font-semibold">Expect about {percent(x.accuracy)} on unfamiliar wording, not {percent(c.accuracy, 1)}</h2>
          <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-muted">The benchmark is template-generated, so its test questions resemble its training questions even after near-copies are removed. On {x.rows} real customer queries from another industry ({x.dataset}), the same model is right {percent(x.accuracy)} of the time. That rises to {percent(x.accuracy_when_confident)} on the {percent(x.coverage_above_threshold)} of queries scoring above the review threshold of {c.review_threshold.threshold}.</p>
        </Card>
      )}
      <Card>
        <CardHeader title="Category model, held-out test set" description={`TF-IDF (${m.features}) with logistic regression, ${m.split.test_rows.toLocaleString()} test rows`} />
        <dl className="grid grid-cols-2 border-t sm:grid-cols-3 lg:grid-cols-5">
          <Figure label="Accuracy" value={percent(c.accuracy, 2)} /><Figure label="Precision (macro)" value={percent(c.macro_precision, 2)} /><Figure label="Recall (macro)" value={percent(c.macro_recall, 2)} /><Figure label="Macro F1" value={percent(c.macro_f1, 2)} note={`Majority baseline ${percent(m.comparisons.majority_class_macro_f1, 1)}`} /><Figure label="Weighted F1" value={percent(c.weighted_f1, 2)} />
        </dl>
      </Card>
      <div className="grid items-start gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader title="Confusion matrix" description="Rows are true labels, columns are predictions" />
          <div className="overflow-x-auto px-4 pb-5">
            <table className="w-full min-w-xl border-separate border-spacing-0.5 text-center text-[11px]">
              <thead><tr><td />{c.labels.map((l) => <th key={l} scope="col" title={titleCase(l)} className="pb-1 font-medium text-subtle">{titleCase(l).slice(0, 4)}</th>)}</tr></thead>
              <tbody>{c.confusion_matrix.map((row, i) => {
                const n = row.reduce((a, b) => a + b, 0) || 1;
                return <tr key={c.labels[i]}><th scope="row" className="pr-2 text-right font-medium text-muted">{titleCase(c.labels[i])}</th>{row.map((v, j) => (
                  <td key={j} title={`${titleCase(c.labels[i])} predicted as ${titleCase(c.labels[j])}: ${v}`} className="h-7 rounded-xs tabular-nums"
                    style={{ background: v ? `color-mix(in oklab, var(--color-primary) ${Math.max(22, (v / n) * 85)}%, var(--color-raised))` : "var(--color-raised)" }}>{v || <span className="text-subtle/50">0</span>}</td>
                ))}</tr>;
              })}</tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHeader title="Per-class performance" />
          <div className="overflow-x-auto px-4 pb-4">
            <table className="w-full text-[13px]"><thead className="text-right text-xs text-subtle"><tr><th className="py-1.5 text-left font-medium">Category</th><th className="font-medium">Precision</th><th className="font-medium">Recall</th><th className="font-medium">F1</th><th className="font-medium">Rows</th></tr></thead>
              <tbody>{c.per_class.map((r) => <tr key={r.label} className="border-t text-right tabular-nums"><td className="py-1.5 text-left text-muted">{titleCase(r.label)}</td><td>{r.precision.toFixed(3)}</td><td>{r.recall.toFixed(3)}</td><td>{r.f1.toFixed(3)}</td><td className="text-subtle">{r.support}</td></tr>)}</tbody></table>
          </div>
        </Card>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Card className="p-5 text-[13px] leading-relaxed text-muted"><h2 className="mb-2 text-sm font-semibold text-foreground">Training data</h2>
          <a href={m.dataset.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-sm text-accent hover:underline">{m.dataset.name}<ExternalLink className="size-3.5 shrink-0" /></a>
          <p className="mt-2">{m.dataset.note}, {m.dataset.license}. Of {m.dataset.raw_rows.toLocaleString()} rows, {m.dataset.clean_rows.toLocaleString()} were unique after cleaning. Another {(m.split.train_before_purge - m.split.train_rows).toLocaleString()} training rows were removed for being at least {percent(m.split.near_duplicate_threshold)} similar to a test row.</p>
          <p className="mt-2">Demo tickets are never used for training or for these numbers.</p></Card>
        {x && <Card className="p-5"><h2 className="mb-3 text-sm font-semibold">Accuracy on real queries, by topic</h2>
          <ul className="space-y-2">{Object.entries(x.per_intent_accuracy).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex items-center gap-3 text-[13px] text-muted"><span className="min-w-0 flex-1 truncate">{titleCase(k)}</span><span aria-hidden className="h-1.5 w-24 bg-raised"><span className="block h-full rounded-r-sm bg-primary-hover" style={{ width: percent(v) }} /></span><span className="w-9 text-right tabular-nums">{percent(v)}</span></li>)}</ul></Card>}
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const trigger = "h-9 border-b-2 border-transparent px-1 text-sm font-medium text-muted transition-colors hover:text-foreground data-[state=active]:border-primary-hover data-[state=active]:text-foreground";
  return (
    <>
      <PageHeader title="Analytics" description="Support trends, agent feedback and model quality." />
      <Tabs.Root value={params.get("tab") === "model" ? "model" : "operations"} onValueChange={(tab) => setParams(tab === "model" ? { tab } : {}, { replace: true })}>
        <Tabs.List className="mb-5 flex gap-5 border-b"><Tabs.Trigger value="operations" className={trigger}>Operations</Tabs.Trigger><Tabs.Trigger value="model" className={trigger}>Model evaluation</Tabs.Trigger></Tabs.List>
        <Tabs.Content value="operations"><Operations /></Tabs.Content>
        <Tabs.Content value="model"><ModelTab /></Tabs.Content>
      </Tabs.Root>
    </>
  );
}
