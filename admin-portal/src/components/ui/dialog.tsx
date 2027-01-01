import { X } from "lucide-react";
import { Dialog as D } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

interface Props {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string;
  children?: ReactNode; className?: string;
}

export function Dialog({ open, onOpenChange, title, description, children, className }: Props) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 animate-fade bg-black/65 backdrop-blur-[2px]" />
        <D.Content {...(description ? {} : { "aria-describedby": undefined })}
          className={cn("fixed top-1/2 left-1/2 z-50 max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg -translate-1/2 animate-pop overflow-y-auto rounded-lg border border-border-strong bg-card p-5 shadow-pop focus:outline-none sm:p-6", className)}>
          <D.Title className="pr-8 text-base font-semibold">{title}</D.Title>
          {description && <D.Description className="mt-1 text-[13px] leading-relaxed text-muted">{description}</D.Description>}
          <D.Close asChild>
            <Button variant="ghost" size="icon" className="absolute top-3.5 right-3.5" aria-label="Close"><X /></Button>
          </D.Close>
          <div className="mt-5">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

interface ConfirmProps {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string;
  action: string; onConfirm: () => void; loading?: boolean;
}

export const Confirm = ({ onConfirm, action, loading, ...p }: ConfirmProps) => (
  <Dialog {...p} className="max-w-md">
    <div className="flex justify-end gap-2">
      <Button onClick={() => p.onOpenChange(false)}>Cancel</Button>
      <Button variant="danger" onClick={onConfirm} loading={loading}>{action}</Button>
    </div>
  </Dialog>
);
