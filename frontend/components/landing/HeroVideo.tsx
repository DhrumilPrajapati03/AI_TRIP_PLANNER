"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { IDEAS } from "./sample";

/** Footage from Pexels (free licence), cut to 8 s at 720p. Credits are in the footer. */
export const SLIDES = [
  { key: "kerala", place: "Alappuzha backwaters, Kerala", idea: IDEAS[0], credit: "Davison Joseph", source: "https://www.pexels.com/video/34742689/" },
  { key: "rajasthan", place: "Amber Fort, Jaipur", idea: IDEAS[1], credit: "Nitin Khajotia", source: "https://www.pexels.com/video/18983874/" },
  { key: "himachal", place: "Manali, Himachal Pradesh", idea: IDEAS[2], credit: "Vikash Singh", source: "https://www.pexels.com/video/26607782/" },
  { key: "japan", place: "Kyoto, Japan", idea: IDEAS[3], credit: "Sezaki Hiroyuki", source: "https://www.pexels.com/video/10709690/" },
] as const;

const HOLD_MS = 7000; // each place stays this long; the 1 s crossfade starts before its clip ends
const FOCUS = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60";

/**
 * Full-bleed looping footage of the places the sample trips go to, crossfading from one to the next.
 * Only the current and next clip load. It pauses off screen, in a background tab and on request,
 * and shows still frames when the visitor prefers reduced motion.
 */
export function HeroVideo({ children, onPlan }: { children: ReactNode; onPlan: (prompt: string) => void }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const frame = useRef<HTMLDivElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(query.matches);
    sync();
    query.addEventListener("change", sync);
    const onVisibility = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    const watcher = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.15 });
    if (frame.current) watcher.observe(frame.current);
    return () => { query.removeEventListener("change", sync); document.removeEventListener("visibilitychange", onVisibility); watcher.disconnect(); };
  }, []);

  const running = !still && !paused && onScreen && tabVisible;

  // Play the current clip from the start; let the outgoing one finish its fade before stopping it.
  useEffect(() => {
    const current = videos.current[active];
    if (!current) return;
    if (!running) { current.pause(); return; }
    current.play().catch(() => {}); // autoplay refused: the poster frame stays up
    const others = window.setTimeout(() => videos.current.forEach((video, i) => {
      if (video && i !== active) { video.pause(); video.currentTime = 0; }
    }), 1100);
    const next = window.setTimeout(() => setActive((i) => (i + 1) % SLIDES.length), HOLD_MS);
    return () => { clearTimeout(others); clearTimeout(next); };
  }, [active, running]);

  const slide = SLIDES[active];
  const upcoming = (active + 1) % SLIDES.length;

  // Full bleed: the footage fills the first screen edge to edge and the nav floats over it.
  return <div ref={frame} className="relative isolate flex min-h-svh flex-col overflow-hidden bg-navy text-white">
    <div className="absolute inset-0 -z-10" aria-hidden>
      {SLIDES.map((item, i) => {
        const shown = i === active;
        const layer = `absolute inset-0 size-full object-cover transition-opacity duration-1000 ease-out ${shown ? "opacity-100" : "opacity-0"}`;
        // eslint-disable-next-line @next/next/no-img-element -- a plain still, already sized for the hero
        if (still) return <img key={item.key} src={`/hero/${item.key}.jpg`} alt="" className={layer} />;
        const load = shown || i === upcoming;
        return <video key={item.key} ref={(node) => { videos.current[i] = node; }} className={layer}
          poster={`/hero/${item.key}.jpg`} src={load ? `/hero/${item.key}.mp4` : undefined}
          muted playsInline loop preload={shown ? "auto" : load ? "metadata" : "none"} disablePictureInPicture tabIndex={-1} />;
      })}
      {/* Keeps white type readable on bright sky and snow. */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/10" />
      <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/45 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/35 to-transparent" />
    </div>

    <div className="mx-auto mt-auto w-full max-w-[90rem] px-5 pt-28 pb-6 sm:px-8 sm:pb-8 lg:px-16">
      {children}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/20 pt-5 sm:mt-12">
        <p className="flex max-w-full min-w-0 items-center gap-3 rounded-full bg-black/30 py-1.5 pr-1.5 pl-4 text-sm backdrop-blur-md">
          <span className="truncate" aria-live={running ? "off" : "polite"}>{slide.place}</span>
          <button type="button" onClick={() => onPlan(slide.idea.prompt)} className={`shrink-0 rounded-full bg-white px-3 py-1.5 font-medium whitespace-nowrap text-ink transition hover:bg-white/85 ${FOCUS}`}>
            Plan {slide.idea.days} here
          </button>
        </p>
        <div className="flex items-center gap-1 rounded-full bg-black/30 p-1 backdrop-blur-md">
          <ul className="flex items-center" aria-label="Places">
            {SLIDES.map((item, i) => <li key={item.key}>
              <button type="button" onClick={() => setActive(i)} aria-label={`Show ${item.place}`} aria-current={i === active ? "true" : undefined}
                className={`grid size-8 place-items-center rounded-full ${FOCUS}`}>
                <span className={`block h-1.5 rounded-full transition-all ${i === active ? "w-5 bg-white" : "w-1.5 bg-white/50"}`} />
              </button>
            </li>)}
          </ul>
          {!still && <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play background video" : "Pause background video"}
            className={`grid size-8 place-items-center rounded-full hover:bg-white/15 ${FOCUS}`}>
            {paused ? <Play className="size-4 fill-current" /> : <Pause className="size-4 fill-current" />}
          </button>}
        </div>
      </div>
    </div>
  </div>;
}
