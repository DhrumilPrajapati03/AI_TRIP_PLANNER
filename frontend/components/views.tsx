"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Bot, Compass, Heart, MessageSquare, Plus, Search, Trash2, UserRound, X } from "lucide-react";
import type { Conversation } from "@/lib/api";
import { AGENTS, type Agent } from "@/lib/agents";
import { DESTINATIONS, MOODS, destinationPrompt, type Destination, type Mood } from "@/lib/destinations";
import type { OwnAgent, SavedPlace } from "@/lib/library";
import { usePlaceDetails } from "@/lib/places";
import { shortName, tripFacts, tripTitle, type TripMap } from "@/lib/tripMap";
import { PlaceCard } from "./PlaceCard";
import { FIELD, PageTitle, Pill, PRIMARY, QUIET, RouteSketch, Tabs } from "./ui";

export type Trip = { conversation: Conversation; map: TripMap | null };
const PAGE = "mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 sm:py-10";

/* Home */

export function HomeView({ name, trips, profileDone, onProfile, onOpen, onIdea, onView, composer }: {
  name: string; trips: Trip[]; profileDone: boolean; onProfile: () => void; onOpen: (id: string) => void;
  onIdea: (prompt: string) => void; onView: (view: "trips" | "explore" | "agents") => void; composer: ReactNode;
}) {
  const hour = new Date().getHours();
  const greeting = `Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}${name ? `, ${name}` : ""}`;
  return <div className="mx-auto w-full max-w-6xl px-3 py-3 sm:px-6 sm:py-6">
    <section className="relative isolate z-10 flex min-h-[30rem] flex-col justify-end rounded-[2rem] p-3 sm:p-8">
      <div className="absolute inset-0 -z-10 overflow-hidden rounded-[2rem] bg-navy" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain still, already sized */}
        <img src="/hero/kerala.jpg" alt="" fetchPriority="high" className="size-full object-cover" />
        <div className="absolute inset-0 bg-linear-to-t from-navy/85 via-navy/35 to-navy/10" />
      </div>
      <div className="mb-6 px-2 text-white sm:px-0">
        <p className="text-base font-medium">{greeting}</p>
        <h1 className="font-brand mt-1 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Where to next?</h1>
      </div>
      {composer}
    </section>

    <div className="px-2 sm:px-0">
      {!profileDone && <button type="button" onClick={onProfile} className="mt-6 flex w-full items-center gap-4 rounded-3xl bg-tint p-5 text-left text-on-tint">
        <UserRound className="size-6 shrink-0" />
        <span><b className="block">Tell us how you travel</b><span className="text-sm">Six short steps. Every plan then fits your budget, food and pace.</span></span>
      </button>}

      {trips.length > 0 && <section className="mt-10" aria-labelledby="home-trips">
        <Row id="home-trips" title="Pick up where you left off" action="All trips" onAction={() => onView("trips")} />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{trips.slice(0, 3).map((t) => <TripCard key={t.conversation.id} trip={t} onOpen={onOpen} />)}</div>
      </section>}

      <section className="mt-10" aria-labelledby="home-ideas">
        <Row id="home-ideas" title="Routes to start from" action="Explore all" onAction={() => onView("explore")} />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{DESTINATIONS.slice(1, 5).map((d) => <DestinationCard key={d.key} destination={d} onIdea={onIdea} />)}</div>
      </section>

      <section className="mt-10 mb-4" aria-labelledby="home-agents">
        <Row id="home-agents" title="Hand off one job" action="All agents" onAction={() => onView("agents")} />
        <ul className="flex flex-wrap gap-2.5">{AGENTS.map(({ id, name: title, icon: Icon }) => <li key={id}>
          <button type="button" onClick={() => onView("agents")} className={QUIET}><Icon className="size-4" />{title}</button>
        </li>)}</ul>
      </section>
    </div>
  </div>;
}

function Row({ id, title, action, onAction }: { id: string; title: string; action: string; onAction: () => void }) {
  return <div className="mb-4 flex items-baseline justify-between gap-4">
    <h2 id={id} className="font-brand text-2xl font-semibold tracking-tight">{title}</h2>
    <button type="button" onClick={onAction} className="text-sm font-semibold whitespace-nowrap underline underline-offset-4">{action}</button>
  </div>;
}

/* Trips */

