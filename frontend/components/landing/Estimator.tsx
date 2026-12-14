"use client";

import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";

type Tier = "budget" | "mid-range" | "luxury";
type Range = [number, number];

// An example 7-day Kerala trip (6 nights), priced the way the planner prices one: ranges, never exact quotes.
const NIGHTS = 6, DAYS = 7;
const TIERS: Record<Tier, { label: string; night: Range; perPerson: Range; transport: Range; perGroup: boolean; stays: [string, string][] }> = {
  budget: {
    label: "Budget", night: [1500, 2500], perPerson: [800, 1300], transport: [1500, 2500], perGroup: false,
    stays: [["Alappuzha", "Canal-side homestay"], ["Munnar", "Guesthouse near the town"], ["Varkala", "Guesthouse a short walk from the cliff"]],
  },
  "mid-range": {
    label: "Mid-range", night: [4500, 7000], perPerson: [1200, 2000], transport: [16000, 22000], perGroup: true,
    stays: [["Alappuzha", "Lake resort with a pool"], ["Munnar", "Hotel facing the tea estates"], ["Varkala", "Boutique stay on the cliff"]],
  },
  luxury: {
    label: "Luxury", night: [14000, 25000], perPerson: [3500, 6000], transport: [22000, 30000], perGroup: true,
    stays: [["Alappuzha", "Private villa on Vembanad Lake"], ["Munnar", "Plantation bungalow"], ["Varkala", "Clifftop spa resort"]],
  },
};

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const round = (value: number) => Math.round(value / 1000) * 1000;

export function estimate(tier: Tier, adults: number, children: number) {
  const t = TIERS[tier];
  const rooms = Math.max(1, Math.ceil(adults / 2));
  const people = adults + children * 0.5; // children eat and pay less
  const total = [0, 1].map((i) => t.night[i] * NIGHTS * rooms + t.perPerson[i] * DAYS * people
    + t.transport[i] * (t.perGroup ? 1 : adults + children)) as Range;
  return { rooms, night: t.night, total: total.map(round) as Range, perDay: total.map((v) => round(v / DAYS)) as Range };
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const id = useId();
  return <div className="flex items-center justify-between gap-4 py-3">
    <span id={id} className="text-[15px] text-ink">{label}</span>
    <div className="flex items-center gap-3" role="group" aria-labelledby={id}>
      <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}
        className="grid size-9 place-items-center rounded-full border border-ink/20 text-ink transition hover:border-ink/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/25 disabled:opacity-30"><Minus className="size-4" /></button>
      <output className="w-5 text-center text-lg font-semibold tabular-nums" aria-live="polite">{value}</output>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}
        className="grid size-9 place-items-center rounded-full border border-ink/20 text-ink transition hover:border-ink/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/25 disabled:opacity-30"><Plus className="size-4" /></button>
    </div>
  </div>;
}

export function Estimator() {
  const [tier, setTier] = useState<Tier>("mid-range");
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const result = estimate(tier, adults, children);
  const t = TIERS[tier];

  return <div className="grid overflow-hidden rounded-[28px] bg-white shadow-[0_40px_100px_-50px_rgba(11,43,48,0.45)] ring-1 ring-ink/8 lg:grid-cols-[22rem_1fr]">
    <fieldset className="border-b border-ink/10 p-6 sm:p-8 lg:border-r lg:border-b-0">
      <legend className="sr-only">Trip options</legend>
      <p className="text-sm font-medium text-ink/60">Budget</p>
      <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-mist p-1" role="radiogroup" aria-label="Budget">
        {(Object.keys(TIERS) as Tier[]).map((value) => (
          <button key={value} type="button" role="radio" aria-checked={tier === value} onClick={() => setTier(value)}
            className={`rounded-xl px-2 py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/25 ${tier === value ? "bg-white text-ink shadow-sm" : "text-ink/55 hover:text-ink"}`}>
            {TIERS[value].label}
          </button>
        ))}
      </div>
      <div className="mt-6 divide-y divide-ink/10 border-y border-ink/10">
        <Stepper label="Adults" value={adults} min={1} max={8} onChange={setAdults} />
        <Stepper label="Children" value={children} min={0} max={6} onChange={setChildren} />
      </div>
      <p className="mt-4 text-sm text-ink/60">{result.rooms} {result.rooms === 1 ? "room" : "rooms"}, {NIGHTS} nights</p>
    </fieldset>

    <div className="p-6 sm:p-8" aria-live="polite">
      <p className="text-sm font-medium text-ink/60">Estimated total for 7 days in Kerala</p>
      <p className="mt-2 font-brand text-[clamp(2rem,5vw,3.25rem)] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
        {inr.format(result.total[0])} to {inr.format(result.total[1])}
      </p>
      <p className="mt-3 text-[15px] text-ink/70">About {inr.format(result.perDay[0])} to {inr.format(result.perDay[1])} a day, with stays at {inr.format(t.night[0])} to {inr.format(t.night[1])} a night.</p>
      <h3 className="mt-8 text-sm font-medium text-ink/60">Where you&apos;d stay</h3>
      <ul className="mt-3 divide-y divide-ink/10">
        {t.stays.map(([base, stay], i) => (
          <li key={base} className="flex items-baseline justify-between gap-4 py-3">
            <span className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
              <span className="size-2.5 rounded-full" style={{ background: ["#3b82f6", "#22c55e", "#06b6d4"][i] }} />{base}
            </span>
            <span className="text-right text-[15px] text-ink/70">{stay}</span>
          </li>
        ))}
      </ul>
    </div>
  </div>;
}
