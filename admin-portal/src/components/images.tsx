import { ChevronLeft, ChevronRight, CircleAlert, ImageOff, Paperclip, X } from "lucide-react";
import { Dialog as D } from "radix-ui";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Attachment } from "@/lib/types";
import type { Images } from "@/lib/upload";
import { cn } from "@/lib/utils";

/** An <img> can't send headers, so the link names the app. That selects this portal's session. */
export const attachmentUrl = (id: number) => `/api/admin/attachments/${id}?app=admin`;

export function ImagePicker({ images, progress, sending, label = "Attach images" }: { images: Images; progress: number; sending: boolean; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const { items, limits, problems, full } = images;
  return (
    <div>
      <input ref={input} type="file" multiple hidden aria-label={`${label}: choose files`} accept={limits.types.join(",")}
        onChange={(e) => { images.add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      {!!items.length && (
        <ul className="mb-3 flex flex-wrap gap-2.5">
          {items.map((i) => (
            <li key={i.id} className="relative size-16">
              <img src={i.url} alt={i.file.name} title={i.file.name} className={cn("size-full rounded-md border object-cover", sending && "opacity-50")} />
              {!sending && <button type="button" aria-label={`Remove ${i.file.name}`} onClick={() => images.remove(i.id)} className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full border border-border-strong bg-raised text-muted hover:text-foreground"><X className="size-3.5" /></button>}
            </li>
          ))}
        </ul>
      )}
      {sending && items.length ? (
        <div className="flex items-center gap-3 text-xs text-subtle">
          <div role="progressbar" aria-label="Upload progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-1.5 w-40 overflow-hidden rounded-full bg-border-strong"><div className="h-full bg-primary-hover transition-[width]" style={{ width: `${progress}%` }} /></div>
          {progress < 100 ? `Uploading ${progress}%` : "Checking images"}
        </div>
      ) : (
        <Button variant="ghost" size="sm" className="-ml-2" disabled={full} onClick={() => input.current?.click()} title={`JPEG, PNG or WebP. Up to ${limits.max_images} images, ${Math.round(limits.max_bytes / 1024 / 1024)} MB each.`}><Paperclip />{label}</Button>
      )}
      {!!problems.length && <ul role="alert" className="mt-2 space-y-1 text-[13px] text-critical">{problems.map((p) => <li key={p} className="flex gap-2 wrap-anywhere"><CircleAlert className="mt-0.5 size-3.5 shrink-0" />{p}</li>)}</ul>}
    </div>
  );
}

export function Picture({ image, className }: { image: Attachment; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className={cn("grid place-items-center gap-1 bg-raised p-1 text-center text-[11px] text-subtle", className)}><ImageOff className="size-4" />Unavailable</span>;
  return <img src={attachmentUrl(image.id)} alt={image.original_name} loading="lazy" onError={() => setBroken(true)} className={className} />;
}

export function Gallery({ images, className, size = "size-20" }: { images: Attachment[]; className?: string; size?: string }) {
  const [at, setAt] = useState<number | null>(null);
  if (!images.length) return null;
  const image = at === null ? undefined : images[at];
  const step = (by: number) => setAt((n) => (n! + by + images.length) % images.length);
  return (
    <>
      <ul className={cn("flex flex-wrap gap-2", className)}>
        {images.map((i, n) => (
          <li key={i.id}><button type="button" aria-label={`Open ${i.original_name}`} title={i.original_name} onClick={() => setAt(n)} className="block overflow-hidden rounded-md border transition-colors hover:border-primary-hover"><Picture image={i} className={cn("object-cover", size)} /></button></li>
        ))}
      </ul>
      <D.Root open={!!image} onOpenChange={(open) => !open && setAt(null)}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 animate-fade bg-black/85" />
          <D.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex animate-fade flex-col focus:outline-none"
            onKeyDown={(e) => { if (images.length > 1 && e.key === "ArrowRight") step(1); if (images.length > 1 && e.key === "ArrowLeft") step(-1); }}>
            <div className="flex items-center gap-2 border-b bg-card px-4 py-2">
              <D.Title className="mr-auto min-w-0 truncate text-[13px] font-medium">{image?.original_name}<span className="ml-3 font-normal text-subtle tabular-nums">{image?.width} × {image?.height}{images.length > 1 && ` · ${at! + 1} of ${images.length}`}</span></D.Title>
              {images.length > 1 && <><Button variant="ghost" size="icon" aria-label="Previous image" onClick={() => step(-1)}><ChevronLeft /></Button><Button variant="ghost" size="icon" aria-label="Next image" onClick={() => step(1)}><ChevronRight /></Button></>}
              {image && <Button asChild variant="ghost" size="sm"><a href={attachmentUrl(image.id)} target="_blank" rel="noreferrer">Full size</a></Button>}
              <D.Close asChild><Button variant="ghost" size="icon" aria-label="Close image"><X /></Button></D.Close>
            </div>
            <div className="min-h-0 flex-1 p-4" onClick={(e) => { if (e.target === e.currentTarget) setAt(null); }}>
              {image && <Picture key={image.id} image={image} className="mx-auto h-full max-w-full object-contain" />}
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  );
}