function TripCard({ trip: { conversation, map }, onOpen }: { trip: Trip; onOpen: (id: string) => void }) {
  const stops = map?.stops.map((s) => shortName(s.name)) ?? [];
  const facts = map ? tripFacts(map) : [];
  return <button type="button" onClick={() => onOpen(conversation.id)} aria-label={`Open ${conversation.title}`}
    className="flex flex-col overflow-hidden rounded-3xl bg-panel text-left ring-1 ring-line transition hover:ring-soft">
    <RouteSketch map={map} className="aspect-[16/9] w-full" />
    <span className="block w-full p-5">
      <span className="font-brand block truncate text-xl font-semibold tracking-tight">{(map && tripTitle(map)) ?? conversation.title}</span>
      <span className="mt-1 line-clamp-2 text-sm text-soft">{stops.length > 1 ? stops.join(", ") : conversation.title}</span>
      {facts.length > 0 && <span className="mt-3 flex flex-wrap gap-1.5">{facts.map((f) => <span key={f} className="rounded-full bg-tint px-2.5 py-1 text-xs font-medium text-on-tint">{f}</span>)}</span>}
    </span>
  </button>;
}

export function TripsView({ trips, onOpen, onNew }: { trips: Trip[]; onOpen: (id: string) => void; onNew: () => void }) {
  const [tab, setTab] = useState<"planned" | "all">("planned");
  const [query, setQuery] = useState("");
  const planned = trips.filter((t) => t.map?.stops.length);
  const match = (t: Trip) => `${t.conversation.title} ${t.map?.stops.map((s) => s.name).join(" ") ?? ""}`.toLowerCase().includes(query.trim().toLowerCase());
  return <div className={PAGE}>
    <div className="flex flex-wrap items-start justify-between gap-x-4">
      <PageTitle title="Your trips">Every plan you&apos;ve made, with its route. Open one to change it or ask about it.</PageTitle>
      <button type="button" onClick={onNew} className={`${PRIMARY} mb-6`}><Plus className="size-4" />Plan a trip</button>
    </div>
    {trips.length > 6 && <label className="mb-5 flex max-w-md items-center gap-3 rounded-full border border-line bg-panel px-4 py-2.5">
      <Search className="size-4 text-soft" />
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your trips" aria-label="Search your trips" className="w-full bg-transparent outline-none" />
    </label>}
    <Tabs label="Trips" value={tab} onChange={setTab} tabs={[{ value: "planned", label: "Planned routes" }, { value: "all", label: "All chats" }]}>
      {(value) => value === "planned"
        ? planned.length
          ? <div className="grid gap-5 pt-6 sm:grid-cols-2 xl:grid-cols-3">{planned.filter(match).map((t) => <TripCard key={t.conversation.id} trip={t} onOpen={onOpen} />)}</div>
          : <Empty title="No routes yet">{trips.length ? "Open a chat from “All chats” to bring its route back, or plan a new trip." : "Ask for a trip and its route will appear here."}</Empty>
        : trips.length
          ? <ul className="divide-y divide-line pt-2">{trips.filter(match).map(({ conversation: c }) => <li key={c.id}>
            <button type="button" onClick={() => onOpen(c.id)} aria-label={`Open ${c.title}`} className="flex w-full items-center gap-3 py-4 text-left hover:text-soft">
              <MessageSquare className="size-4 shrink-0 text-soft" /><span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
              <time dateTime={c.updated_at} className="text-sm whitespace-nowrap text-soft">{new Date(c.updated_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</time>
            </button></li>)}</ul>
          : <Empty title="No chats yet">Your conversations with the planner will be listed here.</Empty>}
    </Tabs>
  </div>;
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="py-16 text-center"><p className="font-brand text-2xl font-semibold">{title}</p><p className="mx-auto mt-2 max-w-sm text-soft">{children}</p></div>;
}

/* Explore */

function DestinationCard({ destination: d, onIdea }: { destination: Destination; onIdea: (prompt: string) => void }) {
  return <button type="button" onClick={() => onIdea(destinationPrompt(d))} aria-label={`Plan ${d.days} days in ${d.name}`}
    className="group relative isolate flex aspect-[4/5] w-full flex-col justify-end overflow-hidden rounded-3xl bg-navy p-2 text-left">
    {/* eslint-disable-next-line @next/next/no-img-element -- plain stills, already sized */}
    <img src={d.image} alt="" loading="lazy" className="absolute inset-0 -z-10 size-full object-cover transition duration-500 group-hover:scale-[1.03] motion-reduce:transition-none" />
    <span className="glass block w-full rounded-[1.15rem] p-3 text-fg">
      <span className="font-brand block text-lg leading-tight font-semibold">{d.name}</span>
      <span className="mt-0.5 block text-xs">{d.days} days, best {d.season}</span>
    </span>
  </button>;
}

export function ExploreView({ onIdea }: { onIdea: (prompt: string) => void }) {
  const [mood, setMood] = useState<Mood | null>(null);
  const [query, setQuery] = useState("");
  const text = query.trim();
  const shown = DESTINATIONS.filter((d) => (!mood || d.moods.includes(mood)) && `${d.name} ${d.country} ${d.stops.join(" ")}`.toLowerCase().includes(text.toLowerCase()));
  const search = (e: FormEvent) => { e.preventDefault(); if (text) onIdea(`Plan a trip to ${text}`); };
  return <div className={PAGE}>
    <PageTitle title="Explore">Twelve routes that work well as they are. Pick one, or name any place in the world.</PageTitle>
    <form onSubmit={search} className="flex max-w-xl gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-3 rounded-full border border-line bg-panel px-4"><Search className="size-4 shrink-0 text-soft" />
        <input value={query} onChange={(e) => setQuery(e.target.value.slice(0, 100))} placeholder="A city, country or region" aria-label="Search destinations" className="w-full min-w-0 bg-transparent py-3 outline-none" /></label>
      <button type="submit" disabled={!text} className={PRIMARY}>Plan it</button>
    </form>
    <div className="mt-4 mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter by mood">
      {MOODS.map((m) => <Pill key={m} on={mood === m} onClick={() => setMood(mood === m ? null : m)}>{m}</Pill>)}
    </div>
    {shown.length ? <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">{shown.map((d) => <div key={d.key}>
      <DestinationCard destination={d} onIdea={onIdea} /><p className="mt-2.5 px-1 text-sm text-soft">{d.line}</p>
    </div>)}</div> : <Empty title="Not one of our routes">{text ? `Select “Plan it” and we'll work out a route for ${text}.` : "Try another mood."}</Empty>}
    <p className="mt-10 text-xs text-soft">Photos from Pexels: {DESTINATIONS.map((d, i) => <span key={d.key}>{i > 0 && ", "}<a className="underline" href={d.source} target="_blank" rel="noreferrer">{d.name}</a></span>)}.</p>
  </div>;
}

