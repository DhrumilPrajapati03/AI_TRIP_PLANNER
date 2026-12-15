"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { CalendarDays, Gauge, MapPin, Minus, Plus, RotateCcw, Sparkles, Users, Wallet, Coins } from "lucide-react";
import {
  BUDGETS, CURRENCIES, DEFAULT_PREFERENCES, INTERESTS, PACES, formatRange, isDefault, today, type TripPreferences,
} from "@/lib/preferences";

type Props = { value: TripPreferences; onChange: (next: TripPreferences) => void; disabled?: boolean };
type Panel = "dates" | "guests" | "budget" | "pace" | "interests" | "origin" | "currency";

const PANEL = "pop-in absolute bottom-full z-30 mb-2 w-72 rounded-2xl border border-line bg-panel p-4 text-sm text-fg shadow-2xl";
const OPTION = "w-full rounded-xl border px-3 py-2 text-left transition";

/** Trip options the agent should respect, as chips under the composer. Each chip opens a small panel. */
export function TripOptions({ value, onChange, disabled }: Props) {
  const [open, setOpen] = useState<Panel | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const set = (patch: Partial<TripPreferences>) => onChange({ ...value, ...patch });

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(null); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);

  const guests = `${value.adults} adult${value.adults === 1 ? "" : "s"}${value.children ? ` · ${value.children} child${value.children === 1 ? "" : "ren"}` : ""} · ${value.rooms} room${value.rooms === 1 ? "" : "s"}`;
  const chip = (id: Panel, icon: ReactNode, label: string, active: boolean, panel: ReactNode) => (
    <Chip key={id} id={id} open={open === id} onToggle={() => setOpen(open === id ? null : id)} icon={icon} label={label}
      active={active} disabled={disabled}>{panel}</Chip>
  );

  return (
    <div ref={root} className="relative flex flex-wrap items-center gap-1.5" role="group" aria-label="Trip options">
      {chip("dates", <CalendarDays className="size-3.5" />, formatRange(value.start_date, value.end_date) ?? "Add dates", Boolean(value.start_date),
        <DatesPanel value={value} onChange={set} />)}
      {chip("guests", <Users className="size-3.5" />, guests, value.adults !== 2 || value.children > 0 || value.rooms !== 1, <>
        <Stepper label="Adults" note="13 or older" value={value.adults} min={1} max={16} onChange={(adults) => set({ adults })} />
        <Stepper label="Children" note="Under 13" value={value.children} min={0} max={10} onChange={(children) => set({ children })} />
        <Stepper label="Rooms" value={value.rooms} min={1} max={8} onChange={(rooms) => set({ rooms })} />
      </>)}
      {chip("budget", <Wallet className="size-3.5" />, BUDGETS.find((b) => b.value === value.budget)?.label ?? "Budget", Boolean(value.budget),
        <Choices options={BUDGETS} value={value.budget} onPick={(budget) => { set({ budget }); setOpen(null); }} />)}
      {chip("pace", <Gauge className="size-3.5" />, PACES.find((p) => p.value === value.pace)?.label ?? "Pace", Boolean(value.pace),
        <Choices options={PACES} value={value.pace} onPick={(pace) => { set({ pace }); setOpen(null); }} />)}
      {chip("interests", <Sparkles className="size-3.5" />, value.interests.length ? `${value.interests.length} interest${value.interests.length === 1 ? "" : "s"}` : "Interests", value.interests.length > 0,
        <div className="flex flex-wrap gap-1.5">
          {INTERESTS.map((i) => {
            const on = value.interests.includes(i.value);
            return <button key={i.value} type="button" aria-pressed={on}
              onClick={() => set({ interests: on ? value.interests.filter((x) => x !== i.value) : [...value.interests, i.value] })}
              className={`rounded-full border px-3 py-1 text-xs transition ${on ? "border-accent bg-accent text-on-accent" : "border-line text-soft hover:border-soft"}`}>{i.label}</button>;
          })}
        </div>)}
      {chip("origin", <MapPin className="size-3.5" />, value.origin ? `From ${value.origin}` : "From", Boolean(value.origin),
        <label className="block">
          <span className="text-xs font-medium text-soft">Starting from (city or airport)</span>
          <input value={value.origin ?? ""} maxLength={80} placeholder="e.g. Mumbai or BOM" autoFocus
            onChange={(e) => set({ origin: e.target.value.replace(/[\n\r<>{}[\]]/g, "") || undefined })}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setOpen(null); } }}
            className="mt-1.5 w-full rounded-lg border border-line bg-transparent px-3 py-2 outline-none focus:border-accent" />
        </label>)}
      {chip("currency", <Coins className="size-3.5" />, value.currency ?? "Currency", Boolean(value.currency),
        <div className="grid grid-cols-4 gap-1.5">
          {CURRENCIES.map((c) => <button key={c} type="button" aria-pressed={value.currency === c}
            onClick={() => { set({ currency: value.currency === c ? undefined : c }); setOpen(null); }}
            className={`rounded-lg border py-1.5 text-xs font-medium transition ${value.currency === c ? "border-accent bg-accent text-on-accent" : "border-line hover:border-soft"}`}>{c}</button>)}
        </div>)}
      {!isDefault(value) && (
        <button type="button" disabled={disabled} onClick={() => onChange(DEFAULT_PREFERENCES)}
          className="flex items-center gap-1 rounded-full px-2 py-1 text-xs text-soft hover:text-fg">
          <RotateCcw className="size-3" />Reset
        </button>
      )}
    </div>
  );
}

