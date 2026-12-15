"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, ImageIcon, Link2, LoaderCircle, Paperclip, Plus, ReceiptText, X } from "lucide-react";
import type { Attachment } from "@/lib/attachments";
import { FIELD, PRIMARY } from "./ui";

export type Pending = { id: string; label: string; result?: Attachment; error?: string };

type Props = { disabled: boolean; onFile: (file: File, kind: "file" | "receipt") => void; onLink: (url: string) => void };

/** The + button in the message box: start from a picture, a PDF, a link or a booking. */
export function AttachMenu({ disabled, onFile, onLink }: Props) {
  const [open, setOpen] = useState<"menu" | "link" | null>(null);
  const [url, setUrl] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const kind = useRef<"file" | "receipt">("file");

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(null); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(null); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);

  const pick = (next: "file" | "receipt") => { kind.current = next; setOpen(null); picker.current?.click(); };
  const addLink = () => { if (!url.trim()) return; onLink(url.trim()); setUrl(""); setOpen(null); button.current?.focus(); };

  return <div ref={root}>
    <button ref={button} type="button" disabled={disabled} onClick={() => setOpen(open ? null : "menu")} aria-expanded={open !== null} aria-label="Add a file, link or receipt" title="Add a file, link or receipt"
      className={`flex size-9 shrink-0 items-center justify-center rounded-full transition disabled:opacity-40 ${open ? "bg-tint text-on-tint" : "text-fg hover:bg-tint"}`}>
      <Plus className={`size-5 transition-transform motion-reduce:transition-none ${open ? "rotate-45" : ""}`} /></button>
    <input ref={picker} type="file" hidden accept="image/*,application/pdf" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onFile(file, kind.current); }} />

    {open && <div role="dialog" aria-label={open === "link" ? "Add a link" : "Add to your message"} className="pop-in absolute bottom-full left-0 z-30 mb-3 w-[min(26rem,100%)] rounded-3xl border border-line bg-panel p-2 text-fg shadow-2xl">
      {open === "menu" ? <>
        <Option icon={<ImageIcon className="size-5" />} title="Upload a file" onClick={() => pick("file")}>Start from a travel photo, screenshot or PDF.</Option>
        <Option icon={<Link2 className="size-5" />} title="Add a link" more onClick={() => setOpen("link")}>Turn an article, a video or a social post into a plan.</Option>
        <Option icon={<ReceiptText className="size-5" />} title="Add a receipt" onClick={() => pick("receipt")}>Plan around a hotel, flight or train you&apos;ve booked.</Option>
      </> : <div className="p-3">
        <div className="mb-3 flex items-center gap-2"><button type="button" aria-label="Back" onClick={() => setOpen("menu")} className="rounded-full p-1.5 hover:bg-tint"><ArrowLeft className="size-4" /></button><p className="font-semibold">Add a link</p></div>
        <div className="flex gap-2">
          {/* Inside the message form, so Enter must add the link and not send the message. */}
          <input autoFocus type="text" inputMode="url" autoComplete="off" value={url} maxLength={1000} onChange={(e) => setUrl(e.target.value)} aria-label="Web address" placeholder="https://"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} className={`${FIELD} min-w-0`} />
          <button type="button" disabled={!url.trim()} onClick={addLink} className={PRIMARY}>Add</button>
        </div>
        <p className="mt-3 text-sm text-soft">Works with public pages, including YouTube, Instagram, TikTok and Pinterest. We read the text and captions, not the video itself.</p>
      </div>}
    </div>}
  </div>;
}

function Option({ icon, title, more = false, onClick, children }: { icon: ReactNode; title: string; more?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className="flex w-full items-center gap-3.5 rounded-2xl p-3 text-left transition hover:bg-tint/60">
    <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-tint text-on-tint">{icon}</span>
    <span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="block text-sm text-soft">{children}</span></span>
    {more && <ChevronRight className="size-4 text-soft" />}
  </button>;
}

/** What was added, shown above the message box so it can be checked or removed before sending. */
export function AttachedList({ items, onRemove }: { items: Pending[]; onRemove: (id: string) => void }) {
  if (!items.length) return null;
  return <ul aria-label="Added to this message" aria-live="polite" className="space-y-2 px-1 pb-2">
    {items.map((item) => <li key={item.id} className={`flex items-start gap-3 rounded-2xl px-3 py-2.5 text-sm ${item.error ? "bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-200" : "bg-tint text-on-tint"}`}>
      {item.result || item.error ? <Paperclip className="mt-0.5 size-4 shrink-0" /> : <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin motion-reduce:animate-none" />}
      <div className="min-w-0 flex-1">
        {item.result ? <details><summary className="cursor-pointer font-medium">{item.result.title}</summary>
          <ul className="mt-1.5 max-h-40 list-disc space-y-1 overflow-y-auto pl-5">{item.result.details.map((d, i) => <li key={i}>{d}</li>)}</ul></details>
          : <p className="truncate font-medium">{item.error ? item.label : `Reading ${item.label}…`}</p>}
        {item.error && <p>{item.error}</p>}
      </div>
      <button type="button" aria-label={`Remove ${item.result?.title ?? item.label}`} onClick={() => onRemove(item.id)} className="rounded-full p-1 hover:bg-panel/50"><X className="size-4" /></button>
    </li>)}
  </ul>;
}