/* Saved */

export function SavedView({ places, onRemove, onIdea, onExplore }: {
  places: SavedPlace[]; onRemove: (id: string) => void; onIdea: (prompt: string) => void; onExplore: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const details = usePlaceDetails(places);
  const areas = [...new Set(places.map((p) => p.area || "Elsewhere"))];
  const chosen = places.filter((p) => picked.has(p.id));
  const plan = () => onIdea(`Plan a trip that includes ${chosen.map((p) => p.area ? `${p.name} (${p.area})` : p.name).join(", ")}`);
  if (!places.length) return <div className={PAGE}>
    <PageTitle title="Saved">Places you want to remember.</PageTitle>
    <div className="py-14 text-center">
      <Heart className="mx-auto size-8 text-gold" /><p className="font-brand mt-4 text-2xl font-semibold">Nothing saved yet</p>
      <p className="mx-auto mt-2 max-w-sm text-soft">Select the heart on any place in a plan and it will wait for you here.</p>
      <button type="button" onClick={onExplore} className={`${PRIMARY} mt-6`}><Compass className="size-4" />Explore routes</button>
    </div>
  </div>;
  return <div className={PAGE}>
    <PageTitle title="Saved">Tick the places you want and turn them into a trip.</PageTitle>
    <div className="space-y-10">{areas.map((area) => <section key={area} aria-label={area}>
      <h2 className="font-brand mb-4 text-2xl font-semibold tracking-tight">{area}</h2>
      <ul className="grid gap-x-10 gap-y-7 lg:grid-cols-2">{places.filter((p) => (p.area || "Elsewhere") === area).map((p) => <li key={p.id} className="flex gap-3">
        <input type="checkbox" checked={picked.has(p.id)} aria-label={`Include ${p.name}`} className="mt-1.5 size-4 shrink-0 accent-accent"
          onChange={() => setPicked((old) => { const next = new Set(old); if (!next.delete(p.id)) next.add(p.id); return next; })} />
        <div className="min-w-0 flex-1"><PlaceCard place={p} details={details(p)} note={null} saved onSave={() => onRemove(p.id)} /></div>
      </li>)}</ul>
    </section>)}</div>
    {chosen.length > 0 && <div className="glass sticky bottom-24 mx-auto mt-10 flex w-fit items-center gap-4 rounded-full py-2 pr-2 pl-5 md:bottom-6">
      <span className="text-sm font-medium">{chosen.length} place{chosen.length === 1 ? "" : "s"}</span>
      <button type="button" onClick={plan} className={PRIMARY}>Plan a trip with {chosen.length === 1 ? "it" : "these"}</button>
    </div>}
  </div>;
}

/* Agents */

export function AgentsView({ trips, own, onOwn, onRun }: {
  trips: Trip[]; own: OwnAgent[]; onOwn: (change: (old: OwnAgent[]) => OwnAgent[]) => void; onRun: (prompt: string, conversationId: string | null) => void;
}) {
  const [running, setRunning] = useState<Agent | null>(null);
  const [making, setMaking] = useState(false);
  const mine: Agent[] = own.map((a) => ({ id: a.id, name: a.name, does: a.task, icon: Bot, ask: (where) => `${a.name} for ${where}: ${a.task}` }));
  const card = (agent: Agent, removable = false) => <li key={agent.id} className="flex flex-col rounded-3xl bg-panel p-5 ring-1 ring-line">
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-tint text-on-tint"><agent.icon className="size-5" /></span>
      <h3 className="font-brand min-w-0 flex-1 truncate text-lg font-semibold">{agent.name}</h3>
      {removable && <button type="button" aria-label={`Remove ${agent.name}`} onClick={() => onOwn((old) => old.filter((a) => a.id !== agent.id))} className="rounded-full p-2 text-soft hover:text-fg"><Trash2 className="size-4" /></button>}
    </div>
    <p className="mt-3 flex-1 text-[15px] text-soft">{agent.does}</p>
    <button type="button" onClick={() => setRunning(agent)} aria-label={`Use ${agent.name}`} className={`${QUIET} mt-4 self-start`}>Use</button>
  </li>;
  const make = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget), name = String(data.get("name")).trim(), task = String(data.get("task")).trim();
    if (!name || !task) return;
    onOwn((old) => [...old, { id: crypto.randomUUID(), name, task }].slice(-20));
    setMaking(false);
  };
  return <div className={PAGE}>
    <PageTitle title="Agents">Each one does a single job, for a trip you&apos;ve planned or for any place. A job uses one planner message.</PageTitle>
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{AGENTS.map((a) => card(a))}</ul>
    <div className="mt-12 mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-brand text-2xl font-semibold tracking-tight">Your own agents</h2>
      <button type="button" onClick={() => setMaking(true)} className={QUIET}><Plus className="size-4" />Make an agent</button>
    </div>
    {mine.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{mine.map((a) => card(a, true))}</ul>
      : <p className="max-w-xl text-soft">Write down a job you keep asking for, such as “find playgrounds and early dinners near our hotel”, and run it on any trip.</p>}

    {running && <Dialog title={running.name} onClose={() => setRunning(null)}><RunAgent agent={running} trips={trips} onRun={(prompt, id) => { setRunning(null); onRun(prompt, id); }} /></Dialog>}
    {making && <Dialog title="Make an agent" onClose={() => setMaking(false)}>
      <form onSubmit={make} className="space-y-4">
        <label className="block text-sm font-medium">Name<input name="name" required maxLength={40} placeholder="Kid-friendly finder" className={`${FIELD} mt-1.5`} /></label>
        <label className="block text-sm font-medium">What should it do?<textarea name="task" required maxLength={600} rows={4} placeholder="Find playgrounds, short walks and places that serve dinner before 7 pm." className={`${FIELD} mt-1.5 resize-none`} /></label>
        <button type="submit" className={PRIMARY}>Save agent</button>
      </form>
    </Dialog>}
  </div>;
}

