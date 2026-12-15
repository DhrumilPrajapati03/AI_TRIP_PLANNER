import { asList, asRecord, asText } from "./stored";
import { CATEGORIES, parseTripMap, type Category, type TripMap } from "./tripMap";

/* Saved places */
export type SavedPlace = { id: string; name: string; area: string; category: Category; lat: number; lon: number; savedAt: number };
export const placeId = (p: { name: string; area: string }) => `${p.name}|${p.area}`.toLowerCase();

export function parseSaved(raw: unknown): SavedPlace[] {
  return asList(raw).map(asRecord).filter((p) => typeof p.name === "string" && CATEGORIES.includes(p.category as Category)
    && Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, 500)
    .map((p) => {
      const place = { name: asText(p.name, 120), area: asText(p.area, 120) };
      return { ...place, id: placeId(place), category: p.category as Category, lat: p.lat as number, lon: p.lon as number, savedAt: Number(p.savedAt) || 0 };
    });
}

/* Maps of past plans. The server may not store them yet (migration 002), so this browser keeps the recent ones. */
export type KeptMap = { request: string; conversation: string; map: TripMap };
const MAX_MAPS = 40;

export function parseKept(raw: unknown): KeptMap[] {
  return asList(raw).map(asRecord).flatMap((k) => {
    const map = parseTripMap(k.map);
    return map && typeof k.request === "string" && typeof k.conversation === "string" ? [{ request: k.request, conversation: k.conversation, map }] : [];
  }).slice(0, MAX_MAPS);
}

/** Newest first, one entry per request. */
export function keepMaps(old: KeptMap[], added: KeptMap[]): KeptMap[] {
  const fresh = added.filter((a) => !old.some((o) => o.request === a.request));
  return fresh.length ? [...fresh.reverse(), ...old].slice(0, MAX_MAPS) : old;
}

/* Agents the user wrote */
export type OwnAgent = { id: string; name: string; task: string };
export function parseAgents(raw: unknown): OwnAgent[] {
  return asList(raw).map(asRecord).filter((a) => a.id && a.name && a.task).slice(0, 20)
    .map((a) => ({ id: asText(a.id, 60), name: asText(a.name, 40), task: asText(a.task, 600) }));
}
