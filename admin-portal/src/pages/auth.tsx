import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Card } from "@/components/ui/primitives";
import { api, ApiError, USER_KEY, type CurrentUser } from "@/lib/api";

// The email survives closing the tab. The password is never stored here; that is
// the job of the browser's password manager.
const EMAIL_KEY = "supportflow.admin.email";

function savedEmail() {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? "";
  } catch {
    return ""; // Storage is blocked in this browser.
  }
}

function saveEmail(email: string) {
  try {
    localStorage.setItem(EMAIL_KEY, email);
  } catch {
    // Signing in still works without it.
  }
}

export default function AuthPage() {
  const [email, setEmail] = useState(savedEmail);
  const [password, setPassword] = useState("");
  const client = useQueryClient();

  const login = useMutation({
    mutationFn: async () => {
      await api("/auth/login", "POST", { email: email.trim(), password });
      try {
        return await api<CurrentUser>("/auth/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          throw new Error("Your details are correct, but the browser did not keep the session cookie. Allow cookies for this site and try again.");
        }
        throw e;
      }
    },
    onSuccess: (user) => {
      // Never show one account data that was cached for another.
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== USER_KEY[0] });
      client.setQueryData(USER_KEY, user);
    },
  });

  const submit = (e: FormEvent) => { e.preventDefault(); login.mutate(); };

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center gap-2.5 text-[15px] font-semibold"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" />SupportFlow<span className="font-normal text-muted">Admin</span></div>
        <Card className="p-6">
          <h1 className="text-lg font-semibold tracking-tight">Sign in to the admin portal</h1>
          <p className="mt-1 text-[13px] text-muted">For support staff with an administrator account.</p>
          <form onSubmit={submit} className="mt-5 space-y-4">
            <Field label="Email address">{(id) => <Input id={id} required type="email" name="email" maxLength={200} autoComplete="username" value={email} onChange={(e) => { setEmail(e.target.value); saveEmail(e.target.value); }} />}</Field>
            <Field label="Password">{(id) => <Input id={id} required type="password" name="password" maxLength={128} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
            {login.isError && <p role="alert" className="flex gap-2 rounded-md border border-critical/30 bg-critical/10 px-3 py-2.5 text-[13px]"><CircleAlert className="mt-0.5 size-4 shrink-0 text-critical" />{login.error.message}</p>}
            <Button type="submit" variant="primary" className="w-full" loading={login.isPending}>Sign in</Button>
          </form>
        </Card>
        {/* A full page load, because the customer portal is a separate application. */}
        <p className="mt-4 text-[13px] text-subtle">Looking for help with an order or account? <a href="/" className="rounded-sm text-accent hover:underline">Go to the customer portal</a></p>
      </div>
    </main>
  );
}