function Chip({ id, open, onToggle, icon, label, active, disabled, children }: {
  id: Panel; open: boolean; onToggle: () => void; icon: ReactNode; label: string; active: boolean; disabled?: boolean; children: ReactNode;
}) {
  const panelId = useId();
  const [left, setLeft] = useState(0);
  // The panel lines up with its chip but never leaves the row of chips, so a narrow chat column cannot cut it off.
  const toggle = (e: MouseEvent<HTMLButtonElement>) => {
    const row = e.currentTarget.offsetParent as HTMLElement | null;
    setLeft(Math.max(0, Math.min(e.currentTarget.offsetLeft, (row?.clientWidth ?? 0) - 288)));
    onToggle();
  };
  return (
    <div>
      <button type="button" onClick={toggle} disabled={disabled} aria-expanded={open} aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog" data-option={id}
        className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition disabled:opacity-50 ${active
          ? "border-transparent bg-tint text-on-tint"
          : "border-line bg-panel text-soft hover:border-soft"} ${open ? "ring-2 ring-accent/25" : ""}`}>
        {icon}{label}
      </button>
      {open && <div id={panelId} role="dialog" aria-label={label} className={PANEL} style={{ left }}>{children}</div>}
    </div>
  );
}

function DatesPanel({ value, onChange }: { value: TripPreferences; onChange: (patch: Partial<TripPreferences>) => void }) {
  const min = today();
  const field = "mt-1 w-full rounded-lg border border-line bg-transparent px-2 py-1.5 outline-none focus:border-accent dark:[color-scheme:dark]";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-medium text-soft">Start
          <input type="date" min={min} value={value.start_date ?? ""} className={field}
            onChange={(e) => {
              const start = e.target.value || undefined;
              const end = start && value.end_date && value.end_date >= start ? value.end_date : start;
              onChange({ start_date: start, end_date: end });
            }} />
        </label>
        <label className="text-xs font-medium text-soft">End
          <input type="date" min={value.start_date ?? min} value={value.end_date ?? ""} className={field}
            onChange={(e) => {
              const end = e.target.value || undefined;
              onChange(end && !value.start_date ? { start_date: end, end_date: end } : { end_date: end ?? value.start_date });
            }} />
        </label>
      </div>
      {value.start_date && <div className="flex items-center justify-between text-xs text-soft">
        <span>{formatRange(value.start_date, value.end_date)}</span>
        <button type="button" className="underline" onClick={() => onChange({ start_date: undefined, end_date: undefined })}>Clear</button>
      </div>}
    </div>
  );
}

export function Stepper({ label, note, value, min, max, onChange }: { label: string; note?: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const button = "flex size-8 items-center justify-center rounded-full border border-line transition hover:border-soft disabled:opacity-30";
  return (
    <div className="flex items-center justify-between py-1.5">
      <div><p className="font-medium">{label}</p>{note && <p className="text-xs text-soft">{note}</p>}</div>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={button}><Minus className="size-3.5" /></button>
        <span className="w-4 text-center tabular-nums" aria-live="polite">{value}</span>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={button}><Plus className="size-3.5" /></button>
      </div>
    </div>
  );
}

function Choices<T extends string>({ options, value, onPick }: { options: readonly { value: T; label: string; note: string }[]; value?: T; onPick: (v: T | undefined) => void }) {
  return (
    <div className="space-y-1.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onPick(value === o.value ? undefined : o.value)}
          className={`${OPTION} ${value === o.value ? "border-accent bg-tint text-on-tint" : "border-line hover:border-soft"}`}>
          <span className="block font-medium">{o.label}</span>
          <span className="block text-xs text-soft">{o.note}</span>
        </button>
      ))}
    </div>
  );
}