function RunAgent({ agent, trips, onRun }: { agent: Agent; trips: Trip[]; onRun: (prompt: string, conversationId: string | null) => void }) {
  const [target, setTarget] = useState(trips[0]?.conversation.id ?? "");
  const [place, setPlace] = useState("");
  const run = (e: FormEvent) => {
    e.preventDefault();
    const trip = trips.find((t) => t.conversation.id === target);
    if (!trip) { if (place.trim()) onRun(agent.ask(place.trim()), null); return; }
    const stops = trip.map?.stops.map((s) => shortName(s.name)).join(", ");
    onRun(agent.ask(stops ? `my trip (${stops})` : "my trip"), trip.conversation.id);
  };
  return <form onSubmit={run} className="space-y-4">
    <p className="text-soft">{agent.does}</p>
    {trips.length > 0 && <label className="block text-sm font-medium">For
      <select value={target} onChange={(e) => setTarget(e.target.value)} className={`${FIELD} mt-1.5`}>
        {trips.map(({ conversation: c }) => <option key={c.id} value={c.id}>{c.title}</option>)}<option value="">Another place</option>
      </select></label>}
    {!target && <label className="block text-sm font-medium">Place<input value={place} onChange={(e) => setPlace(e.target.value)} required maxLength={100} placeholder="Jaipur" className={`${FIELD} mt-1.5`} /></label>}
    <button type="submit" disabled={!target && !place.trim()} className={PRIMARY}>Start {agent.name}</button>
  </form>;
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current; el?.showModal(); return () => el?.close(); }, []);
  return <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}
    className="app-dialog m-auto w-[min(28rem,calc(100vw-2rem))] rounded-[2rem] bg-panel p-0 text-fg shadow-2xl">
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-brand text-2xl font-semibold">{title}</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-2 hover:bg-tint"><X className="size-5" /></button></div>
      {children}
    </div>
  </dialog>;
}
