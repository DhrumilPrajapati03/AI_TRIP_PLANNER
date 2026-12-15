"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { mentionOf, splitAnswer } from "@/lib/answer";
import { placeId } from "@/lib/library";
import { usePlaceDetails } from "@/lib/places";
import { dayLabels, shortName, type TripMap, type TripPlace } from "@/lib/tripMap";
import { PlaceCard } from "./PlaceCard";
import { Tabs } from "./ui";

export type PlaceActions = { isSaved: (id: string) => boolean; onSave: (place: TripPlace) => void; onShowMap?: (index: number) => void };
const FIRST = 3;

/** An answer with pinned places: a short opening, then place cards by stop, with the full written plan one tap away. */
export function PlanAnswer({ content, map, actions, markdown }: { content: string; map: TripMap; actions: PlaceActions; markdown: (text: string) => ReactNode }) {
  const [tab, setTab] = useState<"places" | "plan">("places");
  const [open, setOpen] = useState<Set<number>>(new Set());
  const { intro, plan } = splitAnswer(content);
  const labels = dayLabels(map.stops);
  const groups = [...map.stops.map((stop, i) => ({ key: i, title: shortName(stop.name), when: labels[i] })), { key: -1, title: map.stops.length ? "Also worth a look" : "Places", when: "" }]
    .map((g) => ({ ...g, places: map.places.map((place, index) => ({ place, index })).filter(({ place }) => (place.stop ?? -1) === g.key) }))
    .filter((g) => g.places.length);
  const visible = groups.flatMap((g) => open.has(g.key) ? g.places : g.places.slice(0, FIRST)).map(({ place }) => place);
  const details = usePlaceDetails(visible);

  return <>
    {intro && <div className="text-[17px]">{markdown(intro)}</div>}
    <div className="mt-4">
      <Tabs label="Parts of this answer" value={tab} onChange={setTab} tabs={[{ value: "places", label: "Places" }, { value: "plan", label: "Full plan and costs" }]}>
        {(value) => value === "plan" ? <div className="pt-4">{markdown(plan || content)}</div> : <div className="space-y-9 pt-5">
          {groups.map((g) => {
            const rest = g.places.length - FIRST;
            return <section key={g.key} aria-label={g.title}>
              <h3 className="font-brand flex flex-wrap items-baseline gap-x-2.5 text-2xl font-semibold tracking-tight">
                {g.title}{g.when && <span className="inline-flex items-center gap-1.5 font-sans text-sm font-medium tracking-normal text-soft"><CalendarDays className="size-3.5" />{g.when}</span>}
              </h3>
              <div className="mt-4 space-y-7">
                {(open.has(g.key) ? g.places : g.places.slice(0, FIRST)).map(({ place, index }) => (
                  <PlaceCard key={index} place={place} details={details(place)} note={mentionOf(place.name, content)}
                    saved={actions.isSaved(placeId(place))} onSave={() => actions.onSave(place)}
                    onShowMap={actions.onShowMap ? () => actions.onShowMap!(index) : undefined} />
                ))}
              </div>
              {rest > 0 && !open.has(g.key) && <button type="button" onClick={() => setOpen(new Set(open).add(g.key))} className="mt-4 text-sm font-semibold underline underline-offset-4">
                Show {rest} more in {g.title}
              </button>}
            </section>;
          })}
          <button type="button" onClick={() => setTab("plan")} className="w-full rounded-2xl bg-tint px-4 py-3 text-left text-sm font-semibold text-on-tint">
            Read the full plan: each day, how to get around and what it costs
          </button>
        </div>}
      </Tabs>
    </div>
  </>;
}
