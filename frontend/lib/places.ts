"use client";

import { useEffect, useState } from "react";
import { loadPlaceDetails, type PlaceDetails } from "./api";

type Query = { name: string; area: string; lat: number; lon: number };
const known = new Map<string, PlaceDetails | null>();
const asked = new Set<string>();
const keyOf = (p: Query) => `${p.name}|${p.area}`.toLowerCase();
const listeners = new Set<() => void>(); // every list on screen hears about every answer, whoever asked
let off = false; // the server has no photo source configured

/** Photos and summaries for the places on screen, fetched once per visit. Missing ones simply stay undefined or null. */
export function usePlaceDetails(places: Query[]) {
  const [, refresh] = useState(0);
  const wanted = places.map(keyOf).join("\n");
  useEffect(() => {
    const listen = () => refresh((n) => n + 1);
    listeners.add(listen);
    return () => { listeners.delete(listen); };
  }, []);
  useEffect(() => {
    const todo = places.filter((p) => p.name.length > 1 && !known.has(keyOf(p)) && !asked.has(keyOf(p)));
    for (let i = 0; i < todo.length && !off; i += 12) {
      const batch = todo.slice(i, i + 12);
      batch.forEach((p) => asked.add(keyOf(p)));
      loadPlaceDetails(batch.map(({ name, area, lat, lon }) => ({ name: name.replace(/[<>{}[\]|]/g, " "), area: area.replace(/[<>{}[\]|]/g, " "), lat, lon })))
        .then((result) => {
          if (!result.enabled) off = true;
          batch.forEach((p, n) => known.set(keyOf(p), result.places[n] ?? null));
        })
        .catch(() => batch.forEach((p) => asked.delete(keyOf(p))))
        .finally(() => listeners.forEach((listen) => listen()));
    }
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  return (p: Query) => known.get(keyOf(p)) ?? null;
}
