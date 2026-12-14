"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { X } from "lucide-react";
import { AuthForm, type AuthMode } from "@/components/AuthForm";
import { HeroDemo } from "./HeroDemo";
import { Estimator, estimate } from "./Estimator";

// Loaded on demand: the app takes over in place once someone signs in.
const AuthGate = dynamic(() => import("@/components/AuthGate").then((m) => m.AuthGate));

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** Three stops joined by a road: the product in one glyph. */
function Logo({ collapse = false }: { collapse?: boolean }) {
  return <span className="flex items-center gap-2.5 font-brand text-lg font-semibold tracking-tight whitespace-nowrap text-ink">
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
      <rect width="32" height="32" rx="10" fill="#0b2b30" />
      <path d="M8 22c3-8 6 0 9-6s5-7 7-7" fill="none" stroke="#5eead4" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="8" cy="22" r="2.6" fill="#3b82f6" /><circle cx="16.5" cy="15.5" r="2.6" fill="#22c55e" /><circle cx="24" cy="9" r="2.6" fill="#f5b83d" />
    </svg>
    <span className={collapse ? "hidden min-[440px]:inline" : ""}>Trip Planner</span>
  </span>;
}

const PLAN_ROWS = [
  ["Days 1–2", "Alappuzha", "Backwater canals by shikara, a lakeside dinner"],
  ["Days 3–5", "Munnar", "Tea estates, Eravikulam National Park, the Tea Museum"],
  ["Days 6–7", "Varkala", "Cliff walk, Papanasam Beach, sunset cafés"],
  ["Day 7", "Kochi", "Drive to the airport for your flight home"],
];

const SCHEDULE = [
  ["08:00", "Leave Alappuzha for Munnar", "240 km, about 3 hr 30 min without traffic. Hill roads can take longer."],
  ["13:00", "Lunch in Munnar town", "Kerala meals for two, around ₹600 to ₹900."],
  ["15:30", "Tea Museum", "Small entry fee. See how the leaves are rolled and dried."],
  ["18:00", "Check in and slow evening", "Mid-range: hotel facing the tea estates. Budget: guesthouse near the town."],
];

const STEPS = [
  ["Ask in your own words", "Where you want to go, for how long and what you enjoy. Set dates, travellers, budget and pace with one tap if you like."],
  ["It plans the whole route", "Every stop in a sensible order, the roads between them with drive times, places to stay at your budget, things to do and the weather for the next five days."],
  ["Change anything by asking", "Make it cheaper, add a day, slow it down or try a different order. The plan and the map update together."],
];

const PROMISES = [
  ["No invented ratings or reviews", "It recommends places and says why, but it never makes up stars or quotes."],
  ["Ranges, not fake precision", "Prices are estimates with a low and a high end, and every plan lists what it assumed."],
  ["Honest drive times", "Road times are measured on real roads and shown without traffic, with a note when hill or ferry legs run slower."],
  ["Your trips stay yours", "Plans are saved to your account, private to you, and available on any device you sign in on."],
];

const FAQ = [
  ["Is it free?", "Yes. Create an account and start planning. While in early access there's a daily planning limit; if you reach it, the planner tells you when you can plan again."],
  ["Where does it work?", "Anywhere. Road trips get real driving routes. Where there's no road, such as a flight or a ferry, the map draws a dashed line between the stops."],
  ["How accurate are the prices?", "They're estimates from current web research, shown as ranges for your budget. Check prices, opening hours and travel requirements before you book."],
  ["Can I book through it?", "Not yet. It plans the trip and tells you where to stay and what to see; you book directly with hotels, airlines and operators."],
  ["Can I change a plan later?", "Yes. Every conversation is saved. Open it again and ask for changes, and the route on the map follows."],
];

