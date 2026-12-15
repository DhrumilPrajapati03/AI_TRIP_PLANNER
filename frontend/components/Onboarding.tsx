"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Plus, X } from "lucide-react";
import { BrandMark } from "@/components/brand/Logo";
import { BUDGETS, INTERESTS, PACES, type TripPreferences } from "@/lib/preferences";
import { COMPANY, DIET, EATING, SPLURGE, type Profile } from "@/lib/profile";
import { Stepper } from "./TripOptions";
import { FIELD, Pill, PRIMARY, QUIET } from "./ui";

const STEPS = [
  { title: "Let's get you set up", name: "About you", photo: "/explore/amalfi.webp", place: "Positano, Italy" },
  { title: "Your next trip", name: "Next trip", photo: "/explore/ladakh.webp", place: "Pangong Lake, Ladakh" },
  { title: "How do you like to travel?", name: "Travel style", photo: "/explore/srilanka.webp", place: "Nine Arches Bridge, Sri Lanka" },
  { title: "What makes a trip good?", name: "Interests", photo: "/explore/varanasi.webp", place: "The ghats, Varanasi" },
  { title: "What do you like to eat?", name: "Food", photo: "/explore/bangkok.webp", place: "Night market, Bangkok" },
  { title: "Anything else we should know?", name: "Last details", photo: "/explore/bali.webp", place: "Rice terraces, Bali" },
] as const;
const DONE = { photo: "/explore/vietnam.webp", place: "Ha Long Bay, Vietnam" };

const toggled = <T,>(list: T[], item: T) => list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
const tidy = (text: string) => text.replace(/[\n\r<>{}[\]]/g, "");

export type OnboardingResult = { profile: Profile; preferences: TripPreferences; idea: string | null };

