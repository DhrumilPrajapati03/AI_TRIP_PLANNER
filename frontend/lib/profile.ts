import { asList, asRecord, asText } from "./stored";

export const COMPANY = [
  { value: "solo", label: "Solo" }, { value: "couple", label: "As a couple" }, { value: "family", label: "With family" }, { value: "friends", label: "With friends" },
] as const;
export const SPLURGE = [
  { value: "stays", label: "Where I sleep" }, { value: "food", label: "What I eat" }, { value: "experiences", label: "What I do" }, { value: "transport", label: "How I get there" },
] as const;
export const DIET = [
  { value: "vegetarian", label: "Vegetarian" }, { value: "vegan", label: "Vegan" }, { value: "jain", label: "Jain" }, { value: "halal", label: "Halal" },
  { value: "kosher", label: "Kosher" }, { value: "gluten-free", label: "Gluten free" }, { value: "dairy-free", label: "Dairy free" },
  { value: "nut-allergy", label: "Nut allergy" }, { value: "seafood-allergy", label: "Seafood allergy" },
] as const;
export const EATING = ["Street food", "Local family places", "Cafés and bakeries", "Fine dining", "Markets", "Rooftops with a view", "Comfort food from home"] as const;

export type Company = (typeof COMPANY)[number]["value"];
export type Splurge = (typeof SPLURGE)[number]["value"];
export type Diet = (typeof DIET)[number]["value"];
export type Profile = { done: boolean; name: string; company?: Company; splurge: Splurge[]; diet: Diet[]; eating: string[]; notes: string };
/** The profile fields the API accepts alongside the trip options. */
export type ProfileRequest = { company?: Company; splurge?: Splurge[]; diet?: Diet[]; about?: string };

const known = <T extends string>(options: readonly { value: T }[], raw: unknown) =>
  options.map((o) => o.value).filter((value) => asList(raw).includes(value));

export function parseProfile(raw: unknown): Profile {
  const p = asRecord(raw);
  return {
    done: p.done === true, name: asText(p.name, 60), company: COMPANY.find((c) => c.value === p.company)?.value,
    splurge: known(SPLURGE, p.splurge), diet: known(DIET, p.diet),
    eating: EATING.filter((e) => asList(p.eating).includes(e)), notes: asText(p.notes, 200),
  };
}

export function profileRequest(p: Profile): ProfileRequest {
  const about = [p.eating.length ? `Likes eating at: ${p.eating.join(", ").toLowerCase()}.` : "", p.notes]
    .filter(Boolean).join(" ").replace(/[<>{}[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
  return {
    ...(p.company ? { company: p.company } : {}), ...(p.splurge.length ? { splurge: p.splurge } : {}),
    ...(p.diet.length ? { diet: p.diet } : {}), ...(about ? { about } : {}),
  };
}
