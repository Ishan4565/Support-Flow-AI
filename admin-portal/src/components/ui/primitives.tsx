import { CircleAlert, type LucideIcon } from "lucide-react";
import { Tooltip as T } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export const Card = ({ className, ...p }: ComponentProps<"section">) =>
  <section className={cn("min-w-0 rounded-lg border bg-card shadow-card", className)} {...p} />;

interface HeaderProps { title: string; description?: ReactNode; icon?: LucideIcon; children?: ReactNode; className?: string }
export const CardHeader = ({ title, description, icon: Icon, children, className }: HeaderProps) => (
  <header className={cn("flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5", className)}>
    <div className="min-w-0">
      <h2 className="flex items-center gap-2 text-sm font-semibold">{Icon && <Icon className="size-4 text-subtle" />}{title}</h2>
      {description && <p className="mt-0.5 text-[13px] text-subtle">{description}</p>}
    </div>
    {children}
  </header>
);

export const Kbd = ({ children }: { children: ReactNode }) =>
  <kbd className="rounded-sm border border-border-strong bg-raised px-1.5 py-0.5 font-mono text-[11px] text-muted">{children}</kbd>;

export const Skeleton = ({ className }: { className?: string }) =>
  <div aria-hidden className={cn("animate-pulse rounded-md bg-raised", className)} />;

export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content sideOffset={6} collisionPadding={10}
          className="z-60 max-w-64 animate-fade rounded-md border border-border-strong bg-raised px-2.5 py-1.5 text-xs leading-relaxed text-muted shadow-pop">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

interface EmptyProps { icon: LucideIcon; title: string; description: ReactNode; children?: ReactNode; className?: string }
export const EmptyState = ({ icon: Icon, title, description, children, className }: EmptyProps) => (
  <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
    <div className="mb-3.5 grid size-10 place-items-center rounded-lg border border-border-strong bg-raised"><Icon className="size-4.5 text-accent" /></div>
    <h3 className="text-sm font-semibold">{title}</h3>
    <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted">{description}</p>
    {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>
);

export const ErrorState = ({ error, retry, className }: { error: Error; retry?: () => void; className?: string }) => (
  <EmptyState icon={CircleAlert} title="This didn't load" description={error.message} className={className}>
    {retry && <Button size="sm" onClick={retry}>Try again</Button>}
  </EmptyState>
);

export const PageHeader = ({ title, description, children }: { title: string; description: ReactNode; children?: ReactNode }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      <p className="mt-0.5 text-[13px] text-muted">{description}</p>
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);
