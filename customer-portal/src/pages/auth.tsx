import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { Logo } from "@/components/layout";
import { Button, fieldClass, FormError } from "@/components/ui";
import { api, ApiError, USER_KEY, type CurrentUser } from "@/lib/api";
import { savedEmail, saveEmail } from "@/lib/storage";
import { cn, useTitle } from "@/lib/utils";

const MIN_PASSWORD = 10;
const POINTS = ["Follow every reply in one place", "Add details whenever you like", "Look back at past requests"];

export default function AuthPage({ mode }: { mode: "signin" | "register" }) {
  const registering = mode === "register";
  useTitle(registering ? "Create your account" : "Sign in");
  const { state } = useLocation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState(savedEmail);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const client = useQueryClient();

  const auth = useMutation({
    mutationFn: async () => {
      const login = { email: email.trim(), password };
      if (registering) await api("/auth/register", "POST", { ...login, full_name: name.trim() });
      else await api("/auth/login", "POST", login);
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

  const submit = (e: FormEvent) => { e.preventDefault(); auth.mutate(); };
  const longEnough = password.length >= MIN_PASSWORD;

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.15fr]">
      <aside className="on-deep hidden flex-col justify-between bg-brand-deep p-12 text-white lg:flex xl:p-16">
        <Logo onDark />
        <div>
          <p className="max-w-md font-display text-5xl leading-[1.05] font-bold tracking-[-0.025em] text-balance">Your questions, and our answers, together.</p>
          <ul className="mt-10 space-y-4 text-lg text-on-deep">
            {POINTS.map((p) => <li key={p} className="flex items-center gap-3"><Check className="size-5 text-sun" />{p}</li>)}
          </ul>
        </div>
        <p className="text-on-deep">A person sends every reply.</p>
      </aside>

      <main className="flex flex-col px-4 py-6 sm:px-6">
        <Logo className="self-start lg:hidden" />
        <div className="m-auto w-full max-w-md animate-rise py-8">
          <h1 className="text-4xl font-bold tracking-tight">{registering ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-3 text-lg text-muted">
            {state?.from ? (registering ? "Then we'll take you straight to your request." : "Sign in to continue to your request.")
              : registering ? "It takes a minute, then you can send your first request." : "Sign in to see your requests and replies."}
          </p>

          <form onSubmit={submit} className="mt-8 space-y-5">
            {registering && (
              <div>
                <label htmlFor="name" className="mb-2 block font-semibold">Full name</label>
                <input id="name" required minLength={2} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={cn(fieldClass, "h-13")} />
              </div>
            )}
            <div>
              <label htmlFor="email" className="mb-2 block font-semibold">Email address</label>
              <input id="email" required type="email" name="email" maxLength={200} autoComplete="username" placeholder="you@example.com" value={email}
                onChange={(e) => { setEmail(e.target.value); saveEmail(e.target.value); }} className={cn(fieldClass, "h-13")} />
            </div>
            <div>
              <label htmlFor="password" className="mb-2 block font-semibold">Password</label>
              <div className="relative">
                <input id="password" required type={visible ? "text" : "password"} name="password" minLength={registering ? MIN_PASSWORD : undefined} maxLength={128}
                  autoComplete={registering ? "new-password" : "current-password"} aria-describedby={registering ? "password-hint" : undefined}
                  value={password} onChange={(e) => setPassword(e.target.value)} className={cn(fieldClass, "h-13 pr-13")} />
                <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)} className="absolute inset-y-0 right-1 grid w-11 place-items-center rounded-field text-subtle hover:text-ink">
                  {visible ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </div>
              {registering && (
                <p id="password-hint" className={cn("mt-2 flex items-center gap-1.5 text-[15px]", longEnough ? "text-brand" : "text-subtle")}>
                  {longEnough && <Check className="size-4" />}At least {MIN_PASSWORD} characters
                </p>
              )}
            </div>
            {auth.isError && <FormError>{auth.error.message}</FormError>}
            <Button type="submit" size="lg" className="w-full" loading={auth.isPending}>
              {registering ? "Create account" : "Sign in"}{!auth.isPending && <ArrowRight />}
            </Button>
          </form>

          <p className="mt-8 text-center text-muted">
            {registering ? "Already have an account?" : "New here?"}{" "}
            <Link to={registering ? "/signin" : "/register"} state={state} className="rounded-sm font-semibold text-brand underline underline-offset-4 hover:text-brand-hover">{registering ? "Sign in instead" : "Create an account"}</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
