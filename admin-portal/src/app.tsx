import { useQuery } from "@tanstack/react-query";
import { Compass } from "lucide-react";
import { lazy } from "react";
import { Link, Route, Routes } from "react-router-dom";

import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { api, isClientError, USER_KEY, type CurrentUser } from "@/lib/api";
import AuthPage from "@/pages/auth";

const Dashboard = lazy(() => import("@/pages/dashboard"));
const InboxPage = lazy(() => import("@/pages/inbox"));
const TicketPage = lazy(() => import("@/pages/ticket"));
const Knowledge = lazy(() => import("@/pages/knowledge"));
const AnalyticsPage = lazy(() => import("@/pages/analytics"));

function LoadingScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center">
        <div className="mx-auto size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <p className="mt-4 text-sm text-muted">
          Loading...
        </p>
      </div>
    </main>
  );
}

function ConnectingScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div role="alert" className="max-w-md rounded-xl border border-border bg-card p-8 text-center">
        <Compass className="mx-auto size-9 text-accent" />
        <h1 className="mt-4 text-lg font-semibold">
          Waiting for the server
        </h1>
        <p className="mt-2 text-sm text-muted">
          The admin portal can't reach its backend. It may still be starting,
          which can take up to a minute. This page keeps trying and continues
          by itself.
        </p>
      </div>
    </main>
  );
}

export function AuthGate() {
  const userQuery = useQuery({
    queryKey: USER_KEY,
    queryFn: () => api<CurrentUser>("/auth/me"),
    // Keep trying while the backend starts. "Not signed in" is a final answer.
    retry: (_, error) => !isClientError(error),
    retryDelay: 2000,
    networkMode: "always",
    staleTime: 30_000,
  });

  if (userQuery.isPending) {
    return userQuery.failureCount > 0 ? <ConnectingScreen /> : <LoadingScreen />;
  }

  const user = userQuery.data;

  if (!user?.is_active || user.role !== "admin") return <AuthPage />;

  return (
    <Routes>
      <Route element={<Shell user={user} />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/inbox/:id" element={<TicketPage />} />
        <Route path="/knowledge" element={<Knowledge />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function NotFound() {
  return (
    <EmptyState
      icon={Compass}
      title="Page not found"
      description="The address may be mistyped, or the page may have moved."
      className="py-32"
    >
      <Button asChild>
        <Link to="/">Go to dashboard</Link>
      </Button>
    </EmptyState>
  );
}
