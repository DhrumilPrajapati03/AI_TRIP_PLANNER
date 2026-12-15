"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import type { TripMap } from "@/lib/tripMap";

export const PRIMARY = "inline-flex items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35";
export const QUIET = "inline-flex items-center justify-center gap-2 rounded-full border border-line bg-panel px-4 py-2 text-sm font-medium text-fg transition hover:border-soft";
export const FIELD = "w-full rounded-2xl border border-line bg-panel px-4 py-3 text-base text-fg outline-none transition placeholder:text-soft/70 focus:border-accent focus:ring-4 focus:ring-accent/15";

export function Tabs<T extends string>({ label, tabs, value, onChange, children }: {
  label: string; tabs: { value: T; label: string }[]; value: T; onChange: (v: T) => void; children: (v: T) => ReactNode;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const move = (e: KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.value === value);
    const to = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); onChange(tabs[to].value);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[to]?.focus();
  };
  return <>
    <div ref={list} role="tablist" aria-label={label} onKeyDown={move} className="flex gap-6 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button key={t.value} type="button" role="tab" id={`${id}-${t.value}`} aria-selected={t.value === value} tabIndex={t.value === value ? 0 : -1} onClick={() => onChange(t.value)}
          className="relative flex-none pt-1 pb-2.5 text-sm font-semibold text-soft transition after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-transparent hover:text-fg aria-selected:text-fg aria-selected:after:border-gold">
          {t.label}
        </button>
      ))}
    </div>
    {tabs.map((t) => <div key={t.value} role="tabpanel" aria-labelledby={`${id}-${t.value}`} hidden={t.value !== value}>{children(t.value)}</div>)}
  </>;
}

/** The trip's own route drawn like the road in the logo, ending in gold at the last stop. */
export function RouteSketch({ map, className = "" }: { map: TripMap | null; className?: string }) {
  const stops = map?.stops ?? [];
  const W = 320, H = 200, PAD = 46;
  const shrink = Math.cos(((stops[0]?.lat ?? 0) * Math.PI) / 180) || 1;
  const xs = stops.map((s) => s.lon * shrink), ys = stops.map((s) => -s.lat);
  const span = Math.max((Math.max(...xs) - Math.min(...xs)) / (W - 2 * PAD), (Math.max(...ys) - Math.min(...ys)) / (H - 2 * PAD)) || 1;
  const midX = (Math.max(...xs) + Math.min(...xs)) / 2, midY = (Math.max(...ys) + Math.min(...ys)) / 2;
  const points = stops.length > 1 ? stops.map((_, i) => [W / 2 + (xs[i] - midX) / span, H / 2 + (ys[i] - midY) / span])
    : [[60, 150], [130, 70], [200, 130], [262, 62]]; // no route yet: a road to somewhere
  const road = points.slice(1).reduce((d, [x, y], i) => {
    const [px, py] = points[i], bend = (i % 2 ? -1 : 1) * 0.18;
    return `${d} Q${(px + x) / 2 - (y - py) * bend} ${(py + y) / 2 + (x - px) * bend} ${x} ${y}`;
  }, `M${points[0][0]} ${points[0][1]}`);
  const [endX, endY] = points[points.length - 1];
  return <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
    <rect width={W} height={H} fill="#172a3a" />
    <path d={`M0 ${H} V128 C70 96 120 152 190 124 S290 96 ${W} 120 V${H}Z`} fill="#20394a" />
    <path d={`M0 ${H} V164 C90 140 150 186 220 160 S300 150 ${W} 160 V${H}Z`} fill="#2a4650" />
    <path d={road} fill="none" stroke="#b8c78a" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity={stops.length ? 1 : 0.55} />
    {stops.length > 0 && points.slice(0, -1).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5.5" fill="#fff" />)}
    <circle cx={endX} cy={endY} r="9" fill="#f5b83d" />
  </svg>;
}

export function PageTitle({ title, children }: { title: string; children: ReactNode }) {
  return <header className="mb-6">
    <h1 className="font-brand text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
    <p className="mt-2 max-w-xl text-soft">{children}</p>
  </header>;
}

export function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick}
    className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition ${on ? "border-accent bg-accent text-on-accent" : "border-line bg-panel hover:border-soft"}`}>
    {on && <Check className="size-3.5" />}{children}
  </button>;
}
