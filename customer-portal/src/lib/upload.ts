import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, readError } from "@/lib/api";

export interface UploadLimits { max_images: number; max_bytes: number; types: string[] }
const DEFAULTS: UploadLimits = { max_images: 5, max_bytes: 8 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp"] };

export interface Picked { id: number; file: File; url: string }

let nextId = 1;

/** The images chosen for one message. Previews are released when they are no longer shown. */
export function useImages() {
  const { data } = useQuery({ queryKey: ["upload-limits"], queryFn: () => api<UploadLimits>("/customer/upload-limits"), staleTime: Infinity, retry: false });
  const limits = data?.types ? data : DEFAULTS;
  const [items, setItems] = useState<Picked[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const current = useRef(items);
  current.current = items;
  useEffect(() => () => current.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  const add = (files: File[]) => {
    const found: string[] = [];
    const good = files.filter((f) => {
      if (!limits.types.includes(f.type)) found.push(`${f.name} can't be used. Choose a JPEG, PNG or WebP image.`);
      else if (f.size > limits.max_bytes) found.push(`${f.name} is larger than ${megabytes(limits.max_bytes)}.`);
      else return true;
      return false;
    });
    const room = Math.max(0, limits.max_images - items.length);
    if (good.length > room) found.push(`You can attach up to ${limits.max_images} images at a time.`);
    setProblems(found);
    setItems([...items, ...good.slice(0, room).map((file) => ({ id: nextId++, file, url: URL.createObjectURL(file) }))]);
  };
  const remove = (id: number) => {
    items.filter((i) => i.id === id).forEach((i) => URL.revokeObjectURL(i.url));
    setItems(items.filter((i) => i.id !== id));
    setProblems([]);
  };
  const clear = () => { items.forEach((i) => URL.revokeObjectURL(i.url)); setItems([]); setProblems([]); };
  return { items, files: items.map((i) => i.file), problems, limits, add, remove, clear, full: items.length >= limits.max_images };
}
export type Images = ReturnType<typeof useImages>;

const megabytes = (bytes: number) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;

/** Sends a form. XMLHttpRequest is used because fetch cannot report upload progress. */
export function send<T>(path: string, fields: Record<string, string>, files: File[], onProgress: (percent: number) => void): Promise<T> {
  if (!files.length) return api<T>(path, "POST", fields);
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  files.forEach((f) => form.append("images", f, f.name));
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api${path}`);
    request.setRequestHeader("X-SupportFlow-App", "customer");
    request.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    request.onerror = () => reject(new ApiError("The upload was interrupted. Your message is still here, so check your connection and try again.", 0));
    request.onload = () => {
      let data: unknown = null;
      try { data = JSON.parse(request.responseText); } catch { /* Not JSON, for example from a proxy. */ }
      if (request.status >= 200 && request.status < 300 && data) resolve(data as T);
      else reject(readError(data, request.status));
    };
    request.send(form);
  });
}
