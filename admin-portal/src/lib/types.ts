export const CATEGORIES = ["ACCOUNT", "CANCEL", "CONTACT", "DELIVERY", "FEEDBACK", "INVOICE",
  "ORDER", "PAYMENT", "REFUND", "SHIPPING", "SUBSCRIPTION"] as const;
export const PRIORITIES = ["urgent", "high", "medium", "low"] as const;
export const STATUSES = ["open", "pending", "resolved"] as const;
export const CHANNELS = ["email", "chat", "web"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Status = (typeof STATUSES)[number];

export interface Prediction {
  category: Category; category_score: number; intent: string; intent_score: number;
  alternatives: { category: Category; score: number }[];
  needs_review: boolean; priority: Priority; priority_points: number;
  priority_reasons: { rule: string; points: number }[]; model_version: string;
}
export interface Ticket {
  id: number; customer_id: number | null; subject: string; message: string; customer_name: string; customer_email: string | null;
  channel: string; status: Status; category: Category; priority: Priority; resolution: string | null;
  is_demo: boolean; created_at: string; updated_at: string; prediction: Prediction;
}
export interface Suggestion {
  id: number; ticket_id: number; text: string; original_text: string; status: "draft" | "approved" | "rejected";
  generator: "llm" | "template"; generator_detail: string; evidence_sufficient: boolean;
  sources: { entry_id: number; title: string; passage: string; score: number }[];
  language: Language | null; script: Script | null; image_count: number | null;
  created_at: string; reviewed_at: string | null;
}
export interface Feedback {
  id: number; kind: "category_correction" | "priority_correction" | "approved" | "rejected" | "rating" | "customer_rating";
  old_value: string | null; new_value: string | null; edited: boolean | null; helpful: boolean | null;
  comment: string | null; created_at: string;
}
export type Language = "en" | "ne";
export type Script = "latin" | "devanagari";
export interface Writing { language: Language; script: Script; mixed: boolean }
export interface ImageAnalysis {
  description: string; findings: { kind: string; detail: string; certainty: "visible" | "possible" }[];
  relevance: "supports" | "partly" | "contradicts" | "unrelated" | "unclear"; relevance_reason: string; limits: string | null;
}
export interface Attachment {
  id: number; message_id: number | null; original_name: string; mime_type: string; size: number; width: number; height: number;
  uploader_role: "admin" | "customer"; created_at: string; analysed_at: string | null;
  analysis_status: "complete" | "unavailable" | "failed" | null; analysis: ImageAnalysis | null; analysis_detail: string | null;
}
export interface Message {
  id: number; ticket_id: number; sender_id: number | null; sender_role: "admin" | "customer";
  body: string; created_at: string; language: Language | null; script: Script | null; attachments: Attachment[];
}
export interface TicketDetail extends Ticket {
  responses: Suggestion[]; feedback: Feedback[]; messages: Message[]; record_images: Attachment[]; writing: Writing | null;
}
export interface Page<T> { items: T[]; total: number; page: number; page_size: number }
/** Router state: the list a ticket was opened from, for stepping through it. */
export interface QueueState { queue: number[]; search: string }
export interface SimilarTicket {
  id: number; subject: string; message: string; category: Category; status: Status;
  resolution: string | null; is_demo: boolean; score: number;
}
export interface KBHit { entry_id: number; title: string; kind: string; passage: string; score: number; is_evidence: boolean }
export interface KBEntry {
  id: number; title: string; content: string; kind: "faq" | "document"; is_demo: boolean;
  created_at: string; indexed_at: string | null; chunk_count: number;
}
export interface Health {
  status: string; classifier: string; embedding_model: string; indexed_tickets: number;
  indexed_passages: number; llm: string | null; vision: string | null; has_demo_data: boolean;
}
export interface Analytics {
  days: number;
  totals: { tickets: number; open: number; high_priority: number; ai_reviewed: number; kb_entries: number; in_range: number };
  volume: { date: string; tickets: number }[];
  categories: { category: Category; tickets: number }[];
  priorities: { priority: Priority; tickets: number }[];
  issues: { intent: string; category: Category; tickets: number }[];
  customer_feedback: {
    satisfied: number; not_satisfied: number;
    comments: { ticket_id: number; helpful: boolean; comment: string }[];
  };
  feedback: {
    approved: number; approved_with_edits: number; rejected: number;
    category_corrected_tickets: number; priority_corrected_tickets: number; helpful: number; not_helpful: number;
    corrections: { kind: string; from: string; to: string; count: number }[];
  };
}
export interface Scores {
  accuracy: number; macro_precision: number; macro_recall: number; macro_f1: number; weighted_f1: number;
  per_class: { label: string; precision: number; recall: number; f1: number; support: number }[];
  labels: string[]; confusion_matrix: number[][];
}
export interface ModelReport {
  version: string; trained_at: string; features: string;
  dataset: { name: string; url: string; license: string; note: string; raw_rows: number; clean_rows: number };
  split: { train_before_purge: number; train_rows: number; test_rows: number; near_duplicate_threshold: number };
  category: Scores & { review_threshold: { threshold: number; coverage: number; accuracy_when_confident: number } };
  intent: Scores;
  comparisons: { majority_class_macro_f1: number; naive_split_macro_f1: number };
  external_check?: {
    dataset: string; license: string; rows: number; accuracy: number; macro_f1: number;
    coverage_above_threshold: number; accuracy_when_confident: number; per_intent_accuracy: Record<string, number>;
    mapping: Record<string, string>;
  };
}