export function Landing({ notice }: { notice?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<AuthMode | null>(notice ? "signin" : null);
  const [signedIn, setSignedIn] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const example = estimate("mid-range", 2, 0);

  const open = (next: AuthMode) => { setMode(next); dialog.current?.showModal(); };
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => { if (notice) dialog.current?.showModal(); }, [notice]);
  // The product page is designed light only: lift the app's dark theme while it is shown and put it back after.
  useEffect(() => {
    if (signedIn) return;
    const root = document.documentElement;
    const dark = root.classList.contains("dark");
    root.classList.remove("dark");
    return () => { if (dark) root.classList.add("dark"); };
  }, [signedIn]);

  if (signedIn) return <AuthGate fresh />;

  const cta = "inline-flex items-center justify-center rounded-full bg-teal-800 px-6 py-3.5 text-[15px] font-semibold text-white shadow-[0_10px_30px_-10px_rgba(17,94,89,0.8)] transition hover:bg-teal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/30";

  return <div className="min-h-dvh bg-mist font-brand text-ink [color-scheme:light]">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">Skip to content</a>

    <header className={`sticky top-0 z-30 transition-colors ${scrolled ? "bg-mist/85 shadow-[0_1px_0_rgba(11,43,48,0.08)] backdrop-blur-md" : ""}`}>
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-8 sm:py-4" aria-label="Main">
        <a href="#top" aria-label="Trip Planner home" className="rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/25"><Logo collapse /></a>
        <div className="flex items-center gap-1 sm:gap-2">
          <a href="#how" className="hidden rounded-full px-3 py-2 text-[15px] text-ink/70 hover:text-ink md:block">How it works</a>
          <a href="#budget" className="hidden rounded-full px-3 py-2 text-[15px] text-ink/70 hover:text-ink md:block">Budgets</a>
          <a href="#faq" className="hidden rounded-full px-3 py-2 text-[15px] text-ink/70 hover:text-ink md:block">Questions</a>
          <button type="button" onClick={() => open("signin")} className="rounded-full px-3 py-2 text-sm font-medium whitespace-nowrap text-ink hover:bg-ink/5 sm:px-4 sm:text-[15px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/25">Sign in</button>
          <button type="button" onClick={() => open("signup")} className="rounded-full bg-ink px-3.5 py-2 text-sm font-semibold whitespace-nowrap text-white sm:px-4 sm:text-[15px] transition hover:bg-teal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/30">Start planning</button>
        </div>
      </nav>
    </header>

    <main id="main">
      {/* Hero: the product, working */}
      <section id="top" className="mx-auto grid max-w-7xl gap-10 px-5 pt-8 pb-20 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12 lg:pt-12 lg:pb-28">
        <div className="max-w-xl">
          <h1 className="text-[clamp(2.9rem,6.4vw,5.4rem)] leading-[0.94] font-semibold tracking-[-0.045em] text-balance">
            Describe the trip. Get the whole route.
          </h1>
          <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ink/75 sm:text-xl">
            One message becomes a day-by-day plan with every stop on a map, the roads between them, stays at your budget and an estimated total. Then change anything by asking.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-3">
            <button type="button" onClick={() => open("signup")} className={cta}>Plan your first trip</button>
            <button type="button" onClick={() => open("signin")} className="text-[15px] font-medium text-ink/80 underline decoration-ink/25 underline-offset-[6px] hover:decoration-ink">I already have an account</button>
          </div>
          <p className="mt-6 text-sm text-ink/55">Free to use. No card needed.</p>
        </div>
        <div className="relative h-[460px] overflow-hidden rounded-[32px] shadow-[0_50px_120px_-40px_rgba(11,43,48,0.7)] ring-1 ring-ink/10 sm:h-[540px] lg:h-[620px]">
          <HeroDemo />
        </div>
      </section>

      {/* What a plan looks like */}
      <section className="bg-white py-20 sm:py-28" aria-labelledby="plan-heading">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
          <article className="rounded-[28px] bg-mist p-6 sm:p-10" aria-label="Example plan">
            <h3 className="text-2xl font-semibold tracking-tight sm:text-[1.7rem]">7 days in Kerala: backwaters, tea hills and cliffs</h3>
            <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-ink/75">Start slow on the Alappuzha canals, climb to Munnar for three cool days in the tea country, finish on the Varkala cliffs, and drive to Kochi for your flight.</p>
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[30rem] text-left text-[15px]">
                <thead><tr className="border-b border-ink/15 text-sm text-ink/60"><th className="py-2 pr-4 font-medium">Days</th><th className="py-2 pr-4 font-medium">Base</th><th className="py-2 font-medium">Main focus</th></tr></thead>
                <tbody>{PLAN_ROWS.map(([days, base, focus]) => (
                  <tr key={base} className="border-b border-ink/10 last:border-0"><td className="py-3 pr-4 whitespace-nowrap tabular-nums">{days}</td><td className="py-3 pr-4 font-semibold">{base}</td><td className="py-3 text-ink/80">{focus}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <h4 className="mt-8 text-[15px] font-semibold">Day 3: into the hills</h4>
            <ol className="mt-3 space-y-3">{SCHEDULE.map(([time, what, detail]) => (
              <li key={time} className="grid grid-cols-[3.5rem_1fr] gap-3 text-[15px]">
                <time className="pt-px font-semibold tabular-nums text-teal-800">{time}</time>
                <span><span className="font-semibold">{what}.</span> <span className="text-ink/70">{detail}</span></span>
              </li>
            ))}</ol>
            <p className="mt-8 flex flex-wrap items-baseline justify-between gap-2 border-t border-ink/15 pt-5">
              <span className="font-semibold">Estimated trip total for two, mid-range</span>
              <span className="text-xl font-semibold tabular-nums">{inr.format(example.total[0])} to {inr.format(example.total[1])}</span>
            </p>
          </article>
          <div className="lg:pt-6">
            <h2 id="plan-heading" className="text-[clamp(2.1rem,4vw,3.4rem)] leading-[1] font-semibold tracking-[-0.035em] text-balance">A plan you could actually follow</h2>
            <p className="mt-5 max-w-[32rem] text-lg leading-relaxed text-ink/75">Not a list of famous places. A route in a sensible order, with the time it takes to get between them and what it costs.</p>
            <dl className="mt-10 space-y-7">
              {[["Route first", "Which towns to base yourself in, for how many days, and the order that wastes the least time on the road."],
                ["Stays for your budget", "Two places to stay at each stop, at the price level you picked."],
                ["Times and prices", "A daily schedule with entry fees, meal costs and a total, so there are no surprises."],
                ["Questions back", "Each plan ends by asking what to change, so the next version fits you better."]].map(([title, text]) => (
                <div key={title} className="border-l-2 border-teal-700/60 pl-5">
                  <dt className="text-lg font-semibold">{title}</dt>
                  <dd className="mt-1 text-[15px] leading-relaxed text-ink/70">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* Budgets */}
      <section id="budget" className="scroll-mt-20 py-20 sm:py-28" aria-labelledby="budget-heading">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <h2 id="budget-heading" className="text-[clamp(2.1rem,4vw,3.4rem)] leading-[1] font-semibold tracking-[-0.035em] text-balance">Same trip, priced for how you travel</h2>
            <p className="mt-5 text-lg leading-relaxed text-ink/75">Tell it your budget and who&apos;s coming once. Rooms, stays and the total follow. Try it on the Kerala trip.</p>
          </div>
          <div className="mt-12"><Estimator /></div>
          <p className="mt-4 text-sm text-ink/55">An example estimate. The planner prices your own dates and choices from current information.</p>
        </div>
      </section>

      {/* How it works: a real sequence */}
      <section id="how" className="scroll-mt-20 bg-ink py-20 text-white sm:py-28" aria-labelledby="how-heading">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <h2 id="how-heading" className="max-w-2xl text-[clamp(2.1rem,4vw,3.4rem)] leading-[1] font-semibold tracking-[-0.035em] text-balance">From an idea to a route in under a minute</h2>
          <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="relative">
                <span className="flex size-11 items-center justify-center rounded-full text-lg font-semibold text-ink" style={{ background: ["#3b82f6", "#22c55e", "#f5b83d"][i] }} aria-hidden>{i + 1}</span>
                {i < STEPS.length - 1 && <span className="absolute top-[22px] left-14 hidden h-0.5 w-[calc(100%-3rem)] bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.35)_0_8px,transparent_8px_14px)] md:block" aria-hidden />}
                <h3 className="mt-6 text-xl font-semibold">{title}</h3>
                <p className="mt-2 max-w-[34ch] text-[15px] leading-relaxed text-white/70">{text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-14 flex flex-wrap gap-2" aria-label="Examples of follow-up requests">
            {["Make it more budget-friendly", "Add one more day", "Slow the pace down", "Upgrade to luxury stays", "Suggest a different route order"].map((text) => (
              <span key={text} className="rounded-full px-4 py-2 text-sm text-white/85 ring-1 ring-white/20">{text}</span>
            ))}
          </div>
        </div>
      </section>

      {/* What it won't do */}
      <section className="py-20 sm:py-28" aria-labelledby="trust-heading">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <h2 id="trust-heading" className="text-[clamp(2.1rem,4vw,3.4rem)] leading-[1] font-semibold tracking-[-0.035em] text-balance">Straight with you about what it knows</h2>
          <dl className="grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {PROMISES.map(([title, text]) => (
              <div key={title} className="border-t border-ink/15 pt-5">
                <dt className="text-lg font-semibold">{title}</dt>
                <dd className="mt-2 text-[15px] leading-relaxed text-ink/70">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 bg-white py-20 sm:py-28" aria-labelledby="faq-heading">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <h2 id="faq-heading" className="text-[clamp(2.1rem,4vw,3.4rem)] leading-[1] font-semibold tracking-[-0.035em]">Questions</h2>
          <div className="divide-y divide-ink/10 border-y border-ink/10">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-lg text-lg font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/25 [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mist text-xl leading-none transition group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-ink/70">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Closing call to action */}
      <section className="relative overflow-hidden bg-ink py-24 text-white sm:py-32">
        <svg viewBox="0 0 1200 300" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full opacity-40" aria-hidden>
          <path d="M-20 250 C 200 120, 320 280, 520 170 S 860 40, 1000 120 S 1180 60, 1240 30" fill="none" stroke="#5eead4" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" />
          <circle cx="520" cy="170" r="6" fill="#22c55e" /><circle cx="1000" cy="120" r="6" fill="#f5b83d" />
        </svg>
        <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
          <h2 className="max-w-3xl text-[clamp(2.4rem,5.5vw,4.6rem)] leading-[0.98] font-semibold tracking-[-0.04em] text-balance">Where are you going next?</h2>
          <p className="mt-5 max-w-xl text-lg text-white/75">Tell the planner in a sentence. You&apos;ll have a route, stays and a budget before your tea goes cold.</p>
          <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-3">
            <button type="button" onClick={() => open("signup")} className="inline-flex items-center justify-center rounded-full bg-white px-6 py-3.5 text-[15px] font-semibold text-ink transition hover:bg-mist focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40">Plan your first trip</button>
            <button type="button" onClick={() => open("signin")} className="text-[15px] font-medium text-white/85 underline decoration-white/30 underline-offset-[6px] hover:decoration-white">Sign in</button>
          </div>
        </div>
      </section>
    </main>

    <footer className="bg-ink text-white/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 border-t border-white/10 px-5 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>© {new Date().getFullYear()} Trip Planner. Plans are AI-generated estimates; check details before you book.</p>
        <p>Maps © <a className="underline underline-offset-4 hover:text-white" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, <a className="underline underline-offset-4 hover:text-white" href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a></p>
      </div>
    </footer>

    <dialog ref={dialog} aria-label={mode === "signup" ? "Create your account" : "Sign in"} onClose={() => setMode(null)}
      onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
      className="auth-dialog m-auto [color-scheme:light] w-[min(26rem,calc(100%-2rem))] rounded-[28px] bg-white p-0 text-ink shadow-2xl">
      {mode && <div className="relative p-7 sm:p-8">
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="absolute top-4 right-4 grid size-9 place-items-center rounded-full text-ink/60 hover:bg-mist hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/25"><X className="size-5" /></button>
        <div className="mb-6"><Logo /></div>
        {notice && <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{notice}</p>}
        {/* A fresh form per mode, so switching from "Start planning" to "Sign in" resets it. */}
        <AuthForm key={mode} session={null} initialMode={mode} forceLight onAuthenticated={() => setSignedIn(true)} />
      </div>}
    </dialog>
  </div>;
}
