import { CircleAlert, CircleCheck, CircleDot, LoaderCircle, MessagesSquare, type LucideIcon } from "lucide-react";
import { Dialog as D, Slot } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import type { RequestStatus } from "@/lib/api";
import { cn } from "@/lib/utils";

const VARIANTS = {
  primary: "bg-brand text-white hover:bg-brand-hover",
  sun: "bg-sun text-brand-deep hover:bg-sun-hover",
  secondary: "border border-line-strong/60 bg-surface text-ink hover:border-brand hover:text-brand",
  ghost: "text-muted hover:bg-sunken hover:text-ink",
  deep: "border border-white/30 text-white hover:bg-white/10",
};
const SIZES = { md: "h-11 px-5 text-[15px]", lg: "h-13 px-7 text-base", icon: "size-11" };

interface ButtonProps extends ComponentProps<"button"> {
  variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES; asChild?: boolean; loading?: boolean;
}

export function Button({ className, variant = "primary", size = "md", asChild, loading, disabled, children, ...props }: ButtonProps) {
  const classes = cn(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4.5 [&_svg]:shrink-0",
    VARIANTS[variant], SIZES[size], className);
  if (asChild) return <Slot.Root className={classes} {...props}>{children}</Slot.Root>;
  return (
    <button type="button" className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <LoaderCircle className="animate-spin" />}{children}
    </button>
  );
}

export const fieldClass =
  "w-full rounded-field border border-line-strong bg-surface px-4 text-base text-ink placeholder:text-subtle transition hover:border-ink/60 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15";

export const Card = ({ className, ...p }: ComponentProps<"section">) =>
  <section className={cn("min-w-0 rounded-card border bg-surface shadow-card", className)} {...p} />;

const STATUS: Record<RequestStatus, { label: string; icon: LucideIcon; tone: string }> = {
  open: { label: "Open", icon: CircleDot, tone: "bg-open-soft text-open" },
  pending: { label: "In progress", icon: MessagesSquare, tone: "bg-progress-soft text-progress" },
  resolved: { label: "Closed", icon: CircleCheck, tone: "bg-brand-soft text-brand-hover" },
};

export function StatusPill({ status }: { status: RequestStatus }) {
  const { label, icon: Icon, tone } = STATUS[status];
  return <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap", tone)}><Icon className="size-3.5" />{label}</span>;
}

export const FormError = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="flex gap-2.5 rounded-field bg-critical-soft px-4 py-3 text-[15px] text-critical"><CircleAlert className="mt-0.5 size-4.5 shrink-0" />{children}</p>
);

export const Skeleton = ({ className }: { className?: string }) =>
  <div aria-hidden className={cn("animate-pulse rounded-field bg-sunken", className)} />;

interface NoticeProps { icon: LucideIcon; title: string; children: ReactNode; action?: ReactNode; role?: string }
export const Notice = ({ icon: Icon, title, children, action, role }: NoticeProps) => (
  <Card role={role} className="flex flex-col items-center px-6 py-14 text-center">
    <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand"><Icon className="size-6.5" /></span>
    <h2 className="mt-5 text-xl font-semibold">{title}</h2>
    <p className="mt-2 max-w-md text-muted">{children}</p>
    {action && <div className="mt-6">{action}</div>}
  </Card>
);

interface ConfirmProps {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string;
  action: string; onConfirm: () => void; loading?: boolean; error?: string;
}
export const Confirm = ({ open, onOpenChange, title, description, action, onConfirm, loading, error }: ConfirmProps) => (
  <D.Root open={open} onOpenChange={onOpenChange}>
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-40 animate-fade bg-brand-deep/50 backdrop-blur-[2px]" />
      <D.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-1/2 animate-pop rounded-card bg-surface p-6 shadow-lift focus:outline-none sm:p-7">
        <D.Title className="text-xl font-semibold">{title}</D.Title>
        <D.Description className="mt-2 text-muted">{description}</D.Description>
        {error && <div className="mt-4"><FormError>{error}</FormError></div>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <D.Close asChild><Button variant="ghost">Keep it open</Button></D.Close>
          <Button onClick={onConfirm} loading={loading}>{action}</Button>
        </div>
      </D.Content>
    </D.Portal>
  </D.Root>
);
