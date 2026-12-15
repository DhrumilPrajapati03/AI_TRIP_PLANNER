import type { Message } from "./api";

export const CATEGORIES = ["hotel", "attraction", "activity", "restaurant", "transport"] as const;
export type Category = (typeof CATEGORIES)[number];

export type TripStop = { name: string; lat: number; lon: number; days?: number };
export type TripPlace = { name: string; category: Category; kind: string; area: string; lat: number; lon: number; stop: number | null };
export type TripLeg = { mode: "drive" | "direct"; km: number | null; minutes: number | null; path: [number, number][] };
export type WeatherDay = { date: string; min: number; max: number; summary: string };
export type TripMap = {
  version: number;
  stops: TripStop[];
  places: TripPlace[];
  legs: TripLeg[];
  weather: { city: string; days: WeatherDay[] } | null;
  costs: { hotel?: number; total?: number; daily?: number; currency?: string } | null;
};

export const CATEGORY_META: Record<Category, { label: string; plural: string; color: string; ring: string; text: string }> = {
  hotel: { label: "Stay", plural: "Stays", color: "bg-violet-400", ring: "ring-violet-300", text: "text-violet-950" },
  attraction: { label: "Sight", plural: "Sights", color: "bg-amber-400", ring: "ring-amber-300", text: "text-amber-950" },
  activity: { label: "Activity", plural: "Activities", color: "bg-emerald-400", ring: "ring-emerald-300", text: "text-emerald-950" },
  restaurant: { label: "Food", plural: "Food", color: "bg-rose-400", ring: "ring-rose-300", text: "text-rose-950" },
  transport: { label: "Transport", plural: "Transport", color: "bg-sky-400", ring: "ring-sky-300", text: "text-sky-950" },
};

/** One colour per stop, shared by its marker, the leg arriving at it and its legend entry. */
export const STOP_COLORS = ["#3b82f6", "#22c55e", "#06b6d4", "#ec4899", "#f59e0b", "#8b5cf6", "#ef4444", "#14b8a6"];
export const stopColor = (index: number) => STOP_COLORS[index % STOP_COLORS.length];

const finite = (value: unknown, low: number, high: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;
const point = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && finite(p[0], -180, 180) && finite(p[1], -90, 90);

/** The server already validates trip maps; this keeps a malformed row from breaking the page. */
export function parseTripMap(raw: unknown): TripMap | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const stops = (Array.isArray(data.stops) ? data.stops : [])
    .filter((s): s is TripStop => !!s && typeof s.name === "string" && finite(s.lat, -90, 90) && finite(s.lon, -180, 180))
    .map((s) => ({ name: s.name, lat: s.lat, lon: s.lon, ...(Number.isInteger(s.days) && s.days! >= 0 ? { days: s.days } : {}) }));
  const places = (Array.isArray(data.places) ? data.places : [])
    .filter((p): p is TripPlace => !!p && typeof p.name === "string" && CATEGORIES.includes(p.category)
      && finite(p.lat, -90, 90) && finite(p.lon, -180, 180))
    .map((p) => ({ ...p, kind: typeof p.kind === "string" ? p.kind : "", area: typeof p.area === "string" ? p.area : "",
      stop: Number.isInteger(p.stop) && p.stop! >= 0 && p.stop! < stops.length ? p.stop : null }));
  const rawLegs = Array.isArray(data.legs) ? data.legs : [];
  const legs: TripLeg[] = rawLegs.length === stops.length - 1 ? rawLegs.map((leg) => {
    const l = (leg ?? {}) as Record<string, unknown>;
    const path = Array.isArray(l.path) ? l.path.filter(point) : [];
    return { mode: l.mode === "drive" && path.length > 1 ? "drive" : "direct", km: finite(l.km, 0, 40000) ? l.km : null,
      minutes: finite(l.minutes, 0, 20160) ? l.minutes : null, path: path.length > 1 ? path : [] };
  }) : [];
  const rawWeather = data.weather as { city?: unknown; days?: unknown } | null;
  const days = (Array.isArray(rawWeather?.days) ? rawWeather.days : [])
    .filter((d): d is WeatherDay => !!d && typeof d.date === "string" && finite(d.min, -100, 70) && finite(d.max, -100, 70));
  const costs = data.costs && typeof data.costs === "object" ? data.costs as TripMap["costs"] : null;
  if (!stops.length && !places.length && !days.length && !costs) return null;
  return {
    version: typeof data.version === "number" ? data.version : 1, stops, places, legs,
    weather: days.length ? { city: typeof rawWeather?.city === "string" ? rawWeather.city : "", days } : null,
    costs,
  };
}

