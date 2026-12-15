"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { CloudSun, ListChecks, Menu, Mountain, Sparkles, X } from "lucide-react";
import { AuthForm, type AuthMode } from "@/components/AuthForm";
import { saveDraft } from "@/lib/preferences";
import { BRAND, WayfoldLogo } from "@/components/brand/Wayfold";
import { HeroDemo } from "./HeroDemo";
import { HeroVideo, SLIDES } from "./HeroVideo";
import { Personalize } from "./Personalize";
import { WorkStory } from "./WorkStory";
import { IDEAS } from "./sample";

// Loaded on demand: the app takes over in place once someone signs in.
const AuthGate = dynamic(() => import("@/components/AuthGate").then((m) => m.AuthGate));

const WRAP = "mx-auto w-full max-w-[90rem] px-5 sm:px-8 lg:px-16";
const PANEL_WRAP = "mx-auto w-full max-w-[90rem] px-2.5 sm:px-4 lg:px-6";
const PANEL = "rounded-[1.75rem] px-6 py-16 sm:rounded-[var(--radius-section)] sm:px-12 sm:py-24 lg:px-16 lg:py-28";
const H2 = "text-[clamp(2.5rem,5vw,4.5rem)] leading-[0.98] font-medium tracking-[-0.035em] text-balance";
const PRIMARY = "inline-flex items-center justify-center rounded-full bg-ink px-6 py-3.5 text-[15px] font-medium text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink/25";
const NAV_FOCUS = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-current/30";
const FOCUS = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink/20";

const NAV = [["How it works", "#how"], ["Your style", "#personal"], ["Trip ideas", "#ideas"], ["Questions", "#faq"]] as const;

function Logo({ collapse = false, light = false }: { collapse?: boolean; light?: boolean }) {
  return <WayfoldLogo collapse={collapse} className={light ? "text-white" : "text-ink"} />;
}

const AHEAD = [
  { Icon: Mountain, title: "Hill roads ahead", text: "Alappuzha to Munnar is 240 km, about 3 hr 30 min without traffic. Ghat roads can take 1.5 to 2 times longer, so the plan leaves early." },
  { Icon: CloudSun, title: "Weather for your dates", text: "When your trip starts within five days, it checks the forecast and plans walks and boat rides around the rain." },
  { Icon: ListChecks, title: "What it assumed", text: "No dates set, two adults sharing a room, mid-range stays. Every plan lists its assumptions so you can correct them." },
];

const FEATURES = [
  {
    title: "Map the route", text: "Every stop on a map, with the real road between them and how long each drive takes.",
    vignette: <svg viewBox="0 0 240 150" className="h-full w-full" aria-hidden>
      <path d="M30 120 C 70 60, 100 110, 130 70 S 190 40, 215 30" fill="none" stroke="#141414" strokeOpacity=".15" strokeWidth="10" strokeLinecap="round" />
      <path d="M30 120 C 70 60, 100 110, 130 70" fill="none" stroke="#22c55e" strokeWidth="4" strokeLinecap="round" />
      <path d="M130 70 S 190 40, 215 30" fill="none" stroke="#06b6d4" strokeWidth="4" strokeLinecap="round" />
      <circle cx="30" cy="120" r="7" fill="#3b82f6" stroke="#fff" strokeWidth="3" /><circle cx="130" cy="70" r="7" fill="#22c55e" stroke="#fff" strokeWidth="3" /><circle cx="215" cy="30" r="7" fill="#06b6d4" stroke="#fff" strokeWidth="3" />
      <rect x="62" y="70" width="70" height="22" rx="11" fill="#22c55e" /><text x="97" y="85" textAnchor="middle" fontSize="11" fontWeight="600" fill="#fff">2 hr 18 min</text>
    </svg>,
  },
  {
    title: "Stay at your budget", text: "Two places to stay at each stop, matched to the price level you chose.",
    vignette: <div className="flex h-full flex-col justify-center gap-2 p-5 text-left">
      {[["Lake resort with a pool", "₹4,500 to ₹7,000"], ["Canal-side homestay", "₹1,500 to ₹2,500"]].map(([name, price]) => (
        <div key={name} className="rounded-xl bg-white px-3.5 py-2.5 shadow-sm"><p className="text-sm font-medium">{name}</p><p className="text-xs text-muted">{price} a night</p></div>
      ))}
    </div>,
  },
  {
    title: "Fill every day", text: "Times, meals and entry fees for each day, at the pace you like.",
    vignette: <ol className="flex h-full flex-col justify-center gap-2.5 p-5 text-left text-sm">
      {[["07:30", "Tea estate walk"], ["10:00", "Eravikulam National Park"], ["13:00", "Lunch in town"]].map(([time, what]) => (
        <li key={time} className="flex gap-3"><span className="font-medium tabular-nums">{time}</span><span className="text-muted">{what}</span></li>
      ))}
    </ol>,
  },
  {
    title: "Change it by asking", text: "Cheaper, slower, one more day or a different order. The plan and the map update together.",
    vignette: <div className="flex h-full flex-wrap content-center justify-center gap-2 p-5">
      {["Make it cheaper", "Add one more day", "Slow it down"].map((chip, i) => (
        <span key={chip} className={`rounded-full px-3 py-1.5 text-xs font-medium ${i === 1 ? "bg-ink text-white" : "bg-white text-ink shadow-sm"}`}>{chip}</span>
      ))}
    </div>,
  },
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
  ["Do my choices on this page carry over?", "Yes. The budget, pace, interests and travellers you set here become your trip options in the planner, and you can change them there at any time."],
];

