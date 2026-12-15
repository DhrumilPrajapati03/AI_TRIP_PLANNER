"use client";

import { useState } from "react";
import { Bike, BedDouble, Heart, Info, Landmark, MapPin, TrainFront, UtensilsCrossed } from "lucide-react";
import type { PlaceDetails } from "@/lib/api";
import { CATEGORY_META, type Category } from "@/lib/tripMap";

const ICONS = { hotel: BedDouble, attraction: Landmark, activity: Bike, restaurant: UtensilsCrossed, transport: TrainFront };

type Props = {
  place: { name: string; area: string; category: Category };
  details: PlaceDetails | null;
  /** What the plan says about it. */
  note: string | null;
  saved: boolean;
  onSave: () => void;
  onShowMap?: () => void;
};

export function PlaceCard({ place, details, note, saved, onSave, onShowMap }: Props) {
  const [info, setInfo] = useState(false);
  const [broken, setBroken] = useState(false);
  const Icon = ICONS[place.category];
  const photo = broken ? null : details?.photo ?? null;
  // The plan's own words fit stays and food best; an encyclopedia line suits sights.
  const text = place.category === "hotel" || place.category === "restaurant" ? note ?? details?.summary : details?.summary || note;
  const heart = <button type="button" aria-pressed={saved} aria-label={`Save ${place.name}`} title={saved ? "Saved" : "Save"} onClick={onSave}
    className={`flex size-9 items-center justify-center rounded-full ${photo ? "glass absolute top-2 right-2" : "hover:bg-tint"}`}>
    <Heart className={`size-4 ${saved ? "fill-gold text-gold" : "text-fg"}`} />
  </button>;

  return <article className="@container rounded-3xl">
    <div className="flex flex-col gap-3 @sm:flex-row @sm:gap-5">
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-tint text-on-tint" title={CATEGORY_META[place.category].label}><Icon className="size-3.5" /></span>
          <div className="min-w-0 flex-1">
            <h4 className="font-semibold text-balance">{place.name}</h4>
            <p className="text-sm text-soft">{[CATEGORY_META[place.category].label, place.area].filter(Boolean).join(" in ")}</p>
          </div>
          {!photo && heart}
        </div>
        {text && <p className="mt-2 text-[15px] leading-relaxed text-pretty">{text}</p>}
        {(onShowMap || details) && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
          {onShowMap && <button type="button" onClick={onShowMap} aria-label={`Show ${place.name} on the map`} className="inline-flex items-center gap-1.5 text-soft hover:text-fg"><MapPin className="size-3.5" />On the map</button>}
          {details && <button type="button" onClick={() => setInfo(!info)} aria-expanded={info} aria-label={`Sources for ${place.name}`} className="inline-flex items-center gap-1.5 text-soft hover:text-fg"><Info className="size-3.5" />Sources</button>}
        </div>}
        {info && details && <p className="mt-1.5 text-xs leading-relaxed text-soft">
          {details.link && <>Text: <a className="underline" href={details.link} target="_blank" rel="noreferrer">{details.title} on Wikipedia</a> (CC BY-SA). </>}
          {details.photo && <>Photo: <a className="underline" href={details.photo.source} target="_blank" rel="noreferrer">{details.photo.author}</a>{details.photo.license && `, ${details.photo.license}`}, via Wikimedia Commons.</>}
        </p>}
      </div>
      {photo && <div className="relative shrink-0 self-start @max-sm:order-first @max-sm:w-full">
        {/* eslint-disable-next-line @next/next/no-img-element -- already a sized thumbnail on Wikimedia's servers */}
        <img src={photo.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)}
          className="aspect-[3/2] w-full rounded-2xl bg-tint object-cover @sm:w-52 @lg:w-60" />
        {heart}
      </div>}
    </div>
  </article>;
}
