import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleHelp, Eye, Images as ImagesIcon, ScanSearch } from "lucide-react";
import { useState } from "react";
import { Tag } from "@/components/badges";
import { Gallery, ImagePicker } from "@/components/images";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/primitives";
import { api, useAction } from "@/lib/api";
import type { Attachment, Health, ImageAnalysis, TicketDetail } from "@/lib/types";
import { send, useImages } from "@/lib/upload";
import { titleCase } from "@/lib/utils";

const RELEVANCE: Record<ImageAnalysis["relevance"], string> = {
  supports: "Fits the complaint", partly: "Partly fits the complaint", contradicts: "Does not fit the complaint",
  unrelated: "Seems unrelated", unclear: "Relevance unclear",
};

function Result({ image }: { image: Attachment }) {
  const a = image.analysis;
  if (image.analysis_status !== "complete" || !a) return (
    <p className="flex gap-2 text-[13px] leading-relaxed text-muted"><CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
      <span><strong className="font-medium text-foreground">{image.analysis_status ? "Not analysed." : "Analysis pending."}</strong> {image.analysis_detail ?? "Results appear here shortly."}{image.analysis_status && " Check the image yourself."}</span></p>
  );
  const group = (certainty: "visible" | "possible") => a.findings.filter((f) => f.certainty === certainty);
  const section = (title: string, icon: typeof Eye, tone: string, findings: ImageAnalysis["findings"]) => {
    const Icon = icon;
    return !!findings.length && (
      <div><h4 className={`flex items-center gap-1.5 text-xs font-medium ${tone}`}><Icon className="size-3.5" />{title}</h4>
        <ul className="mt-1 space-y-1">{findings.map((f, i) => <li key={i} className="text-[13px] leading-relaxed text-muted"><span className="text-foreground">{titleCase(f.kind)}:</span> {f.detail}</li>)}</ul></div>
    );
  };
  return (
    <div className="space-y-2.5">
      <p className="text-[13px] leading-relaxed">{a.description}</p>
      {section("Visible in the image", Eye, "text-info", group("visible"))}
      {section("Possible, not certain", CircleHelp, "text-warning", group("possible"))}
      {!a.findings.length && <p className="text-[13px] text-muted">No damage noticed.</p>}
      <p className="text-[13px] leading-relaxed text-muted"><Tag className="mr-2">{RELEVANCE[a.relevance]}</Tag>{a.relevance_reason}</p>
      {a.limits && <p className="text-xs leading-relaxed text-subtle">Limits: {a.limits}</p>}
    </div>
  );
}

/** Images of the customer's problem, with what the AI sees in them kept apart from verified facts. */
export function Evidence({ ticket }: { ticket: TicketDetail }) {
  const picked = useImages();
  const [progress, setProgress] = useState(0);
  const images = [...ticket.messages.filter((m) => m.sender_role === "customer").flatMap((m) => m.attachments), ...ticket.record_images];
  const analyse = useAction(() => api<TicketDetail>(`/tickets/${ticket.id}/image-analysis`, "POST"));
  const add = useAction(() => { setProgress(0); return send<TicketDetail>(`/tickets/${ticket.id}/attachments`, {}, picked.files, setProgress); }, "Images added to the ticket");
  const unfinished = images.some((i) => i.analysis_status !== "complete");
  // Without a configured model the button could never work, so it is not offered.
  const { data: health } = useQuery({ queryKey: ["health"], queryFn: () => api<Health>("/health") });
  const off = !!health && !health.vision;
  const analysed = images.some((i) => i.analysis_status === "complete");
  return (
    <Card>
      <CardHeader title="Images" icon={ImagesIcon} description={images.length ? undefined : "Add photos you received elsewhere, for example by email."}>
        {unfinished && !off && <Button size="sm" loading={analyse.isPending} onClick={() => analyse.mutate()}>{!analyse.isPending && <ScanSearch />}{analyse.isPending ? "Analysing" : "Analyse images"}</Button>}
      </CardHeader>
      {unfinished && off && <p role="note" className="mx-4 mb-3 rounded-md border border-warning/25 bg-warning/8 px-3 py-2 text-[13px] leading-relaxed"><strong className="font-medium">Image analysis is unavailable.</strong> No AI has looked at these images. Uploads and replies work as usual.</p>}
      {analysed && <p className="mx-4 mb-3 rounded-md border border-info/25 bg-info/8 px-3 py-2 text-[13px] leading-relaxed"><strong className="font-medium">AI observations, not verified facts.</strong> Confirm them yourself before deciding on a refund, exchange or warranty.</p>}
      {!!images.length && (
        <ul className="divide-y border-t">
          {images.map((i) => (
            <li key={i.id} aria-label={i.original_name} className="flex gap-3 px-4 py-3">
              <div className="w-20 shrink-0"><Gallery images={[i]} /><p className="mt-1 text-[11px] text-subtle">{i.uploader_role === "customer" ? "Customer" : "Staff only"}</p></div>
              <div className="min-w-0 flex-1"><Result image={i} /></div>
            </li>
          ))}
        </ul>
      )}
      <div className="border-t px-4 py-2.5">
        <ImagePicker label="Add images for staff" images={picked} progress={progress} sending={add.isPending} />
        {!!picked.items.length && !add.isPending && <div className="mt-2 flex flex-wrap items-center gap-3"><Button size="sm" variant="primary" onClick={() => add.mutate(undefined, { onSuccess: picked.clear })}>Add to ticket</Button><span className="text-xs text-subtle">The customer won't see these.</span></div>}
      </div>
    </Card>
  );
}
