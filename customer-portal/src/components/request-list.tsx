import { useQuery } from "@tanstack/react-query";
import { ChevronRight, CloudOff } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Notice, Skeleton, StatusPill } from "@/components/ui";
import { api, REQUESTS_KEY, type SupportRequest } from "@/lib/api";
import { updatedSinceSeen } from "@/lib/storage";
import { fullDate, timeAgo, titleCase } from "@/lib/utils";

export const useRequests = () => useQuery({
  queryKey: REQUESTS_KEY,
  queryFn: () => api<SupportRequest[]>("/customer/tickets"),
  refetchInterval: 30_000,
});

/** Shows the loading and failed states, then hands over to `children` once there is data. */
export function RequestsLoader({ query, children }: { query: ReturnType<typeof useRequests>; children: (requests: SupportRequest[]) => ReactNode }) {
  if (query.data) return children(query.data);
  if (query.isError) return (
    <Notice role="alert" icon={CloudOff} title="Your requests didn't load" action={<Button onClick={() => query.refetch()} loading={query.isFetching}>Try again</Button>}>{query.error.message}</Notice>
  );
  return <Card role="status" aria-label="Loading your requests" className="space-y-4 p-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</Card>;
}

export function RequestList({ requests, userId }: { requests: SupportRequest[]; userId: number }) {
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y">
        {requests.map((r) => (
          <li key={r.id}>
            <Link to={`/requests/${r.id}`} className="group flex items-center gap-4 px-5 py-4.5 transition -outline-offset-3 hover:bg-canvas sm:px-6">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2.5">
                  <span className="truncate text-[17px] font-semibold group-hover:text-brand">{r.subject}</span>
                  {updatedSinceSeen(userId, r.id, r.updated_at) && <span className="shrink-0 rounded-full bg-sun px-2.5 py-0.5 text-xs font-bold text-brand-deep">Updated</span>}
                </p>
                <p className="mt-1 text-[15px] text-subtle">#{r.id} · {titleCase(r.category)} · <time dateTime={r.updated_at} title={fullDate(r.updated_at)}>{timeAgo(r.updated_at)}</time></p>
                <span className="mt-2.5 block sm:hidden"><StatusPill status={r.status} /></span>
              </div>
              <span className="max-sm:hidden"><StatusPill status={r.status} /></span>
              <ChevronRight className="size-5 shrink-0 text-subtle transition group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
