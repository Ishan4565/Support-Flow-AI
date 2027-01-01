import { ChevronDown, ChevronsUp, CircleCheck, CircleDashed, CircleDot, Equal, FlaskConical, Languages, OctagonAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/primitives";
import type { Language, Priority, Script, Status } from "@/lib/types";
import { cn, titleCase } from "@/lib/utils";

export const PRIORITY_STYLE: Record<Priority, { icon: LucideIcon; text: string; color: string }> = {
  urgent: { icon: OctagonAlert, text: "text-critical", color: "var(--color-critical)" },
  high: { icon: ChevronsUp, text: "text-serious", color: "var(--color-serious)" },
  medium: { icon: Equal, text: "text-warning", color: "var(--color-warning)" },
  low: { icon: ChevronDown, text: "text-subtle", color: "var(--color-subtle)" },
};
const STATUS_STYLE: Record<Status, { icon: LucideIcon; text: string }> = {
  open: { icon: CircleDot, text: "text-info" },
  pending: { icon: CircleDashed, text: "text-warning" },
  resolved: { icon: CircleCheck, text: "text-good" },
};

const Label = ({ icon: Icon, tone, children }: { icon: LucideIcon; tone: string; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap text-muted"><Icon className={cn("size-3.5", tone)} />{children}</span>
);

export const PriorityBadge = ({ priority }: { priority: Priority }) =>
  <Label icon={PRIORITY_STYLE[priority].icon} tone={PRIORITY_STYLE[priority].text}>{titleCase(priority)}</Label>;
export const StatusBadge = ({ status }: { status: Status }) =>
  <Label icon={STATUS_STYLE[status].icon} tone={STATUS_STYLE[status].text}>{titleCase(status)}</Label>;

export const Tag = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn("inline-flex h-5.5 items-center gap-1 rounded-sm border border-border-strong bg-raised px-1.5 text-xs font-medium whitespace-nowrap text-muted", className)}>{children}</span>
);
export const CategoryTag = ({ category }: { category: string }) => <Tag>{titleCase(category)}</Tag>;

export const DemoTag = () => (
  <Tooltip content="Synthetic sample written for this demo. Not used for training or evaluation.">
    <span tabIndex={0} className="inline-flex items-center gap-1 rounded-sm text-xs text-subtle"><FlaskConical className="size-3" />Demo</span>
  </Tooltip>
);

export const languageName = (language: Language, script: Script) =>
  language === "en" ? "English" : script === "latin" ? "Romanized Nepali" : "Nepali (Devanagari)";

export const LanguageTag = ({ language, script, mixed }: { language: Language; script: Script; mixed?: boolean }) => (
  <Tooltip content={`Detected from the customer's latest message. Drafts use the same language and script.${mixed ? " The message also contains English words." : ""}`}>
    <span tabIndex={0} className="rounded-sm"><Tag><Languages className="size-3" />{languageName(language, script)}{mixed && ", mixed"}</Tag></span>
  </Tooltip>
);

/** Similarity or model score with a proportional bar. */
export const Score = ({ value, label }: { value: number; label: string }) => (
  <span className="inline-flex items-center gap-2" title={`${label}: ${value.toFixed(3)}`}>
    <span aria-hidden className="h-1 w-10 overflow-hidden rounded-full bg-border-strong">
      <span className="block h-full rounded-full bg-primary-hover" style={{ width: `${Math.min(1, Math.max(0, value)) * 100}%` }} />
    </span>
    <span className="font-mono text-xs text-muted tabular-nums"><span className="sr-only">{label} </span>{value.toFixed(2)}</span>
  </span>
);
