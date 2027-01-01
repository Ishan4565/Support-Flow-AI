import { ArrowRight, MessageCirclePlus, PartyPopper } from "lucide-react";
import { Link } from "react-router-dom";
import { RequestList, RequestsLoader, useRequests } from "@/components/request-list";
import { Button, Notice } from "@/components/ui";
import type { CurrentUser } from "@/lib/api";
import { TOPICS } from "@/lib/topics";
import { firstName, useTitle } from "@/lib/utils";

const SHOWN = 5;

export default function HomePage({ user }: { user: CurrentUser }) {
  useTitle("Home");
  const query = useRequests();
  return (
    <div className="space-y-12">
      <section className="on-deep animate-rise rounded-[28px] bg-brand-deep px-5 py-8 text-white sm:p-10">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Hello, {firstName(user.full_name)}</h1>
        <p className="mt-3 text-lg text-on-deep">What can we help you with today?</p>
        <ul className="mt-8 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
          {TOPICS.map(({ id, label, hint, icon: Icon }) => (
            <li key={id}>
              <Link to={`/requests/new?topic=${id}`} className="group flex h-full flex-col gap-3 rounded-card bg-white/8 p-4 transition hover:bg-white/15 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
                <Icon className="size-6 shrink-0 text-sun" />
                <span><span className="block font-semibold">{label}</span><span className="block text-[15px] text-on-deep max-sm:hidden">{hint}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="active">
        <RequestsLoader query={query}>
          {(all) => {
            const active = all.filter((r) => r.status !== "resolved");
            if (!all.length) return (
              <Notice icon={MessageCirclePlus} title="No requests yet" action={<Button asChild><Link to="/requests/new">Send your first request</Link></Button>}>When you ask for help, the whole conversation will be here.</Notice>
            );
            return (
              <>
                <div className="mb-4 flex items-end justify-between gap-4">
                  <h2 id="active" className="text-2xl font-semibold tracking-tight">Active requests</h2>
                  <Link to="/requests" className="inline-flex items-center gap-1.5 rounded-md font-semibold text-brand hover:underline">See all {all.length}<ArrowRight className="size-4" /></Link>
                </div>
                {active.length
                  ? <RequestList requests={active.slice(0, SHOWN)} userId={user.id} />
                  : <Notice icon={PartyPopper} title="Nothing waiting">All of your requests are closed. Pick a topic above if something new comes up.</Notice>}
              </>
            );
          }}
        </RequestsLoader>
      </section>
    </div>
  );
}
