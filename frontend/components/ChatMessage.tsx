"use client";

import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, Check, Copy, Download, Paperclip, RotateCcw } from "lucide-react";
import { BrandMark } from "@/components/brand/Logo";
import { parseTripMap } from "@/lib/tripMap";
import { splitAttachments } from "@/lib/attachments";
import { PlanAnswer, type PlaceActions } from "./PlanAnswer";
import type { Message } from "@/lib/conversations";

function AgentAvatar() {
  return <BrandMark className="mt-0.5 size-8 shrink-0 max-sm:hidden" />;
}

function Markdown({ children }: { children: string }) {
  return (
    <div className="prose prose-slate max-w-none text-fg dark:prose-invert prose-headings:font-brand prose-headings:font-semibold prose-headings:tracking-tight prose-headings:text-fg prose-strong:text-fg prose-table:my-0 prose-h1:text-2xl prose-h2:text-xl prose-h3:text-lg prose-a:text-fg prose-th:bg-tint prose-th:text-on-tint prose-th:px-3 prose-td:px-3 prose-th:py-2 prose-td:py-2">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Itineraries often contain wide cost tables: scroll them instead of the page
          table: (props) => (
            <div className="overflow-x-auto rounded-2xl border border-line">
              <table {...props} />
            </div>
          ),
          a: (props) => <a {...props} target="_blank" rel="noreferrer" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-soft transition hover:bg-tint hover:text-on-tint"
    >
      {children}
      {label}
    </button>
  );
}

function PlanActions({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { setCopied(false); }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "travel_plan.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="mt-2 flex gap-1">
      <IconButton label={copied ? "Copied" : "Copy"} onClick={copy}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </IconButton>
      <IconButton label="Download .md" onClick={download}>
        <Download className="size-3.5" />
      </IconButton>
    </div>
  );
}

export function ChatMessage({ message, onRetry, places }: { message: Message; onRetry?: () => void; places: PlaceActions }) {
  const map = useMemo(() => message.role === "assistant" ? parseTripMap(message.trip_map) : null, [message]);
  if (message.role === "user") {
    const { text, attached } = splitAttachments(message.content);
    return (
      <div className="flex flex-col items-end gap-2">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-tint px-5 py-3 text-[15px] text-on-tint">
          {text}
        </div>
        {attached.map((a, i) => <details key={i} className="max-w-[85%] rounded-2xl border border-line bg-panel px-4 py-2.5 text-sm">
          <summary className="cursor-pointer font-medium"><Paperclip className="mr-1.5 inline size-3.5" />{a.title}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-soft">{a.details.map((d, n) => <li key={n}>{d}</li>)}</ul>
        </details>)}
      </div>
    );
  }

  if (message.error) {
    return (
      <div className="flex gap-3">
        <AgentAvatar />
        <div className="flex-1 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>{message.content}</p>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-white px-2.5 py-1 text-xs font-medium text-red-800 shadow-sm ring-1 ring-red-200 hover:bg-red-100 dark:bg-red-900/40 dark:text-red-100 dark:ring-red-800"
            >
              <RotateCcw className="size-3.5" />
              Try again
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <AgentAvatar />
      <div className="min-w-0 flex-1">
        {map?.places.length ? <PlanAnswer content={message.content} map={map} actions={places} markdown={(text) => <Markdown>{text}</Markdown>} />
          : <Markdown>{message.content}</Markdown>}
        <PlanActions content={message.content} />
      </div>
    </div>
  );
}

/** While a plan is made: what the planner is doing now, with the finished steps above it. */
export function ThinkingMessage({ steps = [] }: { steps?: string[] }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const done = steps.slice(0, -1).slice(-4);
  const now = steps.at(-1) ?? "Checking weather, places and costs";
  return (
    <div className="flex gap-3">
      <AgentAvatar />
      <div className="min-w-0 py-1.5 text-sm text-soft">
        {done.length > 0 && <ul className="mb-2 space-y-1.5" aria-label="Done so far">
          {done.map((step, i) => <li key={`${i}-${step}`} className="flex items-start gap-2">
            <Check className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
            <span className="break-words">{step}</span>
          </li>)}
        </ul>}
        <p className="flex items-start gap-2 text-fg">
          <span className="mt-1.5 flex shrink-0 gap-1" aria-hidden>
            {[0, 150, 300].map((delay) => (
              <span key={delay} className="size-1.5 animate-bounce rounded-full bg-gold" style={{ animationDelay: `${delay}ms` }} />
            ))}
          </span>
          <span className="break-words">{now}… {seconds > 0 && <span className="text-soft tabular-nums">{seconds}s</span>}</span>
        </p>
      </div>
    </div>
  );
}
