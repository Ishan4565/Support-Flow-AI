import { CreditCard, MessageCircleQuestion, Package, ReceiptText, Truck, UserRound, type LucideIcon } from "lucide-react";

export interface Topic { id: string; label: string; hint: string; icon: LucideIcon; subject: string; tip: string }

/** Starting points only. The support system works out the category from what is written. */
export const TOPICS: Topic[] = [
  { id: "order", label: "Orders", hint: "Change, cancel or check one", icon: Package, subject: "Question about my order", tip: "your order number and what you'd like to change" },
  { id: "delivery", label: "Delivery", hint: "Late, missing or wrong address", icon: Truck, subject: "Problem with my delivery", tip: "your order number and the delivery date you were given" },
  { id: "refund", label: "Refunds", hint: "Ask for one or follow it up", icon: ReceiptText, subject: "Question about a refund", tip: "your order number and the reason for the refund" },
  { id: "payment", label: "Payments", hint: "Charges, cards and invoices", icon: CreditCard, subject: "Problem with a payment", tip: "the date and amount, but never your full card number" },
  { id: "account", label: "Account", hint: "Access, details and settings", icon: UserRound, subject: "Help with my account", tip: "what you were trying to do and any message you saw" },
  { id: "other", label: "Something else", hint: "Anything not listed here", icon: MessageCircleQuestion, subject: "", tip: "what happened and what you expected instead" },
];
