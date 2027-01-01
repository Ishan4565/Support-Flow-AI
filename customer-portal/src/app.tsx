import { useQuery } from "@tanstack/react-query";
import { Compass, Unplug } from "lucide-react";
import type { ReactNode } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppLayout } from "@/components/layout";
import { Button, Notice } from "@/components/ui";
import { api, isClientError, USER_KEY, type CurrentUser } from "@/lib/api";
import { useTitle } from "@/lib/utils";
import AuthPage from "@/pages/auth";
import HomePage from "@/pages/home";
import LandingPage from "@/pages/landing";
import NewRequestPage from "@/pages/new-request";
import RequestPage from "@/pages/request";
import RequestsPage from "@/pages/requests";

const Centered = ({ children }: { children: ReactNode }) =>
  <main className="grid min-h-dvh place-items-center px-4">{children}</main>;

export function App() {
  const query = useQuery({
    queryKey: USER_KEY,
    queryFn: () => api<CurrentUser>("/auth/me"),
    // Keep trying while the backend starts. "Not signed in" is a final answer.
    retry: (_, error) => !isClientError(error),
    retryDelay: 2000,
    networkMode: "always",
    staleTime: 30_000,
  });

  if (query.isPending) return (
    <Centered>
      {query.failureCount > 0
        ? <Notice role="alert" icon={Unplug} title="We'll be right with you">We can't reach the support service just now. This page keeps trying and will open by itself.</Notice>
        : <img src="/favicon.svg" alt="Loading" className="size-12 animate-pulse" />}
    </Centered>
  );

  const user = query.data?.is_active && query.data.role === "customer" ? query.data : undefined;

  if (!user) return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/signin" element={<AuthPage key="signin" mode="signin" />} />
      <Route path="/register" element={<AuthPage key="register" mode="register" />} />
      <Route path="/requests/*" element={<ToSignIn />} />
      <Route path="*" element={<Centered><NotFound /></Centered>} />
    </Routes>
  );

  return (
    <Routes>
      <Route element={<AppLayout user={user} />}>
        <Route path="/" element={<HomePage user={user} />} />
        <Route path="/requests" element={<RequestsPage user={user} />} />
        <Route path="/requests/new" element={<NewRequestPage user={user} />} />
        <Route path="/requests/:id" element={<RequestPage user={user} />} />
        <Route path="/signin" element={<AfterSignIn />} />
        <Route path="/register" element={<AfterSignIn />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

/** Remembers where the visitor was going, so signing in continues there. */
function ToSignIn() {
  const { pathname, search } = useLocation();
  return <Navigate to="/signin" replace state={{ from: pathname + search }} />;
}

function AfterSignIn() {
  const from = (useLocation().state as { from?: string } | null)?.from;
  return <Navigate to={from ?? "/"} replace />;
}

function NotFound() {
  useTitle("Page not found");
  return <Notice icon={Compass} title="We can't find that page" action={<Button asChild><Link to="/">Go to the home page</Link></Button>}>The address may be mistyped, or the page may have moved.</Notice>;
}