const IDEA_TONES = { navy: "bg-navy text-white", olive: "bg-olive text-white", sand: "bg-sand text-ink ring-1 ring-ink/10", sage: "bg-sage text-ink" } as const;

export function Landing({ notice }: { notice?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<AuthMode | null>(notice ? "signin" : null);
  const [signedIn, setSignedIn] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const open = (next: AuthMode) => { menu.current?.close(); setMode(next); dialog.current?.showModal(); };
  const planIdea = (prompt: string) => { saveDraft(prompt); open("signup"); };

  useEffect(() => {
    // The nav floats over the hero footage and turns solid once the page scrolls past it.
    const onScroll = () => setScrolled(window.scrollY > (document.getElementById("top")?.offsetHeight ?? 0) - 72);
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

  return <div className="min-h-dvh bg-page font-brand text-ink [color-scheme:light]">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">Skip to content</a>

    <header className={`fixed inset-x-0 top-0 z-30 transition-[background-color,box-shadow,color] duration-300 ${scrolled ? "bg-page/90 text-ink shadow-[0_1px_0_rgba(20,20,20,0.08)] backdrop-blur-md" : "text-white"}`}>
      <nav className={`${WRAP} flex items-center justify-between gap-3 py-3.5 sm:py-4`} aria-label="Main">
        <a href="#top" aria-label={`${BRAND} home`} className={`rounded-lg ${NAV_FOCUS}`}><Logo collapse light={!scrolled} /></a>
        <ul className="hidden items-center gap-1 lg:flex">
          {NAV.map(([label, href]) => <li key={href}><a href={href} className={`rounded-full px-3.5 py-2 text-[15px] opacity-80 transition hover:opacity-100 ${NAV_FOCUS}`}>{label}</a></li>)}
        </ul>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button type="button" onClick={() => open("signin")} className={`hidden rounded-full px-4 py-2 text-[15px] font-medium hover:bg-current/10 sm:block ${NAV_FOCUS}`}>Sign in</button>
          <button type="button" onClick={() => open("signup")} className={`rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition sm:text-[15px] ${scrolled ? "bg-ink text-white hover:bg-black" : "bg-white text-ink hover:bg-white/85"} ${NAV_FOCUS}`}>Start planning</button>
          <button type="button" aria-label="Open menu" aria-haspopup="dialog" onClick={() => menu.current?.showModal()} className={`grid size-10 place-items-center rounded-full hover:bg-current/10 lg:hidden ${NAV_FOCUS}`}><Menu className="size-5" /></button>
        </div>
      </nav>
    </header>

    <dialog ref={menu} aria-label="Menu" onClick={(e) => { if (e.target === menu.current) menu.current?.close(); }}
      className="auth-dialog m-0 ml-auto h-dvh max-h-none w-[min(22rem,100%)] bg-page p-0 text-ink [color-scheme:light]">
      <div className="flex h-full flex-col p-6">
        <div className="flex items-center justify-between"><Logo /><button type="button" aria-label="Close menu" onClick={() => menu.current?.close()} className={`grid size-10 place-items-center rounded-full hover:bg-ink/5 ${FOCUS}`}><X className="size-5" /></button></div>
        <ul className="mt-10 space-y-1">
          {NAV.map(([label, href]) => <li key={href}><a href={href} onClick={() => menu.current?.close()} className={`block rounded-2xl px-3 py-3 text-2xl font-medium tracking-tight hover:bg-sand ${FOCUS}`}>{label}</a></li>)}
        </ul>
        <div className="mt-auto grid gap-2">
          <button type="button" onClick={() => open("signup")} className={PRIMARY}>Start planning</button>
          <button type="button" onClick={() => open("signin")} className={`rounded-full px-6 py-3.5 text-[15px] font-medium ring-1 ring-ink/20 ${FOCUS}`}>Sign in</button>
        </div>
      </div>
    </dialog>

    <main id="main">
      {/* Promise, over footage of the places the sample trips go to */}
      <section id="top" aria-labelledby="hero-heading">
        <HeroVideo onPlan={planIdea}>
          <h1 id="hero-heading" className="max-w-[15ch] text-[clamp(3.1rem,9vw,8rem)] leading-[0.92] font-medium tracking-[-0.05em] text-balance [text-shadow:0_2px_30px_rgba(0,0,0,0.25)]">
            Your whole trip, from one message.
          </h1>
          <div className="mt-8 flex flex-col gap-7 sm:mt-10 lg:flex-row lg:items-end lg:justify-between">
            <p className="max-w-[44ch] text-lg leading-relaxed text-white/90 sm:text-xl">
              Tell it where you want to go. It plans the route, the stays and every day, shows the whole trip on a map and prices it for your budget.
            </p>
            <div className="flex flex-col items-start gap-3 lg:items-end">
              <button type="button" onClick={() => open("signup")} className="inline-flex items-center justify-center rounded-full bg-white px-8 py-4 text-base font-medium text-ink transition hover:bg-white/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60">Plan your first trip</button>
              <p className="text-sm text-white/80">Free account. No card needed.</p>
            </div>
          </div>
        </HeroVideo>
      </section>

      {/* The product itself */}
      <section className={`${WRAP} pt-24 sm:pt-32`} aria-labelledby="demo-heading">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <h2 id="demo-heading" className={`${H2} max-w-[16ch]`}>One message in, a whole trip out.</h2>
          <p className="max-w-[42ch] text-lg leading-relaxed text-muted">A real plan for Kerala, drawn as it comes together: the route, the drive times, where to stay and what it costs.</p>
        </div>
      </section>
      <div className="relative mt-10 h-[520px] overflow-hidden sm:mt-14 sm:h-[640px] lg:h-[min(85vh,820px)]">
        <HeroDemo />
      </div>

      {/* Personal relevance */}
      <section id="personal" className={`${PANEL_WRAP} mt-24 scroll-mt-24 sm:mt-32`} aria-labelledby="personal-heading">
        <div className={`${PANEL} bg-navy text-white`}><Personalize /></div>
      </section>

      {/* Work performed */}
      <section id="how" className={`${WRAP} scroll-mt-24 py-24 sm:py-32`} aria-labelledby="how-heading">
        <h2 id="how-heading" className={`${H2} max-w-[16ch]`}>Does the planning work for you</h2>
        <p className="mt-5 max-w-[50ch] text-lg leading-relaxed text-muted">Not a list of famous places. A plan you could follow tomorrow, with the travel time and the cost of every part.</p>
        <div className="mt-12"><WorkStory /></div>
      </section>

      {/* Proactive value */}
      <section className={PANEL_WRAP} aria-labelledby="ahead-heading">
        <div className={`${PANEL} grid gap-12 bg-olive text-white lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16`}>
          <div>
            <h2 id="ahead-heading" className={`${H2} max-w-[13ch]`}>Flags what could catch you out</h2>
            <p className="mt-5 max-w-[44ch] text-lg leading-relaxed text-white/75">Slow mountain roads, rain on the day you planned a boat ride, a guess it had to make. You hear about it in the plan, not on the trip.</p>
            <div className="mt-10 flex max-w-md gap-3 rounded-[1.5rem] bg-white p-4 text-ink">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sage" aria-hidden><Sparkles className="size-4" /></span>
              <p className="text-[15px] leading-relaxed">Leave Alappuzha by 8 so you reach Munnar for lunch. The last hour is a slow climb through the tea estates.</p>
            </div>
          </div>
          <ul className="space-y-3 self-center">
            {AHEAD.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-4 rounded-[1.5rem] bg-white/[0.07] p-5 ring-1 ring-white/15 sm:p-6">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sage text-ink" aria-hidden><Icon className="size-5" /></span>
                <div><h3 className="text-lg font-medium">{title}</h3><p className="mt-1 text-[15px] leading-relaxed text-white/75">{text}</p></div>
              </li>
            ))}
            <li className="px-2 pt-1 text-sm text-white/55">From the example Kerala plan.</li>
          </ul>
        </div>
      </section>

      {/* Breadth */}
      <section id="features" className={`${WRAP} py-24 sm:py-32`} aria-labelledby="features-heading">
        <h2 id="features-heading" className={`${H2} max-w-[18ch]`}>Everything a trip needs, in one conversation</h2>
        <ul className="mt-14 grid gap-x-6 gap-y-12 sm:grid-cols-2 xl:grid-cols-4">
          {FEATURES.map(({ title, text, vignette }) => (
            <li key={title}>
              <div className="aspect-[8/5] overflow-hidden rounded-[1.5rem] bg-sand">{vignette}</div>
              <h3 className="mt-5 text-xl font-medium tracking-tight">{title}</h3>
              <p className="mt-1.5 max-w-[34ch] text-[15px] leading-relaxed text-muted">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Ideas to start from */}
      <section id="ideas" className={`${WRAP} scroll-mt-24 pb-24 sm:pb-32`} aria-labelledby="ideas-heading">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <h2 id="ideas-heading" className={`${H2} max-w-[14ch]`}>Start from an idea</h2>
          <p className="max-w-[42ch] text-lg leading-relaxed text-muted">Pick one and it waits in the planner after you sign up. Change any word before you send it.</p>
        </div>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {IDEAS.map((idea) => (
            <li key={idea.title}>
              <button type="button" onClick={() => planIdea(idea.prompt)}
                className={`group flex h-full min-h-[18rem] w-full flex-col rounded-[1.5rem] p-6 text-left transition hover:-translate-y-0.5 ${FOCUS} ${IDEA_TONES[idea.tone]}`}>
                <span className="text-sm opacity-70">{idea.days}</span>
                <span className="mt-1 text-3xl font-medium tracking-[-0.03em]">{idea.title}</span>
                <span className="mt-4 text-[15px] leading-relaxed opacity-85">&ldquo;{idea.prompt}&rdquo;</span>
                <span className="mt-auto pt-6 text-[15px] font-medium underline decoration-current/30 underline-offset-4 group-hover:decoration-current">Plan this trip</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* Trust */}
      <section className={`${WRAP} border-t border-ink/10 py-24 sm:py-32`} aria-labelledby="trust-heading">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <h2 id="trust-heading" className={`${H2} max-w-[12ch]`}>Straight with you</h2>
          <dl className="grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {PROMISES.map(([title, text]) => (
              <div key={title} className="border-t border-ink/15 pt-5">
                <dt className="text-lg font-medium">{title}</dt>
                <dd className="mt-2 text-[15px] leading-relaxed text-muted">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Questions */}
      <section id="faq" className={`${WRAP} scroll-mt-24 pb-24 sm:pb-32`} aria-labelledby="faq-heading">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <h2 id="faq-heading" className={H2}>Questions</h2>
          <div className="divide-y divide-ink/10 border-y border-ink/10">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-6 rounded-lg text-lg font-medium ${FOCUS} [&::-webkit-details-marker]:hidden`}>
                  {q}
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sand text-xl leading-none transition group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Conversion */}
      <section className={PANEL_WRAP} aria-labelledby="cta-heading">
        <div className={`${PANEL} relative overflow-hidden bg-navy text-white`}>
          <svg viewBox="0 0 1200 300" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full opacity-30" aria-hidden>
            <path d="M-20 250 C 200 120, 320 280, 520 170 S 860 40, 1000 120 S 1180 60, 1240 30" fill="none" stroke="#b8c78a" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" />
          </svg>
          <div className="relative">
            <h2 id="cta-heading" className="max-w-[12ch] text-[clamp(3rem,7vw,6.5rem)] leading-[0.95] font-medium tracking-[-0.045em]">Where to next?</h2>
            <p className="mt-6 max-w-[44ch] text-lg leading-relaxed text-white/75">Create a free account, describe the trip in a sentence, and get a route, stays and a budget in about a minute.</p>
            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
              <button type="button" onClick={() => open("signup")} className="inline-flex items-center justify-center rounded-full bg-white px-8 py-4 text-base font-medium text-ink transition hover:bg-sand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40">Plan your first trip</button>
              <button type="button" onClick={() => open("signin")} className="text-[15px] font-medium text-white/85 underline decoration-white/30 underline-offset-[6px] hover:decoration-white">I already have an account</button>
            </div>
          </div>
        </div>
      </section>
    </main>

    <footer className={`${WRAP} py-16 text-[15px]`}>
      <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.4fr]">
        <div><Logo /><p className="mt-4 max-w-[34ch] text-muted">Plans a whole trip from one message: the route, the stays, every day and the cost.</p></div>
        <nav aria-label="Product">
          <h2 className="font-medium">Product</h2>
          <ul className="mt-3 space-y-2 text-muted">{NAV.map(([label, href]) => <li key={href}><a href={href} className="hover:text-ink">{label}</a></li>)}</ul>
        </nav>
        <div>
          <h2 className="font-medium">Account</h2>
          <ul className="mt-3 space-y-2 text-muted">
            <li><button type="button" onClick={() => open("signup")} className="hover:text-ink">Create an account</button></li>
            <li><button type="button" onClick={() => open("signin")} className="hover:text-ink">Sign in</button></li>
          </ul>
        </div>
        <div>
          <h2 className="font-medium">Credits</h2>
          <p className="mt-3 text-muted">Map data © <a className="underline underline-offset-4 hover:text-ink" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, served by <a className="underline underline-offset-4 hover:text-ink" href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>.</p>
          <p className="mt-3 text-muted">Footage by {SLIDES.map((s, i) => <span key={s.key}>{i > 0 && (i === SLIDES.length - 1 ? " and " : ", ")}<a className="underline underline-offset-4 hover:text-ink" href={s.source} target="_blank" rel="noreferrer">{s.credit}</a></span>)} on Pexels.</p>
        </div>
      </div>
      <p className="mt-14 border-t border-ink/10 pt-6 text-sm text-muted">© {new Date().getFullYear()} {BRAND}. Plans are AI-generated estimates; check details before you book.</p>
    </footer>

    <dialog ref={dialog} aria-label={mode === "signup" ? "Create your account" : "Sign in"} onClose={() => setMode(null)}
      onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
      className="auth-dialog m-auto w-[min(26rem,calc(100%-2rem))] rounded-[1.75rem] bg-white p-0 text-ink shadow-2xl [color-scheme:light]">
      {mode && <div className="relative p-7 sm:p-8">
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className={`absolute top-4 right-4 grid size-9 place-items-center rounded-full text-ink/60 hover:bg-sand hover:text-ink ${FOCUS}`}><X className="size-5" /></button>
        <div className="mb-6"><Logo /></div>
        {notice && <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{notice}</p>}
        {/* A fresh form per mode, so switching from "Start planning" to "Sign in" resets it. */}
        <AuthForm key={mode} session={null} initialMode={mode} forceLight onAuthenticated={() => setSignedIn(true)} />
      </div>}
    </dialog>
  </div>;
}
