import { ChevronLeft, ChevronRight, CircleAlert, ImageOff, ImagePlus, X } from "lucide-react";
import { Dialog as D } from "radix-ui";
import { useRef, useState } from "react";
import { attachmentUrl, type Attachment } from "@/lib/api";
import type { Images } from "@/lib/upload";
import { cn } from "@/lib/utils";

/** Choose, preview and remove images before sending. */
export function ImagePicker({ images, progress, sending }: { images: Images; progress: number; sending: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const { items, limits, problems, full } = images;
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!sending) images.add([...e.dataTransfer.files]); }}>
      <input ref={input} type="file" multiple hidden aria-label="Choose photos" accept={limits.types.join(",")}
        onChange={(e) => { images.add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <ul className="flex flex-wrap gap-3">
        {items.map((i) => (
          <li key={i.id} className="relative size-24 animate-pop">
            <img src={i.url} alt={i.file.name} className={cn("size-full rounded-field border object-cover transition", sending && "opacity-60")} />
            {!sending && (
              <button type="button" aria-label={`Remove ${i.file.name}`} onClick={() => images.remove(i.id)}
                className="absolute -top-2.5 -right-2.5 grid size-8 place-items-center rounded-full border-2 border-surface bg-ink text-white transition hover:bg-critical"><X className="size-4" /></button>
            )}
          </li>
        ))}
        {!full && !sending && (
          <li className={cn(!items.length && "w-full")}>
            <button type="button" onClick={() => input.current?.click()}
              className={cn("flex items-center justify-center gap-2.5 rounded-field border-2 border-dashed font-medium text-muted transition hover:border-brand hover:bg-brand-soft/40 hover:text-brand-hover",
                items.length ? "size-24 flex-col gap-1 text-sm" : "w-full px-4 py-4", over ? "border-brand bg-brand-soft/60" : "border-line-strong/60")}>
              <ImagePlus className="size-5 text-brand" />{items.length ? "Add more" : "Add photos"}
            </button>
          </li>
        )}
      </ul>
      {!items.length && <p className="mt-2 text-[15px] text-subtle">Up to {limits.max_images} JPEG, PNG or WebP images, {Math.round(limits.max_bytes / 1024 / 1024)} MB each.</p>}
      {!!problems.length && (
        <ul role="alert" className="mt-3 space-y-1 rounded-field bg-critical-soft px-4 py-3 text-[15px] text-critical">
          {problems.map((p) => <li key={p} className="flex gap-2.5 wrap-anywhere"><CircleAlert className="mt-0.5 size-4.5 shrink-0" />{p}</li>)}
        </ul>
      )}
      {sending && !!items.length && (
        <div className="mt-3">
          <p className="mb-1.5 text-[15px] text-muted">{progress < 100 ? `Uploading ${progress}%` : "Checking your photos"}</p>
          <div role="progressbar" aria-label="Upload progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-sunken">
            <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}

function Photo({ image, className }: { image: Attachment; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className={cn("grid place-items-center gap-1 bg-sunken p-2 text-center text-xs text-subtle", className)}><ImageOff className="size-5" />Photo unavailable</span>;
  return <img src={attachmentUrl(image.id)} alt={image.original_name} loading="lazy" onError={() => setBroken(true)} className={className} />;
}

/** Images in a message. Selecting one opens it large, with the others a step away. */
export function Gallery({ images, className }: { images: Attachment[]; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  if (!images.length) return null;
  const image = at === null ? undefined : images[at];
  const step = (by: number) => setAt((n) => (n! + by + images.length) % images.length);
  const arrow = "absolute top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white transition hover:bg-black/80";
  return (
    <>
      <ul className={cn("flex flex-wrap gap-2", className)}>
        {images.map((i, n) => (
          <li key={i.id}>
            <button type="button" aria-label={`Open ${i.original_name}`} onClick={() => setAt(n)} className="block overflow-hidden rounded-field border transition hover:brightness-95">
              <Photo image={i} className={cn("object-cover", images.length === 1 ? "h-44 w-56 max-w-full" : "size-28")} />
            </button>
          </li>
        ))}
      </ul>
      <D.Root open={!!image} onOpenChange={(open) => !open && setAt(null)}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 animate-fade bg-brand-deep/90" />
          <D.Content aria-describedby={undefined} className="on-deep fixed inset-0 z-50 flex animate-fade flex-col focus:outline-none"
            onKeyDown={(e) => { if (images.length > 1 && e.key === "ArrowRight") step(1); if (images.length > 1 && e.key === "ArrowLeft") step(-1); }}>
            <div className="flex items-center justify-between gap-4 p-3 text-white sm:px-5">
              <D.Title className="min-w-0 truncate font-sans font-medium">{image?.original_name}{images.length > 1 && <span className="ml-3 font-normal text-on-deep">{at! + 1} of {images.length}</span>}</D.Title>
              <D.Close aria-label="Close photo" className="grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-white/15"><X className="size-5.5" /></D.Close>
            </div>
            <div className="relative min-h-0 flex-1 p-3 pt-0 sm:p-6 sm:pt-0" onClick={(e) => { if (e.target === e.currentTarget) setAt(null); }}>
              {image && <Photo key={image.id} image={image} className="mx-auto h-full max-w-full object-contain" />}
              {images.length > 1 && <>
                <button type="button" aria-label="Previous photo" onClick={() => step(-1)} className={cn(arrow, "left-3 sm:left-6")}><ChevronLeft /></button>
                <button type="button" aria-label="Next photo" onClick={() => step(1)} className={cn(arrow, "right-3 sm:right-6")}><ChevronRight /></button>
              </>}
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  );
}
