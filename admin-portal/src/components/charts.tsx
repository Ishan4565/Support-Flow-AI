import { ChartColumn, Table2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PRIORITY_STYLE } from "@/components/badges";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/primitives";
import type { Analytics } from "@/lib/types";
import { cn, percent, shortDay, titleCase } from "@/lib/utils";

interface ChartCardProps {
  title: string; description?: string; columns: [string, string]; rows: [string, number][];
  children: ReactNode; className?: string;
}

/** Every chart ships with the same numbers as an accessible table. */
export function ChartCard({ title, description, columns, rows, children, className }: ChartCardProps) {
  const [table, setTable] = useState(false);
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader title={title} description={description}>
        <Button variant="ghost" size="icon" className="-mt-1 -mr-1.5" onClick={() => setTable(!table)}
          aria-label={table ? `Show ${title} as chart` : `Show ${title} as table`}>
          {table ? <ChartColumn /> : <Table2 />}
        </Button>
      </CardHeader>
      <div className="flex-1 px-4 pb-4">
        {table ? (
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-card text-left text-subtle"><tr><th className="py-1.5 font-medium">{columns[0]}</th><th className="py-1.5 text-right font-medium">{columns[1]}</th></tr></thead>
              <tbody>{rows.map(([k, v]) => <tr key={k} className="border-t"><td className="py-1.5 text-muted">{k}</td><td className="py-1.5 text-right tabular-nums">{v}</td></tr>)}</tbody>
            </table>
          </div>
        ) : children}
      </div>
    </Card>
  );
}

function VolumeTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload: { date: string; tickets: number } }[] }) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  return (
    <div className="rounded-md border border-border-strong bg-raised px-3 py-2 text-xs shadow-pop">
      <div className="text-subtle">{shortDay(point.date)}</div>
      <div className="mt-0.5 font-medium text-foreground">{point.tickets} {point.tickets === 1 ? "ticket" : "tickets"}</div>
    </div>
  );
}

export function VolumeChart({ data, className }: { data: Analytics["volume"]; className?: string }) {
  return (
    <ChartCard title="Ticket volume" description={`New tickets per day, last ${data.length} days (UTC)`} className={className}
      columns={["Day", "Tickets"]} rows={data.map((d) => [shortDay(d.date), d.tickets])}>
      <div className="h-56" role="img" aria-label={`Ticket volume chart, ${data.reduce((s, d) => s + d.tickets, 0)} tickets in ${data.length} days`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: -28 }} accessibilityLayer={false}>
            <defs>
              <linearGradient id="volume" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--color-border)" />
            <XAxis dataKey="date" tickFormatter={shortDay} tickLine={false} axisLine={false} minTickGap={36} tick={{ fill: "var(--color-subtle)", fontSize: 11 }} dy={6} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--color-subtle)", fontSize: 11 }} />
            <Tooltip content={<VolumeTooltip />} cursor={{ stroke: "var(--color-border-strong)" }} />
            <Area dataKey="tickets" type="linear" stroke="var(--color-primary-hover)" strokeWidth={2} fill="url(#volume)"
              activeDot={{ r: 4.5, stroke: "var(--color-card)", strokeWidth: 2 }} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

interface Bar { key: string; label: ReactNode; value: number; color?: string; note?: string }

/** Labelled horizontal bars: one hue for magnitude, identity comes from the label. */
export function BarList({ bars, total, className }: { bars: Bar[]; total?: number; className?: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <ul className={cn("grid gap-3", className)}>
      {bars.map((b) => (
        <li key={b.key} className="group" title={total ? `${b.value} of ${total} (${percent(b.value / total)})` : undefined}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-muted transition-colors group-hover:text-foreground">{b.label}{b.note && <span className="ml-2 text-xs text-subtle">{b.note}</span>}</span>
            <span className="shrink-0 tabular-nums">{b.value}{total ? <span className="ml-1.5 inline-block w-8 text-right text-xs text-subtle">{percent(b.value / total)}</span> : null}</span>
          </div>
          <div className="h-1.5 rounded-r-sm bg-raised">
            <div className="h-full rounded-r-sm transition-[width] duration-500" style={{ width: `${(b.value / max) * 100}%`, background: b.color ?? "var(--color-primary-hover)" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const sum = (rows: { tickets: number }[]) => rows.reduce((s, r) => s + r.tickets, 0);

export const CategoryChart = ({ data, className, wide }: { data: Analytics["categories"]; className?: string; wide?: boolean }) => (
  <ChartCard title="Categories" description="After agent corrections" className={className}
    columns={["Category", "Tickets"]} rows={data.map((d) => [titleCase(d.category), d.tickets])}>
    <BarList className={wide ? "gap-x-10 md:grid-cols-2" : undefined} total={sum(data)} bars={data.map((d) => ({ key: d.category, label: titleCase(d.category), value: d.tickets }))} />
  </ChartCard>
);

export const PriorityChart = ({ data, className }: { data: Analytics["priorities"]; className?: string }) => (
  <ChartCard title="Priority" description="Rule-based, after agent corrections" className={className}
    columns={["Priority", "Tickets"]} rows={data.map((d) => [titleCase(d.priority), d.tickets])}>
    <BarList total={sum(data)} bars={data.map((d) => {
      const { icon: Icon, text, color } = PRIORITY_STYLE[d.priority];
      return { key: d.priority, value: d.tickets, color, label: <span className="inline-flex items-center gap-1.5"><Icon className={cn("size-3.5", text)} />{titleCase(d.priority)}</span> };
    })} />
  </ChartCard>
);

export const IssuesChart = ({ data, className }: { data: Analytics["issues"]; className?: string }) => (
  <ChartCard title="Common issues" description="Intent predicted by the model" className={className}
    columns={["Issue", "Tickets"]} rows={data.map((d) => [titleCase(d.intent), d.tickets])}>
    <BarList bars={data.map((d) => ({ key: d.intent + d.category, label: titleCase(d.intent), note: titleCase(d.category), value: d.tickets }))} />
  </ChartCard>
);
