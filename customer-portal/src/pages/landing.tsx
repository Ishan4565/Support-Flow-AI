import { ArrowRight, Check, ChevronDown, Lock, MessagesSquare, Star, UserRoundCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Logo, PublicHeader } from "@/components/layout";
import { Button } from "@/components/ui";
import { TOPICS } from "@/lib/topics";
import { cn, useTitle } from "@/lib/utils";

const STEPS = [
  { title: "Tell us what happened", text: "Write it in your own words. Pick a topic if it helps, and we take care of the sorting." },
  { title: "Talk to our team", text: "Replies arrive in the same conversation. Add details whenever you remember them." },
  { title: "Close it when it's sorted", text: "You decide when you're done, then tell us whether we got it right." },
];

const FAQ = [
  { q: "Who answers my request?", a: "Someone on our support team. Software helps sort requests and suggest answers, but a person sends every reply." },
  { q: "How will I know there's a reply?", a: "Sign in and open My requests. Anything that changed since you last looked is marked Updated. We don't send email notifications yet." },
  { q: "Can I add something after sending?", a: "Yes. Open the request and write another message. You can keep adding to it until it's closed." },
  { q: "What if the problem comes back after closing?", a: "Start a new request and mention the old number. Closed requests stay in your account so you can look back at them." },
];

function Example() {
  const bubble = "max-w-[88%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed";
  return (
    <figure aria-label="An example conversation" className="on-deep relative animate-rise rounded-[28px] bg-brand-deep p-4 [animation-delay:120ms] sm:p-6">
      <div className="rounded-card bg-surface shadow-lift">
        <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
          <p className="font-display text-lg font-semibold">My parcel hasn't arrived</p>
          <span className="rounded-full bg-progress-soft px-3 py-1 text-[13px] font-semibold whitespace-nowrap text-progress">In progress</span>
        </div>
        <div className="space-y-3 p-5">
          <p className={cn(bubble, "ml-auto rounded-br-md bg-brand text-white")}>Tracking has said “out for delivery” since Tuesday. Is it lost?</p>
          <p className={cn(bubble, "rounded-bl-md bg-sunken")}>Sorry about the wait. I've checked with the courier: it was held at the depot. Is your address still the same?</p>
          <p className={cn(bubble, "ml-auto rounded-br-md bg-brand text-white")}>Yes, nothing has changed. Thank you!</p>
        </div>
      </div>
      <figcaption className="mt-4 text-center text-sm text-on-deep">An example conversation</figcaption>
    </figure>
  );
}

export default function LandingPage() {
  useTitle("Customer support");
  return (
    <>
      <PublicHeader />
      <main id="main">
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-20 sm:px-6 lg:grid-cols-[1.08fr_1fr] lg:gap-16 lg:pt-20 lg:pb-28">
          <div className="animate-rise">
            <h1 className="text-[2.75rem] leading-[1.03] font-bold tracking-[-0.03em] sm:text-6xl">Good help starts with a real conversation.</h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted sm:text-xl">Tell us what's wrong, follow every reply in one place, and always know where things stand.</p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg"><Link to="/register">Get help now<ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="secondary"><Link to="/signin">Check a request</Link></Button>
            </div>
          </div>
          <Example />
        </section>

        <section aria-labelledby="topics" className="border-y bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 id="topics" className="text-2xl font-semibold tracking-tight">What do you need help with?</h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {TOPICS.map(({ id, label, hint, icon: Icon }) => (
                <li key={id}>
                  <Link to={`/requests/new?topic=${id}`} className="group flex items-center gap-4 rounded-card border p-4 transition hover:border-brand hover:bg-brand-soft/40">
                    <span className="grid size-11 shrink-0 place-items-center rounded-field bg-brand-soft text-brand"><Icon className="size-5" /></span>
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block text-[15px] text-subtle">{hint}</span></span>
                    <ArrowRight className="size-4.5 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="how" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
          <h2 id="how" className="max-w-xl text-3xl font-bold tracking-tight sm:text-[2.5rem] sm:leading-tight">From problem to sorted in three steps</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {STEPS.map(({ title, text }, i) => (
              <li key={title} className="border-t-2 border-brand pt-5">
                <span aria-hidden className="font-display text-5xl font-bold text-brand">{i + 1}</span>
                <h3 className="mt-4 text-xl font-semibold">{title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-label="What to expect" className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 sm:px-6 md:grid-cols-2 lg:pb-28">
          <div className="flex flex-col rounded-[28px] bg-brand-deep p-8 text-white md:row-span-2 sm:p-10">
            <UserRoundCheck className="size-9 text-sun" />
            <h2 className="mt-8 text-3xl font-bold tracking-tight sm:text-4xl md:mt-auto md:pt-20">A person sends every reply.</h2>
            <p className="mt-4 max-w-md text-lg leading-relaxed text-on-deep">Software helps us find the right answer faster. It never answers you by itself.</p>
          </div>
          <div className="rounded-[28px] border bg-surface p-8">
            <MessagesSquare className="size-7 text-brand" />
            <h2 className="mt-5 text-xl font-semibold">One thread, nothing repeated</h2>
            <p className="mt-2 leading-relaxed text-muted">Your whole history stays with the request, so whoever picks it up can see what's been said.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-[28px] border bg-surface p-7"><Lock className="size-7 text-brand" /><h2 className="mt-5 text-xl font-semibold">Private to you</h2><p className="mt-2 leading-relaxed text-muted">Only you and our support team can open your requests.</p></div>
            <div className="rounded-[28px] bg-sun p-7 text-brand-deep"><Star className="size-7" /><h2 className="mt-5 text-xl font-semibold">Your say counts</h2><p className="mt-2 leading-relaxed">Rate the help you got once a request is closed.</p></div>
          </div>
        </section>

        <section aria-labelledby="faq" className="border-t bg-surface">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
            <h2 id="faq" className="text-3xl font-bold tracking-tight">Good to know</h2>
            <div className="divide-y border-y">
              {FAQ.map(({ q, a }) => (
                <details key={q} className="group">
                  <summary className="flex list-none items-center justify-between gap-4 rounded-lg py-5 text-lg font-semibold [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="size-5 shrink-0 text-subtle transition group-open:rotate-180" /></summary>
                  <p className="max-w-prose pb-6 leading-relaxed text-muted">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="on-deep bg-brand-deep text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-4 py-16 sm:px-6 md:flex-row md:items-center">
            <div>
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Ready when you are.</h2>
              <p className="mt-3 flex items-center gap-2 text-lg text-on-deep"><Check className="size-5 text-sun" />All you need is a name, an email and a password.</p>
            </div>
            <Button asChild size="lg" variant="sun"><Link to="/register">Create your account<ArrowRight /></Link></Button>
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-[15px] text-subtle sm:px-6">
        <Logo className="text-ink" />
        {/* A full page load, because the admin portal is a separate application. */}
        <a href="/admin/" className="rounded-md hover:text-ink hover:underline">Support team sign-in</a>
      </footer>
    </>
  );
}
