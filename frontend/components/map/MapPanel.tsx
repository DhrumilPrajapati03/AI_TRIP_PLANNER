"use client";

import dynamic from "next/dynamic";
import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, CloudSun, Search, Sparkles, X } from "lucide-react";
import {
  CATEGORIES, CATEGORY_META, dayLabels, formatDuration, formatMoney, shortName, stopColor, tripDays, type Category, type TripMap,
} from "@/lib/tripMap";
import type { Theme } from "@/lib/theme";

// MapLibre needs the browser (WebGL, window), so it is never rendered on the server.
const TripMapCanvas = dynamic(() => import("./TripMap"), { ssr: false });

type Props = { data: TripMap | null; title: string | null; theme: Theme; pending: boolean; onClose: () => void };

// Overlays sit on top of any map style, so they carry their own readable surface.
const CARD = "bg-white/80 shadow-lg ring-1 ring-slate-900/5 backdrop-blur-md dark:bg-slate-950/75 dark:ring-white/10";

export function MapPanel({ data, title, theme, pending, onClose }: Props) {
  const [visible, setVisible] = useState<Set<Category>>(() => new Set(CATEGORIES));
  const [selected, setSelected] = useState<number | null>(null);
  const [focusStop, setFocusStop] = useState<{ index: number; key: number } | null>(null);
  const [drawer, setDrawer] = useState(false);
  // A new plan resets selection, filters and the drawer, without remounting the map itself.
  const [shown, setShown] = useState(data);
  if (shown !== data) {
    setShown(data); setSelected(null); setFocusStop(null); setVisible(new Set(CATEGORIES)); setDrawer(false);
  }
  const counts = useMemo(() => {
    const result = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
    data?.places.forEach((p) => { result[p.category] += 1; });
    return result;
  }, [data]);
  const labels = useMemo(() => dayLabels(data?.stops ?? []), [data]);
  const stops = data?.stops ?? [];
  const first = stops[0]?.name ?? data?.weather?.city ?? null;
  // "Kerala" for a Kochi → Munnar → Varkala trip; the city itself for a single stop.
  const regions = stops.map((s) => s.name.split(",")[1]?.trim()).filter(Boolean);
  const heading = stops.length > 1 && regions.length === stops.length && regions.every((r) => r === regions[0]) ? regions[0] : first ? shortName(first) : null;
  const subtitle = stops.length > 1 ? stops.map((s) => shortName(s.name)).join(" → ") : first?.split(",").slice(1).join(",").trim();

  const toggle = (category: Category) => {
    if (visible.has(category) && selected !== null && data?.places[selected]?.category === category) setSelected(null);
    setVisible((old) => {
      const next = new Set(old);
      if (next.has(category)) next.delete(category); else next.add(category);
      return next;
    });
  };

  return (
    <div className="relative h-full overflow-hidden bg-[radial-gradient(ellipse_at_center,#e8eefc_0%,#f4f7fd_55%,#eef2fa_100%)] dark:bg-[radial-gradient(ellipse_at_center,#13245e_0%,#0a1440_45%,#050a24_100%)]">
      <TripMapCanvas data={data} theme={theme} visible={visible} selected={selected} onSelect={setSelected} focusStop={focusStop} drawerOpen={drawer} />

      {/* Heading and category filters, top left */}
      <div className="pointer-events-none absolute top-4 left-4 flex max-w-[calc(100%-6rem)] flex-col items-start gap-2 sm:max-w-[19rem]">
        <div className={`rounded-2xl p-3 ${data ? CARD : "dark:bg-slate-950/60 dark:backdrop-blur-md"}`}>
          <p className="text-[11px] font-medium tracking-wide text-slate-500 dark:text-slate-400">AI trip plan</p>
          {heading ? <>
            <h2 className="mt-1 text-2xl leading-tight font-light text-slate-900 capitalize dark:text-white">{heading}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{subtitle}</p>}
            {title && <p className="mt-1.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{title}</p>}
          </> : <h2 className="mt-1 text-2xl leading-tight font-light text-slate-900 dark:text-white">
            {pending ? <>Mapping your<br />trip…</> : <>Plan your trip<br />with AI now</>} <Sparkles className="inline size-5 text-amber-400" />
          </h2>}
        </div>
        {data && data.places.length > 0 && (
          <div className="pointer-events-auto flex flex-wrap gap-1 rounded-2xl bg-white/80 p-1 shadow-lg backdrop-blur dark:bg-slate-900/80" role="group" aria-label="Show on map">
            {CATEGORIES.filter((c) => counts[c] > 0).map((c) => (
              <button key={c} type="button" aria-pressed={visible.has(c)} onClick={() => toggle(c)}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${visible.has(c) ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"}`}>
                <span className={`size-2 rounded-full ${CATEGORY_META[c].color}`} />{CATEGORY_META[c].plural}<span className="opacity-60">{counts[c]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <button type="button" onClick={onClose} aria-label="Close map" title="Close map"
        className="absolute top-4 right-4 flex size-9 items-center justify-center rounded-full bg-white/85 text-slate-700 shadow-lg backdrop-blur transition hover:bg-white dark:bg-slate-900/85 dark:text-slate-200 dark:hover:bg-slate-800">
        <X className="size-4" />
      </button>

      {/* Trip statistics, right */}
      {data && !drawer && <TripStats data={data} />}

      {/* Planner progress */}
      {pending && (
        <div className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3 rounded-full bg-white/90 px-5 py-2.5 text-sm text-slate-700 shadow-xl backdrop-blur dark:bg-slate-900/90 dark:text-slate-200" role="status">
          <span className="relative flex size-3"><span className="absolute inset-0 animate-ping rounded-full bg-teal-400" /><span className="relative size-3 rounded-full bg-teal-500" /></span>
          Planning the route, stays and costs…
        </div>
      )}

      {/* Day legend, like a route summary under a map */}
      {stops.length > 0 && !drawer && (
        <div className={`absolute bottom-16 left-1/2 flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap justify-center gap-x-3 gap-y-1 rounded-2xl px-3 py-2 lg:max-w-[70%] ${CARD}`} role="list" aria-label="Route by day">
          {stops.map((stop, i) => (
            <button key={i} type="button" role="listitem" onClick={() => setFocusStop({ index: i, key: Date.now() })} title={`Show ${shortName(stop.name)}`}
              className="flex items-center gap-1.5 rounded-full px-1 text-xs text-slate-700 transition hover:text-slate-950 dark:text-slate-300 dark:hover:text-white">
              <span className="size-2.5 rounded-full" style={{ background: stopColor(i) }} />
              <span><b className="font-semibold">{labels[i]}:</b> {shortName(stop.name)}</span>
            </button>
          ))}
        </div>
      )}

      {/* Drawer toggle, bottom centre */}
      {data && (
        <button type="button" onClick={() => setDrawer(true)} aria-expanded={drawer} aria-controls="trip-drawer"
          className={`absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-900/85 px-4 py-2 text-xs font-medium text-white shadow-xl backdrop-blur transition hover:bg-slate-900 dark:bg-white/90 dark:text-slate-900 ${drawer ? "pointer-events-none opacity-0" : ""}`}>
          <ChevronUp className="size-3.5" />{data.places.length ? "Places" : "Details"}{data.weather ? " & weather" : ""}
        </button>
      )}

      {data && <TripDrawer data={data} labels={labels} open={drawer} onClose={() => setDrawer(false)} visible={visible} selected={selected}
        onSelect={(i) => { setSelected(i); if (!visible.has(data.places[i].category)) toggle(data.places[i].category); }} />}
    </div>
  );
}

function TripStats({ data }: { data: TripMap }) {
  const currency = data.costs?.currency;
  const temps = data.weather?.days ?? [];
  const roads = data.legs.filter((l) => l.mode === "drive");
  const km = roads.reduce((sum, l) => sum + (l.km ?? 0), 0);
  const minutes = roads.reduce((sum, l) => sum + (l.minutes ?? 0), 0);
  const days = tripDays(data.stops);
  const stats = [
    { label: "Trip", value: days ? `${days} days` : null, note: data.stops.length > 1 ? `${data.stops.length} stops` : null },
    { label: "On the road", value: km ? `${Math.round(km)} km` : null, note: minutes ? `≈ ${formatDuration(minutes)} driving` : null },
    { label: "Estimated total", value: formatMoney(data.costs?.total, currency), note: null },
    { label: "Per day", value: formatMoney(data.costs?.daily, currency), note: null },
    { label: "Weather", value: temps.length ? `${Math.round(Math.min(...temps.map((d) => d.min)))}–${Math.round(Math.max(...temps.map((d) => d.max)))}°C` : null, note: temps[0]?.summary ?? null },
  ].filter((s) => s.value);
  if (!stats.length) return null;
  return (
    <dl className={`pointer-events-none absolute top-16 right-4 hidden w-48 space-y-3 rounded-2xl p-4 lg:block ${CARD}`}>
      <p className="text-lg leading-tight font-light text-slate-900 dark:text-white">Trip<br />overview</p>
      {stats.map((s) => (
        <div key={s.label}>
          <dt className="text-[11px] text-slate-500 dark:text-slate-400">{s.label}</dt>
          <dd className="text-2xl font-light text-slate-900 tabular-nums dark:text-white">{s.value}</dd>
          {s.note && <dd className="text-[11px] text-emerald-600 capitalize dark:text-emerald-400">{s.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

function TripDrawer({ data, labels, open, onClose, visible, selected, onSelect }: {
  data: TripMap; labels: string[]; open: boolean; onClose: () => void; visible: Set<Category>; selected: number | null; onSelect: (i: number) => void;
}) {
  const [query, setQuery] = useState("");
  const rows = data.places.map((place, index) => ({ place, index }))
    .filter(({ place }) => `${place.name} ${CATEGORY_META[place.category].label} ${place.area}`.toLowerCase().includes(query.trim().toLowerCase()));
  // Grouped by stop in travel order, like the day-by-day plan.
  const groups = [...data.stops.map((stop, i) => ({ key: i, title: `${labels[i]} · ${shortName(stop.name)}`, color: stopColor(i) })),
    { key: -1, title: "Other", color: "#94a3b8" }]
    .map((g) => ({ ...g, rows: rows.filter(({ place }) => (place.stop ?? -1) === g.key) }))
    .filter((g) => g.rows.length);

  return (
    <section id="trip-drawer" aria-label="Places and weather" inert={!open}
      className={`trip-drawer absolute inset-x-3 bottom-3 flex max-h-[55%] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl transition-transform duration-500 ease-out md:flex-row dark:bg-slate-900 ${open ? "translate-y-0" : "translate-y-[110%]"}`}>
      <button type="button" onClick={onClose} aria-label="Close places and weather"
        className="absolute -top-0 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-b-lg bg-slate-100 px-3 py-0.5 text-[11px] text-slate-500 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-white">
        <ChevronDown className="size-3.5" />Hide
      </button>
      <div className="flex min-h-0 flex-1 flex-col p-4 pt-6">
        <div className="flex items-center gap-3">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Places in this plan</h3>
          {data.places.length > 6 && <label className="flex flex-1 items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-sm dark:bg-slate-800">
            <Search className="size-3.5 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search places" aria-label="Search places"
              className="w-full bg-transparent text-slate-900 outline-none placeholder:text-slate-400 dark:text-white" />
          </label>}
        </div>
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          <table className="w-full text-left text-sm">
            <tbody>
              {groups.map((group) => (
                <Fragment key={group.key}>
                  <tr><th colSpan={2} className="pt-3 pb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    <span className="mr-1.5 inline-block size-2 rounded-full align-middle" style={{ background: group.color }} />{group.title}
                  </th></tr>
                  {group.rows.map(({ place, index }) => {
                    const meta = CATEGORY_META[place.category];
                    return (
                      <tr key={index} onClick={() => onSelect(index)} aria-selected={selected === index}
                        className={`cursor-pointer border-t border-slate-100 transition dark:border-slate-800 ${selected === index ? "bg-amber-50 dark:bg-amber-400/10" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"} ${visible.has(place.category) ? "" : "opacity-50"}`}>
                        <td className="py-2 pr-3">
                          <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(index); }} className="flex items-center gap-2 text-left font-medium text-slate-900 dark:text-white">
                            <span className={`size-2.5 shrink-0 rounded-full ${meta.color}`} />{place.name}
                          </button>
                        </td>
                        <td className="py-2 text-xs text-slate-500 dark:text-slate-400">{meta.label}</td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
              {!groups.length && <tr><td colSpan={2} className="py-6 text-center text-xs text-slate-400">{data.places.length ? "No places match." : "This plan has no pinned places yet."}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[10px] text-slate-400">The hotels, sights and food recommended in the plan. Locations: Geoapify, © OpenStreetMap contributors.</p>
      </div>
      {data.weather && <WeatherCard weather={data.weather} />}
    </section>
  );
}

function WeatherCard({ weather }: { weather: NonNullable<TripMap["weather"]> }) {
  const low = Math.min(...weather.days.map((d) => d.min));
  const high = Math.max(...weather.days.map((d) => d.max));
  const span = Math.max(high - low, 1);
  return (
    <div className="shrink-0 bg-gradient-to-br from-indigo-500 to-blue-700 p-4 pt-6 text-white md:w-72">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-light">Weather{weather.city && <span className="block text-xs capitalize opacity-80">{weather.city}</span>}</h3>
        <CloudSun className="size-7 opacity-90" />
      </div>
      <ul className="mt-3 space-y-2">
        {weather.days.map((day) => (
          <li key={day.date} className="text-xs">
            <div className="flex justify-between"><span>{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>
              <span className="tabular-nums">{Math.round(day.min)}° / {Math.round(day.max)}°</span></div>
            <div className="relative mt-1 h-1.5 rounded-full bg-white/20" aria-hidden>
              <span className="absolute h-full rounded-full bg-amber-300" style={{ left: `${((day.min - low) / span) * 100}%`, width: `${Math.max(((day.max - day.min) / span) * 100, 4)}%` }} />
            </div>
            <span className="text-[10px] capitalize opacity-75">{day.summary}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[10px] opacity-70">Forecast for the next five days, not your travel dates.</p>
    </div>
  );
}
