"use client";

import { useRef, useState, type DragEvent } from "react";
import { ArrowUp, SlidersHorizontal } from "lucide-react";
import { readFile, readLink } from "@/lib/api";
import { MESSAGE_LIMIT, withAttachments, type Attachment } from "@/lib/attachments";
import { clearDraft, readDraft } from "@/lib/preferences";
import { AttachedList, AttachMenu, type Pending } from "./AttachMenu";

const MAX_ATTACHED = 2;

export function Composer({ onSend, disabled, placeholder = "Where do you want to go?", options, onOptions }: {
  onSend: (text: string) => void; disabled: boolean; placeholder?: string;
  /** Whether the trip options are showing; leave out where they always show. */
  options?: boolean; onOptions?: () => void;
}) {
  // A trip idea picked on the product page is waiting here after sign-in.
  const [text, setText] = useState(onOptions ? "" : readDraft);
  const [items, setItems] = useState<Pending[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  const attached = items.flatMap((i) => i.result ? [i.result] : []);
  const reading = items.some((i) => !i.result && !i.error);
  const full = items.filter((i) => !i.error).length >= MAX_ATTACHED;
  const ready = !disabled && !reading && Boolean(text.trim() || attached.length);

  const submit = () => {
    if (!ready) return;
    const message = withAttachments(text.trim() || `${onOptions ? "Update my plan to fit" : "Plan a trip around"} ${attached.map((a) => a.title).join(" and ")}`, attached);
    if (message.length > MESSAGE_LIMIT) {
      setItems((old) => [...old, { id: crypto.randomUUID(), label: "Your message is too long", error: "Shorten the text or remove something you added." }]);
      return;
    }
    onSend(message);
    setText("");
    setItems([]);
    clearDraft();
    requestAnimationFrame(resize);
  };

  const add = async (label: string, read: () => Promise<Attachment>) => {
    if (disabled || full) return;
    const id = crypto.randomUUID();
    const update = (change: Partial<Pending>) => setItems((old) => old.map((i) => i.id === id ? { ...i, ...change } : i));
    setItems((old) => [...old.filter((i) => !i.error), { id, label }]);
    textareaRef.current?.focus();
    try { update({ result: await read() }); } catch (e) { update({ error: (e as Error).message }); }
  };
  const addFile = (file: File, kind: "file" | "receipt" = "file") => void add(file.name || "screenshot", () => readFile(file, kind));
  const drop = (e: DragEvent) => {
    const file = e.dataTransfer.files[0];
    if (!file) return;
    e.preventDefault(); addFile(file);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDrop={drop}
      className="relative rounded-[1.6rem] border border-line bg-panel p-2 text-fg transition focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15"
    >
      <AttachedList items={items} onRemove={(id) => setItems((old) => old.filter((i) => i.id !== id))} />
      <div className="flex items-end gap-1.5">
        <AttachMenu disabled={disabled || full} onFile={addFile} onLink={(url) => void add(url.replace(/^https?:\/\/(www\.)?/, ""), () => readLink(url))} />
        {onOptions && <button type="button" onClick={onOptions} aria-expanded={options} aria-label="Trip options" title="Trip options"
          className={`flex size-9 shrink-0 items-center justify-center rounded-full transition ${options ? "bg-tint text-on-tint" : "text-soft hover:bg-tint"}`}><SlidersHorizontal className="size-4" /></button>}
        <textarea
          ref={textareaRef}
          rows={1}
          maxLength={MESSAGE_LIMIT}
          disabled={disabled}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            resize();
          }}
          onPaste={(e) => {
            // A copied screenshot arrives as a file; pasted text is left alone.
            const file = e.clipboardData.files[0];
            if (file && !e.clipboardData.getData("text")) { e.preventDefault(); addFile(file); }
          }}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter adds a new line
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          aria-label="Message the trip planner"
          className="max-h-[200px] min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none placeholder:text-soft"
        />
        <button
          type="submit"
          disabled={!ready}
          aria-label="Send"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ArrowUp className="size-4" />
        </button>
      </div>
    </form>
  );
}
