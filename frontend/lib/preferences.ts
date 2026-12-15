"use client";

import { useEffect, useState } from "react";
import type { ProfileRequest } from "./profile";

export const BUDGETS = [
  { value: "budget", label: "Budget", note: "Guesthouses, buses, local eateries" },
  { value: "mid-range", label: "Mid-range", note: "3–4★ hotels, private cabs" },
  { value: "luxury", label: "Luxury", note: "5★ resorts, private transfers" },
] as const;
export const PACES = [
  { value: "relaxed", label: "Relaxed", note: "Two or three things a day" },
  { value: "balanced", label: "Balanced", note: "A full day with breaks" },
  { value: "packed", label: "Packed", note: "See as much as possible" },
] as const;
export const INTERESTS = [
  { value: "culture", label: "Culture & heritage" }, { value: "food", label: "Food" }, { value: "nature", label: "Nature & hills" },
  { value: "beaches", label: "Beaches" }, { value: "adventure", label: "Adventure" }, { value: "nightlife", label: "Nightlife" },
  { value: "shopping", label: "Shopping" }, { value: "wellness", label: "Wellness & spa" }, { value: "family", label: "Kid-friendly" },
] as const;
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD", "JPY", "THB"] as const;

export type Budget = (typeof BUDGETS)[number]["value"];
export type Pace = (typeof PACES)[number]["value"];
export type Interest = (typeof INTERESTS)[number]["value"];
export type TripPreferences = {
  start_date?: string; end_date?: string;
  adults: number; children: number; rooms: number;
  budget?: Budget; pace?: Pace; interests: Interest[];
  origin?: string; currency?: string;
};

export const DEFAULT_PREFERENCES: TripPreferences = { adults: 2, children: 0, rooms: 1, interests: [] };
const KEY = "trip-planner:preferences";

export const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in the user's time zone

/** Drop anything stale or malformed, such as dates that have passed since they were saved. */
function sanitize(raw: unknown): TripPreferences {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<TripPreferences>;
  const int = (v: unknown, low: number, high: number, fallback: number) =>
    Number.isInteger(v) && (v as number) >= low && (v as number) <= high ? (v as number) : fallback;
  const date = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
  let start = date(p.start_date), end = date(p.end_date);
  if (!start || !end || start < today() || end < start) { start = undefined; end = undefined; }
  return {
    start_date: start, end_date: end,
    adults: int(p.adults, 1, 16, 2), children: int(p.children, 0, 10, 0), rooms: int(p.rooms, 1, 8, 1),
    budget: BUDGETS.some((b) => b.value === p.budget) ? p.budget : undefined,
    pace: PACES.some((x) => x.value === p.pace) ? p.pace : undefined,
    interests: Array.isArray(p.interests) ? p.interests.filter((i) => INTERESTS.some((x) => x.value === i)) : [],
    origin: typeof p.origin === "string" && p.origin.trim() ? p.origin.trim().slice(0, 80) : undefined,
    currency: CURRENCIES.includes(p.currency as never) ? p.currency : undefined,
  };
}

export function isDefault(p: TripPreferences) {
  return !p.start_date && !p.budget && !p.pace && !p.interests.length && !p.origin && !p.currency
    && p.adults === 2 && p.children === 0 && p.rooms === 1;
}

/** What the API receives: nothing at all when the user has not touched the options. */
export function toRequest(p: TripPreferences, profile: ProfileRequest = {}): (TripPreferences & ProfileRequest) | undefined {
  if (isDefault(p) && !Object.keys(profile).length) return undefined;
  const clean = sanitize(p);
  return { ...Object.fromEntries(Object.entries(clean).filter(([, v]) => v !== undefined)) as TripPreferences, ...profile };
}

/** Merge choices made outside the planner (the product page) into the saved trip options. */
export function savePreferences(changes: Partial<TripPreferences>) {
  try {
    const saved = localStorage.getItem(KEY);
    const current = saved ? sanitize(JSON.parse(saved)) : DEFAULT_PREFERENCES;
    localStorage.setItem(KEY, JSON.stringify(sanitize({ ...current, ...changes })));
  } catch { /* private mode or unreadable storage: the planner starts with defaults */ }
}

const DRAFT_KEY = "trip-planner:draft";

/** A trip idea picked on the product page waits in the message box after sign-in. */
export function saveDraft(text: string) {
  try { sessionStorage.setItem(DRAFT_KEY, text.slice(0, 2000)); } catch { /* ignore */ }
}

export function readDraft() {
  try { return typeof window === "undefined" ? "" : sessionStorage.getItem(DRAFT_KEY) ?? ""; } catch { return ""; }
}

export function clearDraft() {
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
}

export function usePreferences() {
  const [preferences, setPreferences] = useState<TripPreferences>(DEFAULT_PREFERENCES);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      // Reading storage must wait for the browser; the server render uses the defaults.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setPreferences(sanitize(JSON.parse(saved)));
    } catch { /* unreadable storage: keep defaults */ }
  }, []);
  const update = (next: TripPreferences) => {
    setPreferences(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: keep in memory */ }
  };
  return [preferences, update] as const;
}

export function formatRange(start?: string, end?: string) {
  if (!start || !end) return null;
  const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const nights = Math.round((Date.parse(`${end}T12:00:00`) - Date.parse(`${start}T12:00:00`)) / 86400000);
  return `${fmt(start)} – ${fmt(end)} · ${nights} night${nights === 1 ? "" : "s"}`;
}
