import { ChevronDown, House, LogOut, MessagesSquare, Plus } from "lucide-react";
import { DropdownMenu as M } from "radix-ui";
import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Button } from "@/components/ui";
import { logout, type CurrentUser } from "@/lib/api";
import { cn, initials } from "@/lib/utils";

export const Logo = ({ className, onDark }: { className?: string; onDark?: boolean }) => (
  <Link to="/" className={cn("inline-flex items-center gap-2.5 rounded-lg font-display text-xl font-bold tracking-tight", className)}>
    <img src={onDark ? "/logo-on-dark.svg" : "/favicon.svg"} alt="" className="size-8" />SupportFlow
  </Link>
);

export function useScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
}

const SkipLink = () => (
  <a href="#main" className="fixed top-2 left-2 z-50 -translate-y-20 rounded-full bg-brand px-5 py-2.5 font-semibold text-white focus:translate-y-0">Skip to content</a>
);

export function PublicHeader() {
  return (
    <>
      <SkipLink />
      <header className="sticky top-0 z-30 bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
            <Button asChild variant="ghost" className="px-4"><Link to="/signin">Sign in</Link></Button>
            <Button asChild className="max-sm:hidden"><Link to="/register">Create account</Link></Button>
          </nav>
        </div>
      </header>
    </>
  );
}

function AccountMenu({ user }: { user: CurrentUser }) {
  return (
    <M.Root>
      <M.Trigger className="flex h-11 items-center gap-2 rounded-full pr-2 pl-1 transition hover:bg-sunken" aria-label="Your account">
        <span aria-hidden className="grid size-9 place-items-center rounded-full bg-brand-deep text-sm font-semibold text-white">{initials(user.full_name)}</span>
        <ChevronDown className="size-4 text-subtle" />
      </M.Trigger>
      <M.Portal>
        <M.Content align="end" sideOffset={8} collisionPadding={12} className="z-50 w-72 animate-pop rounded-card border bg-surface p-2 shadow-lift">
          <M.Label className="px-3 pt-2 pb-3">
            <span className="block truncate font-semibold">{user.full_name}</span>
            <span className="block truncate text-sm text-subtle">{user.email}</span>
          </M.Label>
          <M.Separator className="mb-2 h-px bg-line" />
          <M.Item onSelect={() => void logout()} className="flex h-11 cursor-pointer items-center gap-2.5 rounded-field px-3 font-medium outline-none data-highlighted:bg-sunken"><LogOut className="size-4.5 text-subtle" />Sign out</M.Item>
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

const NAV = [{ to: "/", label: "Home", icon: House }, { to: "/requests", label: "My requests", icon: MessagesSquare }];

/** Signed-in frame: links in the header on wide screens, a tab bar on phones. */
export function AppLayout({ user }: { user: CurrentUser }) {
  useScrollToTop();
  const tab = ({ isActive }: { isActive: boolean }) =>
    cn("flex flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold", isActive ? "text-brand" : "text-subtle");
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="sticky top-0 z-30 border-b bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-6xl items-center gap-8 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {NAV.map(({ to, label }) => (
              <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => cn("rounded-full px-4 py-2 font-semibold transition", isActive ? "bg-brand-soft text-brand-hover" : "text-muted hover:text-ink")}>{label}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Button asChild className="max-md:hidden"><Link to="/requests/new"><Plus />New request</Link></Button>
            <AccountMenu user={user} />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 sm:px-6 sm:pt-8 md:pb-16"><Outlet /></main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(4rem+env(safe-area-inset-bottom))] border-t bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        <NavLink to="/" end className={tab}><House className="size-5.5" />Home</NavLink>
        <NavLink to="/requests/new" className={tab}><span className="grid size-7 place-items-center rounded-full bg-brand text-white"><Plus className="size-4.5" /></span>New</NavLink>
        <NavLink to="/requests" end className={tab}><MessagesSquare className="size-5.5" />Requests</NavLink>
      </nav>
    </div>
  );
}
