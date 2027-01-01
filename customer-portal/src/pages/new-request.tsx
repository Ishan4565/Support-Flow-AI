import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ImagePicker } from "@/components/images";
import { Button, Card, fieldClass, FormError } from "@/components/ui";
import { requestKey, REQUESTS_KEY, type CurrentUser, type RequestDetail } from "@/lib/api";
import { clearDrafts, loadDraft, saveDraft } from "@/lib/storage";
import { TOPICS } from "@/lib/topics";
import { send, useImages } from "@/lib/upload";
import { cn, useTitle } from "@/lib/utils";

const MAX_MESSAGE = 8000;

/** A suggested subject follows the topic, but never replaces words the customer wrote. */
const isSuggested = (subject: string) => !subject.trim() || TOPICS.some((t) => t.subject === subject);

export default function NewRequestPage({ user }: { user: CurrentUser }) {
  useTitle("New request");
  const [params, setParams] = useSearchParams();
  const topic = TOPICS.find((t) => t.id === params.get("topic"));
  const [form, setForm] = useState(() => {
    const draft = loadDraft(user.id);
    return topic && isSuggested(draft.subject) ? { ...draft, subject: topic.subject } : draft;
  });
  useEffect(() => saveDraft(user.id, form), [user.id, form]);
  const images = useImages();
  const [progress, setProgress] = useState(0);
  const client = useQueryClient();
  const navigate = useNavigate();

  const create = useMutation({
    mutationFn: () => { setProgress(0); return send<RequestDetail>("/customer/tickets", { ...form, channel: "web" }, images.files, setProgress); },
    onSuccess: (request) => {
      clearDrafts();
      client.setQueryData(requestKey(request.id), request);
      void client.invalidateQueries({ queryKey: REQUESTS_KEY });
      toast.success("Your request has been sent");
      navigate(`/requests/${request.id}`, { replace: true });
    },
  });

  const choose = (id: string) => {
    const next = TOPICS.find((t) => t.id === id)!;
    setParams({ topic: id }, { replace: true });
    if (isSuggested(form.subject)) setForm({ ...form, subject: next.subject });
  };
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };
  const left = MAX_MESSAGE - form.message.length;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-4xl font-bold tracking-tight">How can we help?</h1>
      <p className="mt-3 text-lg text-muted">Pick the closest topic, then tell us about it in your own words.</p>
      <Card className="mt-8 animate-rise p-5 sm:p-8">
        <form onSubmit={submit} className="space-y-7">
          <fieldset>
            <legend className="mb-3 font-semibold">Topic <span className="font-normal text-subtle">(optional)</span></legend>
            <div className="flex flex-wrap gap-2">
              {TOPICS.map(({ id, label, icon: Icon }) => {
                const on = topic?.id === id;
                return (
                  <button key={id} type="button" aria-pressed={on} onClick={() => choose(id)}
                    className={cn("inline-flex h-11 items-center gap-2 rounded-full border px-4 font-medium transition", on ? "border-brand bg-brand-soft text-brand-hover" : "border-line-strong/60 text-muted hover:border-brand hover:text-ink")}>
                    <Icon className="size-4.5" />{label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div>
            <label htmlFor="subject" className="mb-2 block font-semibold">Subject</label>
            <input id="subject" required maxLength={200} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="A few words about the problem" className={cn(fieldClass, "h-13")} />
          </div>
          <div>
            <label htmlFor="message" className="mb-2 block font-semibold">What happened?</label>
            <textarea id="message" required minLength={5} maxLength={MAX_MESSAGE} rows={7} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} aria-describedby="message-hint" className={cn(fieldClass, "field-sizing-content min-h-44 resize-y py-3.5 leading-relaxed")} />
            <p id="message-hint" className="mt-2 text-[15px] text-subtle">It helps to include {(topic ?? TOPICS.at(-1)!).tip}.{left < 500 && ` ${left} characters left.`}</p>
          </div>
          <div>
            <p className="mb-2 font-semibold">Photos <span className="font-normal text-subtle">(optional)</span></p>
            <ImagePicker images={images} progress={progress} sending={create.isPending} />
          </div>
          {create.isError && <FormError>{create.error.message}</FormError>}
          <div className="flex flex-col-reverse gap-3 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[15px] text-subtle max-sm:text-center">Replies will appear in My requests.</p>
            <Button type="submit" size="lg" loading={create.isPending}>{!create.isPending && <Send />}Send request</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
