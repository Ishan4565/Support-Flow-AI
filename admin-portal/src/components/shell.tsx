import { useQuery } from "@tanstack/react-query";
import { BookOpen, ChartNoAxesCombined, FlaskConical, Inbox, LayoutDashboard, LogOut, Menu, Plus, X } from "lucide-react";
import { Dialog as D } from "radix-ui";
import { createContext, Suspense, useContext, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { NewTicketDialog } from "@/components/new-ticket";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/primitives";
import { api, logout, useAction, type CurrentUser } from "@/lib/api";
import { useShortcuts } from "@/lib/shortcuts";
import type { Analytics, Health } from "@/lib/types";
import { cn } from "@/lib/utils";

const NewTicketContext = createContext<() => void>(() => {});
export const useNewTicket = () => useContext(NewTicketContext);

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { to: "/knowledge", label: "Knowledge base", icon: BookOpen },
  { to: "/analytics", label: "Analytics", icon: ChartNoAxesCombined },
];

const Logo = () => (
  <NavLink to="/" className="flex items-center gap-2.5 rounded-md text-[15px] font-semibold tracking-tight">
    <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-6" />SupportFlow<span className="-ml-1 font-normal text-muted">Admin</span>
  </NavLink>
);

function Sidebar({ user, onNewTicket }: { user: CurrentUser; onNewTicket: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<Health>("/health"), refetchInterval: 30_000 });
  const stats = useQuery({ queryKey: ["analytics", 30], queryFn: () => api<Analytics>("/analytics?days=30"), refetchInterval: 30_000 });
  const clear = useAction(() => api("/demo", "DELETE"), "Demo data removed");
  const h = health.data;
  return (
    <div className="flex h-full flex-col p-3">
      <div className="px-2 pt-2 pb-5"><Logo /></div>
      <Button variant="primary" className="mb-5 w-full" onClick={onNewTicket}><Plus />New ticket</Button>
      <nav aria-label="Main" className="space-y-0.5">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === "/"}
            className={({ isActive }) => cn("flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
              isActive ? "bg-hover text-foreground [&>svg]:text-accent" : "text-muted hover:bg-raised hover:text-foreground")}>
            <Icon className="size-4" />{label}
            {to === "/inbox" && !!stats.data?.totals.open && <span className="ml-auto text-xs text-subtle tabular-nums"><span className="sr-only">Open tickets: </span>{stats.data.totals.open}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto space-y-3">
        {h?.has_demo_data && (
          <div className="rounded-md border bg-card p-3">
            <p className="flex items-center gap-1.5 text-[13px] font-medium"><FlaskConical className="size-3.5 text-accent" />Demo data loaded</p>
            <p className="mt-1 text-xs leading-relaxed text-subtle">Sample tickets and articles are synthetic.</p>
            <button type="button" onClick={() => setConfirming(true)} className="mt-2 rounded-sm text-xs font-medium text-muted underline decoration-border-strong underline-offset-3 hover:text-foreground">Remove demo data</button>
          </div>
        )}
        <dl className="space-y-1.5 border-t px-2 pt-3 pb-1 text-xs text-subtle">
          <div className="flex justify-between gap-2"><dt>System</dt>
            <dd className="flex items-center gap-1.5 text-muted"><span className={cn("size-1.5 rounded-full", h ? "bg-good" : health.isError ? "bg-critical" : "bg-subtle")} />{h ? "Online" : health.isError ? "Offline" : "Connecting"}</dd></div>
          <div className="flex justify-between gap-2"><dt>Reply drafts</dt><dd className="truncate text-muted">{h ? h.llm ?? "Template" : "–"}</dd></div>
          <div className="flex justify-between gap-2"><dt>Image analysis</dt><dd className="truncate text-muted">{h ? h.vision ?? "Unavailable" : "–"}</dd></div>
        </dl>
        <div className="flex items-center gap-2 border-t pt-3 pl-2">
          <div className="min-w-0 flex-1 text-xs"><p className="truncate font-medium">{user.full_name}</p><p className="truncate text-subtle">{user.email}</p></div>
          <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut /></Button>
        </div>
      </div>
      <Confirm open={confirming} onOpenChange={setConfirming} title="Remove demo data?" action="Remove demo data" loading={clear.isPending}
        description="This deletes the synthetic tickets and articles, including any reviews you made on them. Anything you created yourself is kept."
        onConfirm={() => clear.mutate(undefined, { onSuccess: () => setConfirming(false) })} />
    </div>
  );
}

export const PageSkeleton = () => (
  <div className="space-y-6" role="status" aria-label="Loading">
    <Skeleton className="h-12 w-64" />
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
    <Skeleton className="h-72" />
  </div>
);

export function Shell({ user }: { user: CurrentUser }) {
  const [menu, setMenu] = useState(false);
  const [creating, setCreating] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [pathname]);
  const openNew = () => { setMenu(false); setCreating(true); };
  useShortcuts({ c: openNew });
  return (
    <NewTicketContext value={openNew}>
      <aside className="fixed inset-y-0 left-0 hidden w-54 border-r bg-sidebar lg:block"><Sidebar user={user} onNewTicket={openNew} /></aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/90 px-4 backdrop-blur lg:hidden">
        <Logo />
        <D.Root open={menu} onOpenChange={setMenu}>
          <D.Trigger asChild><Button variant="ghost" size="icon" aria-label="Open menu"><Menu /></Button></D.Trigger>
          <D.Portal>
            <D.Overlay className="fixed inset-0 z-40 animate-fade bg-black/65" />
            <D.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-68 animate-fade border-r bg-sidebar focus:outline-none">
              <D.Title className="sr-only">Menu</D.Title>
              <D.Close asChild><Button variant="ghost" size="icon" className="absolute top-4 right-3" aria-label="Close menu"><X /></Button></D.Close>
              <Sidebar user={user} onNewTicket={openNew} />
            </D.Content>
          </D.Portal>
        </D.Root>
      </header>
      <main className="lg:pl-54">
        <div className="mx-auto max-w-[110rem] px-4 py-5 lg:px-6">
          <Suspense fallback={<PageSkeleton />}><Outlet /></Suspense>
        </div>
      </main>
      <NewTicketDialog open={creating} onOpenChange={setCreating} />
    </NewTicketContext>
  );
}
