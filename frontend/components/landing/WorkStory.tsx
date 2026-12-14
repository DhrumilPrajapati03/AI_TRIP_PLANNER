"use client";

import { useRef, useState } from "react";
import { BedDouble, CalendarDays, Car, Route, Wallet } from "lucide-react";
import { BASES, BASE_COLORS, DAY_THREE, LEGS, ROUTE, TIERS, estimate, range } from "./sample";

const mid = estimate("mid-range", 2, 0);

const TABS = [
  {
    id: "route", label: "Route", Icon: Route,
    title: "The order that wastes the least time",
    text: "It picks where to base yourself, for how many days, and measures the real roads between each stop.",
    panel: <div>
      <ol className="space-y-3">{ROUTE.map((stop, i) => (
        <li key={stop.base} className="grid grid-cols-[auto_1fr] items-start gap-3">
          <span className="mt-0.5 grid size-7 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: [...BASE_COLORS, "#ec4899"][i] }}>{i + 1}</span>
          <span><span className="font-medium">{stop.base}</span> <span className="text-muted">{stop.days}</span><br /><span className="text-[15px] text-muted">{stop.focus}</span></span>
        </li>
      ))}</ol>
      <ul className="mt-6 flex flex-wrap gap-2">{LEGS.map((leg) => (
        <li key={leg.to} className="inline-flex items-center gap-1.5 rounded-full bg-sand px-3 py-1.5 text-sm"><Car className="size-3.5" />{leg.from} to {leg.to}: {leg.time}, {leg.km} km</li>
      ))}</ul>
    </div>,
  },
  {
    id: "stays", label: "Stays", Icon: BedDouble,
    title: "Places to stay at your price",
    text: "Two options at each stop at the budget you set, with a nightly range so you know what to expect.",
    panel: <ul className="divide-y divide-ink/10">{BASES.map((base, i) => (
      <li key={base} className="py-4 first:pt-0 last:pb-0">
        <p className="flex items-center gap-2 font-medium"><span className="size-2.5 rounded-full" style={{ background: BASE_COLORS[i] }} aria-hidden />{base}</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(["mid-range", "budget"] as const).map((tier) => (
            <div key={tier} className="rounded-2xl bg-sand p-3.5">
              <p className="text-[15px] font-medium">{TIERS[tier].stays[i]}</p>
              <p className="mt-0.5 text-sm text-muted">{TIERS[tier].label}, {range(TIERS[tier].night)} a night</p>
            </div>
          ))}
        </div>
      </li>
    ))}</ul>,
  },
  {
    id: "days", label: "Day by day", Icon: CalendarDays,
    title: "Every day planned to the hour",
    text: "A schedule for each day with travel times, meals and entry fees, paced the way you like to travel.",
    panel: <div>
      <p className="font-medium">Day 3: into the hills</p>
      <ol className="mt-4 space-y-4">{DAY_THREE.map((item) => (
        <li key={item.time} className="grid grid-cols-[3.5rem_1fr] gap-3 text-[15px]">
          <time className="font-medium tabular-nums">{item.time}</time>
          <span><span className="font-medium">{item.what}.</span> <span className="text-muted">{item.detail}</span></span>
        </li>
      ))}</ol>
    </div>,
  },
  {
    id: "costs", label: "Costs", Icon: Wallet,
    title: "A total before you book anything",
    text: "Stays, food, transport and fees add up to a trip total and a daily spend, shown as honest ranges.",
    panel: <div>
      <dl className="divide-y divide-ink/10">
        {([["Stays, 6 nights", mid.parts.stays], ["Food and entry fees", mid.parts.food], ["Car with a driver", mid.parts.transport]] as const).map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-3 first:pt-0"><dt className="text-muted">{label}</dt><dd className="tabular-nums">{range(value)}</dd></div>
        ))}
      </dl>
      <p className="mt-4 flex items-baseline justify-between gap-4 border-t-2 border-ink pt-4 font-medium"><span>Trip total for two</span><span className="text-xl tabular-nums">{range(mid.total)}</span></p>
      <p className="mt-2 text-sm text-muted">Mid-range, about {range(mid.perDay)} a day.</p>
    </div>,
  },
];

export function WorkStory() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const tab = TABS[active];

  const onKey = (event: React.KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const jump = event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : null;
    if (!step && jump === null) return;
    event.preventDefault();
    const next = jump ?? (active + step + TABS.length) % TABS.length;
    setActive(next);
    tabs.current[next]?.focus();
  };

  return <div>
    <div role="tablist" aria-label="What the planner does" onKeyDown={onKey}
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {TABS.map(({ id, label, Icon }, i) => (
        <button key={id} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`tab-${id}`} aria-controls={`panel-${id}`}
          aria-selected={active === i} tabIndex={active === i ? 0 : -1} onClick={() => setActive(i)}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-medium transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink/20 ${active === i ? "bg-ink text-white" : "bg-sand text-ink hover:bg-[#e4e1d7]"}`}>
          <Icon className="size-4" />{label}
        </button>
      ))}
    </div>
    <div role="tabpanel" id={`panel-${tab.id}`} aria-labelledby={`tab-${tab.id}`} tabIndex={0}
      className="mt-8 grid gap-8 rounded-[1.5rem] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink/15 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:items-start lg:gap-14">
      <div key={`copy-${tab.id}`} className="rise-in lg:pt-4">
        <h3 className="text-[clamp(1.6rem,2.6vw,2.25rem)] leading-tight font-medium tracking-[-0.025em]">{tab.title}</h3>
        <p className="mt-3 max-w-[40ch] text-lg leading-relaxed text-muted">{tab.text}</p>
      </div>
      <div key={`ui-${tab.id}`} className="rise-in rounded-[1.5rem] bg-white p-6 shadow-[0_30px_70px_-45px_rgba(20,20,20,0.45)] ring-1 ring-ink/8 sm:p-8">
        {tab.panel}
      </div>
    </div>
  </div>;
}
