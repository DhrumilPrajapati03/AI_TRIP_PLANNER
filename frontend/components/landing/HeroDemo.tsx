"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { CATEGORIES, formatDuration, formatMoney, parseTripMap, stopColor, shortName, type Category, type TripMap as TripMapData } from "@/lib/tripMap";

const TripMap = dynamic(() => import("@/components/map/TripMap"), { ssr: false });

const PROMPT = "7 days in Kerala for two. Backwaters, tea hills and a beach. Mid-range, slow mornings.";
const CHIPS = ["Dec 20 to 26", "2 adults, 1 room", "Mid-range", "Relaxed pace"];
const ALL: Set<Category> = new Set(CATEGORIES);

type Phase = "idle" | "typing" | "planning" | "done";

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The real product on the page: a prompt types itself, then the planned route lands on the globe. */
export function HeroDemo() {
  const [trip, setTrip] = useState<TripMapData | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [typed, setTyped] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const timers = useRef<number[]>([]);
  const demo = useRef<TripMapData | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const play = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setTrip(null); setSelected(null);
    const plan = demo.current;
    if (!plan) return;
    if (reducedMotion()) { setTyped(PROMPT.length); setPhase("done"); setTrip(plan); return; }
    setTyped(0); setPhase("typing");
    const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
    const start = 1400; // let the globe arrive first
    for (let i = 1; i <= PROMPT.length; i++) later(() => setTyped(i), start + i * 32);
    const typedAt = start + PROMPT.length * 32;
    later(() => setPhase("planning"), typedAt + 350);
    later(() => { setPhase("done"); setTrip(plan); }, typedAt + 1900);
  }, []);

  // The demo sits below the video hero: start it when it comes into view, so the typing is seen.
  useEffect(() => {
    let cancelled = false;
    const load = fetch("/demo/kerala-trip.json").then((r) => r.json()).then((raw) => { demo.current = parseTripMap(raw); });
    load.catch(() => {}); // a failed fetch just leaves the empty globe
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watcher.disconnect();
      load.then(() => { if (!cancelled) play(); }).catch(() => {});
    }, { threshold: 0.35 });
    if (root.current) watcher.observe(root.current);
    const pending = timers.current;
    return () => { cancelled = true; watcher.disconnect(); pending.forEach(clearTimeout); };
  }, [play]);

  const km = trip?.legs.reduce((sum, leg) => sum + (leg.km ?? 0), 0) ?? 0;
  const minutes = trip?.legs.reduce((sum, leg) => sum + (leg.minutes ?? 0), 0) ?? 0;
  const days = trip?.stops.reduce((sum, stop) => sum + (stop.days ?? 0), 0) ?? 0;

  return (
    <div ref={root} className="relative h-full overflow-hidden bg-[#dbe7ff]">
      <TripMap data={trip} theme="light" visible={ALL} selected={selected} onSelect={setSelected} focusStop={null} drawerOpen={false} showcase />

      {/* The question, as it appears in the chat */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-end gap-2 sm:inset-x-5 sm:top-5">
        {typed > 0 && <p className="rise-in max-w-[min(100%,26rem)] rounded-2xl rounded-br-md bg-white px-4 py-3 text-[15px] leading-snug text-slate-900 shadow-2xl">
          <span className="sr-only">{PROMPT}</span>
          <span aria-hidden>{PROMPT.slice(0, typed)}{phase === "typing" && <span className="caret ml-px inline-block h-[1.05em] w-[2px] translate-y-[3px] bg-teal-700" />}</span>
        </p>}
        {(phase === "planning" || phase === "done") && <ul className="rise-in hidden flex-wrap justify-end gap-1.5 sm:flex" aria-label="Trip options">
          {CHIPS.map((chip) => <li key={chip} className="rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-800 shadow-sm ring-1 ring-slate-900/10 backdrop-blur">{chip}</li>)}
        </ul>}
      </div>

      {phase === "planning" && <p role="status" className="rise-in absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-sm font-medium text-slate-900 shadow-2xl">
        <Loader2 className="size-4 animate-spin text-teal-700" /> Planning the route, stays and costs
      </p>}

      {/* What came back */}
      {phase === "done" && trip && <div className="rise-in pointer-events-none absolute bottom-3 left-3 w-[min(19rem,calc(100%-1.5rem))] rounded-2xl bg-white/95 p-4 text-slate-900 shadow-2xl backdrop-blur sm:bottom-5 sm:left-5" style={{ animationDelay: "1.6s" }}>
        <p className="text-[15px] font-semibold tracking-tight">{days} days in Kerala</p>
        <ol className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-slate-600">
          {trip.stops.map((stop, i) => <li key={stop.name} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: stopColor(i) }} />{shortName(stop.name)}
          </li>)}
        </ol>
        <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-[13px]">
          <div><dt className="text-slate-500">On the road</dt><dd className="font-semibold tabular-nums">{Math.round(km)} km, {formatDuration(minutes)}</dd></div>
          {trip.costs?.total ? <div><dt className="text-slate-500">Estimated total</dt><dd className="font-semibold tabular-nums">{formatMoney(trip.costs.total, trip.costs.currency)}</dd></div> : null}
        </dl>
      </div>}

      {phase === "done" && <button type="button" onClick={play}
        className="absolute right-3 bottom-10 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-md ring-1 ring-slate-900/10 backdrop-blur transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 sm:right-5 sm:bottom-11">
        <RotateCcw className="size-3.5" /> Replay
      </button>}
    </div>
  );
}
