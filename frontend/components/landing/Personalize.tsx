"use client";

import { useId, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { savePreferences } from "@/lib/preferences";
import { BASES, BASE_COLORS, INTERESTS, PACES, TIERS, estimate, range, type Interest, type Pace, type Tier } from "./sample";

const CHIP = "rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage/50";

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const id = useId();
  const button = "grid size-9 place-items-center rounded-full ring-1 ring-white/30 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage/50 disabled:opacity-30";
  return <div className="flex items-center justify-between gap-4" role="group" aria-labelledby={id}>
    <span id={id} className="text-[15px] text-white/85">{label}</span>
    <span className="flex items-center gap-3">
      <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={button}><Minus className="size-4" /></button>
      <output aria-live="polite" className="w-5 text-center text-lg font-medium tabular-nums">{value}</output>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={button}><Plus className="size-4" /></button>
    </span>
  </div>;
}

/** The planner adapts to how someone travels. Choices made here are saved as their trip options. */
export function Personalize() {
  const [tier, setTier] = useState<Tier>("mid-range");
  const [pace, setPace] = useState<Pace>("relaxed");
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [interests, setInterests] = useState<Interest[]>(["nature", "food"]);
  const [touched, setTouched] = useState(false);
  const result = estimate(tier, adults, children);
  const t = TIERS[tier];

  // Each change is remembered, so the planner opens with the same options after sign-up.
  const remember = (next: { tier?: Tier; pace?: Pace; adults?: number; children?: number; interests?: Interest[] }) => {
    const a = next.adults ?? adults, c = next.children ?? children;
    savePreferences({ budget: next.tier ?? tier, pace: next.pace ?? pace, adults: a, children: c,
      rooms: Math.max(1, Math.ceil(a / 2)), interests: next.interests ?? interests });
    setTouched(true);
  };
  const toggle = (value: Interest) => {
    const next = interests.includes(value) ? interests.filter((i) => i !== value) : [...interests, value];
    setInterests(next); remember({ interests: next });
  };
  const highlights = INTERESTS.filter((i) => interests.includes(i.value)).map((i) => i.highlight);

  return <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
    <div>
      <h2 id="personal-heading" className="max-w-[14ch] text-[clamp(2.5rem,5vw,4.5rem)] leading-[0.98] font-medium tracking-[-0.035em]">Plans around how you travel</h2>
      <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-white/75">Set your budget, pace and what you love once. Every plan is built around them, from where you sleep to how full each day gets.</p>

      <div className="mt-10 space-y-7">
        <fieldset>
          <legend className="text-sm text-white/60">Budget</legend>
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Budget">
            {(Object.keys(TIERS) as Tier[]).map((value) => (
              <button key={value} type="button" role="radio" aria-checked={tier === value} onClick={() => { setTier(value); remember({ tier: value }); }}
                className={`${CHIP} ${tier === value ? "bg-white text-ink" : "text-white/85 ring-1 ring-white/25 hover:ring-white/60"}`}>{TIERS[value].label}</button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm text-white/60">Pace</legend>
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Pace">
            {(Object.keys(PACES) as Pace[]).map((value) => (
              <button key={value} type="button" role="radio" aria-checked={pace === value} onClick={() => { setPace(value); remember({ pace: value }); }}
                className={`${CHIP} ${pace === value ? "bg-white text-ink" : "text-white/85 ring-1 ring-white/25 hover:ring-white/60"}`}>{PACES[value].label}</button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm text-white/60">You love</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {INTERESTS.map(({ value, label }) => {
              const on = interests.includes(value);
              return <button key={value} type="button" aria-pressed={on} onClick={() => toggle(value)}
                className={`${CHIP} inline-flex items-center gap-1.5 ${on ? "bg-sage text-ink" : "text-white/85 ring-1 ring-white/25 hover:ring-white/60"}`}>
                {on && <Check className="size-3.5" />}{label}
              </button>;
            })}
          </div>
        </fieldset>
        <fieldset className="max-w-sm space-y-3">
          <legend className="mb-3 text-sm text-white/60">Who&apos;s coming</legend>
          <Stepper label="Adults" value={adults} min={1} max={8} onChange={(v) => { setAdults(v); remember({ adults: v }); }} />
          <Stepper label="Children" value={children} min={0} max={6} onChange={(v) => { setChildren(v); remember({ children: v }); }} />
        </fieldset>
      </div>
      <p className="mt-8 text-sm text-white/60" aria-live="polite">{touched ? "Saved. The planner opens with these options when you sign up." : "Your choices carry over to the planner when you sign up."}</p>
    </div>

    {/* The plan these choices produce */}
    <article aria-label="Example plan for these choices" className="self-start rounded-[1.5rem] bg-white p-6 text-ink shadow-[0_40px_80px_-40px_rgba(0,0,0,0.6)] sm:p-8" aria-live="polite">
      <p className="text-sm text-muted">7 days in Kerala, {adults + children} {adults + children === 1 ? "traveller" : "travellers"}, {result.rooms} {result.rooms === 1 ? "room" : "rooms"}</p>
      <p className="mt-2 text-[clamp(1.75rem,3.4vw,2.6rem)] leading-tight font-medium tracking-[-0.03em] tabular-nums">{range(result.total)}</p>
      <p className="mt-1 text-[15px] text-muted">About {range(result.perDay)} a day</p>

      <dl className="mt-7 divide-y divide-ink/10 border-y border-ink/10 text-[15px]">
        <div className="grid gap-1 py-4 sm:grid-cols-[9rem_1fr]"><dt className="text-muted">Each day</dt><dd>{PACES[pace].rhythm}</dd></div>
        <div className="grid gap-1 py-4 sm:grid-cols-[9rem_1fr]"><dt className="text-muted">Getting around</dt><dd>{t.getAround}</dd></div>
        <div className="grid gap-1 py-4 sm:grid-cols-[9rem_1fr]"><dt className="text-muted">Built around</dt>
          <dd>{highlights.length ? <ul className="space-y-1">{highlights.map((h) => <li key={h}>{h}</li>)}</ul> : "The classic route: backwaters, hills and the coast"}</dd></div>
      </dl>

      <h3 className="mt-7 text-sm text-muted">Where you&apos;d stay</h3>
      <ul className="mt-2">
        {BASES.map((base, i) => (
          <li key={base} className="flex items-baseline justify-between gap-4 border-b border-ink/10 py-3 last:border-0">
            <span className="flex items-center gap-2.5 font-medium"><span className="size-2.5 rounded-full" style={{ background: BASE_COLORS[i] }} aria-hidden />{base}</span>
            <span className="text-right text-muted">{t.stays[i]}</span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-xs text-muted">Example ranges for this sample trip. Your plan is priced for your own dates and choices.</p>
    </article>
  </div>;
}
