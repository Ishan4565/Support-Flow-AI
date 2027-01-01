import { Check, ChevronDown } from "lucide-react";
import { Select as S } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const field = "w-full rounded-md border border-border-strong bg-background/60 text-sm text-foreground placeholder:text-subtle transition-colors hover:border-subtle/60 focus:border-primary-hover focus:outline-none focus:ring-3 focus:ring-primary/20 disabled:opacity-60";

export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(field, "h-9 px-3", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) =>
  <textarea className={cn(field, "min-h-24 resize-y px-3 py-2.5 leading-relaxed", className)} {...p} />;

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex justify-between text-[13px] font-medium text-foreground">
        {label}{hint && <span className="font-normal text-subtle">{hint}</span>}
      </label>
      {children(id)}
    </div>
  );
}

export interface Option { value: string; label: ReactNode }
interface SelectProps {
  value: string; onValueChange: (v: string) => void; options: Option[]; label: string;
  className?: string; disabled?: boolean; id?: string;
}

export function Select({ value, onValueChange, options, label, className, disabled, id }: SelectProps) {
  return (
    <S.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <S.Trigger id={id} aria-label={label}
        className={cn(field, "inline-flex h-9 items-center justify-between gap-2 bg-raised px-3 text-left whitespace-nowrap", className)}>
        <S.Value /><S.Icon><ChevronDown className="size-3.5 text-subtle" /></S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content position="popper" sideOffset={5}
          className="z-60 max-h-80 min-w-(--radix-select-trigger-width) animate-pop overflow-hidden rounded-lg border border-border-strong bg-raised p-1 shadow-pop">
          <S.Viewport>
            {options.map((o) => (
              <S.Item key={o.value} value={o.value}
                className="relative flex h-8 cursor-pointer items-center rounded-sm pr-8 pl-2.5 text-[13px] text-muted outline-none select-none data-highlighted:bg-hover data-highlighted:text-foreground data-[state=checked]:text-foreground">
                <S.ItemText>{o.label}</S.ItemText>
                <S.ItemIndicator className="absolute right-2"><Check className="size-3.5 text-accent" /></S.ItemIndicator>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
