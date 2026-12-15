"use client";

import { useCallback, useState } from "react";

/** State kept in this browser for one account. Only used inside the signed-in app, which never renders on the server. */
export function useStored<T>(userId: string, name: string, parse: (raw: unknown) => T) {
  const key = `trip-planner:${userId}:${name}`;
  const [value, setValue] = useState<T>(() => {
    try { return parse(JSON.parse(localStorage.getItem(key) ?? "null")); } catch { return parse(null); }
  });
  const update = useCallback((change: (old: T) => T) => {
    setValue((old) => {
      const next = change(old);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* full or private storage: keep it for this visit */ }
      return next;
    });
  }, [key]);
  return [value, update] as const;
}

export const asText = (value: unknown, limit: number) => typeof value === "string" ? value.slice(0, limit) : "";
export const asList = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export const asRecord = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