/** Guided setup after sign-up. Only a name is needed to go on, and it can be skipped. Answers are sent with later trip requests. */
export function Onboarding({ profile: start, preferences: startPreferences, editing, onFinish }: {
  profile: Profile; preferences: TripPreferences; editing: boolean; onFinish: (result: OnboardingResult) => void;
}) {
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState(start);
  const [prefs, setPrefs] = useState(startPreferences);
  const [going, setGoing] = useState<boolean | null>(null);
  const [places, setPlaces] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(0);
  const edit = (change: Partial<Profile>) => setProfile((old) => ({ ...old, ...change }));
  const set = (change: Partial<TripPreferences>) => setPrefs((old) => ({ ...old, ...change }));

  // Keyboard and screen reader users land on the new question, not on the old button.
  useEffect(() => { if (shownStep.current !== step) { shownStep.current = step; heading.current?.focus(); } }, [step]);

  const addPlace = () => {
    const next = tidy(draft).trim();
    if (next && places.length < 6 && !places.includes(next)) setPlaces([...places, next]);
    setDraft("");
  };
  const wanted = going ? [...places, tidy(draft).trim()].filter((p, i, list) => p && list.indexOf(p) === i) : [];
  const finish = () => onFinish({
    profile: { ...profile, name: profile.name.trim(), done: true }, preferences: prefs,
    idea: wanted.length ? `Plan a trip to ${wanted.length > 1 ? `${wanted.slice(0, -1).join(", ")} and ${wanted.at(-1)}` : wanted[0]}` : null,
  });
  const pickCompany = (company: NonNullable<Profile["company"]>) => {
    edit({ company });
    if (company === "solo") set({ adults: 1, children: 0, rooms: 1 });
    if (company === "couple") set({ adults: 2, children: 0, rooms: 1 });
    if (company === "friends") set({ adults: Math.max(prefs.adults, 3), children: 0, rooms: Math.max(prefs.rooms, 2) });
  };
  const over = step === STEPS.length;
  const blocked = step === 0 && !profile.name.trim();
  const view = over ? DONE : STEPS[step];

  const questions: ReactNode[] = [
    <>
      <Field label="What should we call you?">
        <input className={FIELD} autoComplete="given-name" maxLength={60} value={profile.name} onChange={(e) => edit({ name: e.target.value })} placeholder="Your first name" />
      </Field>
      <Field label="Which city do you usually leave from?" hint="We use it for flights, trains and drive times.">
        <input className={FIELD} autoComplete="address-level2" maxLength={80} value={prefs.origin ?? ""} onChange={(e) => set({ origin: tidy(e.target.value) || undefined })} placeholder="Ahmedabad" />
      </Field>
    </>,
    <>
      <Choice label="Do you have a trip in mind?">
        <Pill on={going === true} onClick={() => setGoing(true)}>Yes</Pill><Pill on={going === false} onClick={() => setGoing(false)}>Not yet</Pill>
      </Choice>
      {going && <div className="rise-in">
        <Field label="Where would you like to go?">
          <span className="flex gap-2">
            <input className={FIELD} maxLength={80} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={places.length ? "Another place" : "A city, region or country"}
              onKeyDown={(e) => { if (e.key === "Enter" && draft.trim()) { e.preventDefault(); addPlace(); } }} />
            <button type="button" aria-label="Add place" disabled={!draft.trim()} onClick={addPlace} className={`${QUIET} disabled:opacity-40`}><Plus className="size-4" /></button>
          </span>
        </Field>
        {places.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{places.map((p) => <li key={p}>
          <button type="button" aria-label={`Remove ${p}`} onClick={() => setPlaces(places.filter((x) => x !== p))} className="inline-flex items-center gap-2 rounded-full bg-tint px-4 py-2 text-sm font-medium text-on-tint">{p}<X className="size-3.5" /></button>
        </li>)}</ul>}
      </div>}
      {going === false && <p className="rise-in text-soft">No problem. Explore has twelve routes to start from.</p>}
    </>,
    <>
      <Choice label="Who do you usually travel with?">{COMPANY.map((c) => <Pill key={c.value} on={profile.company === c.value} onClick={() => pickCompany(c.value)}>{c.label}</Pill>)}</Choice>
      {(profile.company === "family" || profile.company === "friends") && <div className="rise-in max-w-sm rounded-3xl bg-panel px-5 py-3 ring-1 ring-line">
        <Stepper label="Adults" note="13 or older" value={prefs.adults} min={1} max={16} onChange={(adults) => set({ adults })} />
        {profile.company === "family" && <Stepper label="Children" note="Under 13" value={prefs.children} min={0} max={10} onChange={(children) => set({ children })} />}
        <Stepper label="Rooms" value={prefs.rooms} min={1} max={8} onChange={(rooms) => set({ rooms })} />
      </div>}
      <Choice label="What's your usual budget?">{BUDGETS.map((b) => <Pill key={b.value} on={prefs.budget === b.value} onClick={() => set({ budget: prefs.budget === b.value ? undefined : b.value })}>{b.label}</Pill>)}</Choice>
      <Choice label="How full should a day be?">{PACES.map((p) => <Pill key={p.value} on={prefs.pace === p.value} onClick={() => set({ pace: prefs.pace === p.value ? undefined : p.value })}>{p.label}</Pill>)}</Choice>
      <Choice label="What's worth spending more on?">{SPLURGE.map((s) => <Pill key={s.value} on={profile.splurge.includes(s.value)} onClick={() => edit({ splurge: toggled(profile.splurge, s.value) })}>{s.label}</Pill>)}</Choice>
    </>,
    <Choice key="interests" label="Pick as many as you like">{INTERESTS.map((i) => <Pill key={i.value} on={prefs.interests.includes(i.value)} onClick={() => set({ interests: toggled(prefs.interests, i.value) })}>{i.label}</Pill>)}</Choice>,
    <>
      <Choice label="Where do you like to eat?">{EATING.map((e) => <Pill key={e} on={profile.eating.includes(e)} onClick={() => edit({ eating: toggled(profile.eating, e) })}>{e}</Pill>)}</Choice>
      <Choice label="Anything you avoid?" hint="Plans can get this wrong. Always check with the restaurant, especially for allergies.">{DIET.map((d) => <Pill key={d.value} on={profile.diet.includes(d.value)} onClick={() => edit({ diet: toggled(profile.diet, d.value) })}>{d.label}</Pill>)}</Choice>
    </>,
    <Field key="notes" label="In your own words" hint="It goes to the planner with each request, so leave out anything private.">
      <textarea className={`${FIELD} min-h-36 resize-none`} maxLength={200} value={profile.notes} onChange={(e) => edit({ notes: tidy(e.target.value) })} placeholder="I like slow mornings, long walks and a good bookshop. No overnight buses." />
    </Field>,
  ];

  return <div className="grid min-h-dvh bg-canvas text-fg lg:grid-cols-[minmax(0,1fr)_minmax(0,44%)]">
    <form className="flex min-h-dvh flex-col px-5 py-5 sm:px-10 lg:px-16" onSubmit={(e) => { e.preventDefault(); if (blocked) return; if (over) finish(); else setStep(step + 1); }}>
      <div className="flex items-center justify-between"><BrandMark className="size-9" />
        <button type="button" onClick={finish} className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-soft hover:text-fg"><X className="size-4" />{editing ? "Save and close" : "Skip for now"}</button></div>
      <div key={step} className="step-in mx-auto flex w-full max-w-xl flex-1 flex-col justify-center py-10">
        <h1 ref={heading} tabIndex={-1} className="font-brand text-4xl font-semibold tracking-tight text-balance outline-none sm:text-5xl">{over ? `You're all set${profile.name.trim() ? `, ${profile.name.trim()}` : ""}` : STEPS[step].title}</h1>
        {over ? <p className="mt-4 text-lg text-soft">Every plan will now start from your answers. Select your name in the sidebar to change them.</p>
          : <div className="mt-8 space-y-8">{questions[step]}</div>}
      </div>
      <div className="sticky bottom-0 mx-auto w-full max-w-xl bg-canvas pt-2 pb-4">
        <div className="h-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={step}>
          <div className="h-full rounded-full bg-gold transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(Math.min(step + 1, STEPS.length) / STEPS.length) * 100}%` }} /></div>
        <div className="mt-4 flex items-center justify-between gap-4">
          <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} className="inline-flex items-center gap-2 rounded-full py-2 pr-3 text-sm font-medium disabled:invisible"><ArrowLeft className="size-4" />Back</button>
          {!over && <span className="text-sm text-soft">{STEPS[step].name}</span>}
          <button type="submit" disabled={blocked} className={PRIMARY}>{over ? wanted.length ? "Plan my trip" : "Start planning" : "Next"}</button>
        </div>
      </div>
    </form>
    <div className="relative hidden p-4 lg:block">
      <div className="sticky top-4 h-[calc(100dvh-2rem)] overflow-hidden rounded-[2rem] bg-navy">
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain still, already sized */}
        <img key={view.photo} src={view.photo} alt="" className="rise-in size-full object-cover" />
        <p className="glass absolute bottom-5 left-5 rounded-full px-4 py-2 text-sm font-medium">{view.place}</p>
      </div>
    </div>
  </div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block"><span className="mb-2.5 block text-lg font-medium">{label}</span>{children}{hint && <span className="mt-2 block text-sm text-soft">{hint}</span>}</label>;
}

function Choice({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <fieldset><legend className="mb-3 text-lg font-medium">{label}</legend><div className="flex flex-wrap gap-2">{children}</div>{hint && <p className="mt-2.5 text-sm text-soft">{hint}</p>}</fieldset>;
}