/** The map follows the most recent answer in the conversation that produced map data. */
export function latestTripMap(messages: Message[]): TripMap | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const parsed = messages[i].role === "assistant" && !messages[i].error ? parseTripMap(messages[i].trip_map) : null;
    if (parsed) return parsed;
  }
  return null;
}

/** "Day 1", "Days 2–3"... from the days at each base; a 0-day stop is where the last day ends. Matches the backend. */
export function dayLabels(stops: TripStop[]): string[] {
  if (!stops.length || stops.some((s) => s.days === undefined)) return stops.map((_, i) => `Stop ${i + 1}`);
  let day = 0;
  return stops.map((stop) => {
    if (!stop.days) return `Day ${Math.max(day, 1)}`;
    const start = day + 1;
    day += stop.days;
    return start === day ? `Day ${start}` : `Days ${start}–${day}`;
  });
}

export function tripDays(stops: TripStop[]): number | null {
  if (!stops.length || stops.some((s) => s.days === undefined)) return null;
  return stops.reduce((sum, s) => sum + s.days!, 0) || null;
}

export const shortName = (name: string) => name.split(",")[0].trim();

export function formatDuration(minutes: number | null) {
  if (minutes === null) return null;
  const hours = Math.floor(minutes / 60), rest = Math.round(minutes % 60);
  return hours ? `${hours} hr${rest ? ` ${rest} min` : ""}` : `${rest} min`;
}

export function formatMoney(value: number | undefined, currency?: string) {
  if (value === undefined) return null;
  try {
    return new Intl.NumberFormat(undefined, currency ? { style: "currency", currency, maximumFractionDigits: 0 } : { maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${Math.round(value).toLocaleString()}${currency ? ` ${currency}` : ""}`;
  }
}

/** Points along the great circle between two stops, so routes curve correctly on the globe. */
export function greatCircle(from: TripStop, to: TripStop, steps = 64): [number, number][] {
  const rad = Math.PI / 180;
  const [lat1, lon1, lat2, lon2] = [from.lat * rad, from.lon * rad, to.lat * rad, to.lon * rad];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2));
  if (d < 1e-9) return [[from.lon, from.lat], [to.lon, to.lat]];
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const a = Math.sin((1 - f) * d) / Math.sin(d), b = Math.sin(f * d) / Math.sin(d);
    const x = a * Math.cos(lat1) * Math.cos(lon1) + b * Math.cos(lat2) * Math.cos(lon2);
    const y = a * Math.cos(lat1) * Math.sin(lon1) + b * Math.cos(lat2) * Math.sin(lon2);
    const z = a * Math.sin(lat1) + b * Math.sin(lat2);
    points.push([Math.atan2(y, x) / rad, Math.atan2(z, Math.sqrt(x * x + y * y)) / rad]);
  }
  return points;
}

/** The drawn line for a leg: the road when there is one, otherwise an arc. */
export function legPath(map: TripMap, index: number): [number, number][] {
  const leg = map.legs[index];
  return leg && leg.path.length > 1 ? leg.path : greatCircle(map.stops[index], map.stops[index + 1]);
}

/** "Kerala" for a Kochi → Munnar → Varkala trip; the city itself for a single stop. */
export function tripTitle(map: TripMap): string | null {
  const regions = map.stops.map((s) => s.name.split(",")[1]?.trim()).filter(Boolean);
  if (map.stops.length > 1 && regions.length === map.stops.length && regions.every((r) => r === regions[0])) return regions[0];
  const first = map.stops[0]?.name ?? map.weather?.city;
  return first ? shortName(first) : null;
}

/** "7 days", "4 stops", "₹62,000": the facts shown next to a trip's name. */
export function tripFacts(map: TripMap): string[] {
  const days = tripDays(map.stops), total = formatMoney(map.costs?.total, map.costs?.currency);
  return [days ? `${days} day${days === 1 ? "" : "s"}` : null, map.stops.length > 1 ? `${map.stops.length} stops` : null, total ? `about ${total}` : null]
    .filter((f): f is string => f !== null);
}
