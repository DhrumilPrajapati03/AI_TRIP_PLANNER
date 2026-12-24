"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Map as MapIcon, Menu, MessageSquare, Wand2, X } from "lucide-react";
import { deleteConversation, watchProgress, listConversations, loadMessages, loadPending, sendQuery, type Conversation, type Message, type QueryRequest } from "@/lib/api";
import { authClient } from "@/lib/auth/client";
import { splitAttachments } from "@/lib/attachments";
import { keepMaps, parseAgents, parseKept, parseSaved, placeId, type KeptMap } from "@/lib/library";
import { saveDraft, toRequest, usePreferences } from "@/lib/preferences";
import { parseProfile, profileRequest } from "@/lib/profile";
import { useStored } from "@/lib/stored";
import { useTheme } from "@/lib/theme";
import { latestTripMap, parseTripMap, tripFacts, tripTitle, type TripPlace } from "@/lib/tripMap";
import { BrandLogo } from "./brand/Logo";
import { ChatMessage, ThinkingMessage } from "./ChatMessage";
import { Composer } from "./Composer";
import { MapPanel } from "./map/MapPanel";
import { Onboarding, type OnboardingResult } from "./Onboarding";
import { SECTIONS, Sidebar, type View } from "./Sidebar";
import { TripOptions } from "./TripOptions";
import { AgentsView, ExploreView, HomeView, SavedView, TripsView, type Trip } from "./views";

const NO_MESSAGES: Message[] = [];
// One-tap refinements after a plan, the follow-ups people most often ask for.
const REFINEMENTS = ["Make it more budget-friendly", "Upgrade to luxury stays", "Add one more day", "Slow the pace down", "Suggest a different route order"];
const parseFlag = (raw: unknown) => raw === true;

/** The section and open trip live in the address, so Back, Forward and reload work. */
function readAddress(): { view: View; trip: string | null } {
  const params = new URLSearchParams(window.location.search);
  const trip = params.get("trip");
  if (trip && /^[0-9a-f-]{36}$/i.test(trip)) return { view: "chat", trip };
  return { view: SECTIONS.find((s) => s.view === params.get("view"))?.view ?? "home", trip: null };
}

export function TripPlanner({ userId, email, accountName }: { userId: string; email: string; accountName: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [error, setError] = useState("");
  const [initializing, setInitializing] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [view, setView] = useState<View>(() => { const at = readAddress(); return at.view === "chat" ? "home" : at.view; });
  const [pane, setPane] = useState<"chat" | "map">("chat");
  // The map stays closed until the user asks for a trip, then opens with a reveal animation.
  const [mapOpen, setMapOpen] = useState(false);
  const [focusPlace, setFocusPlace] = useState<{ index: number; key: number } | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftKey, setDraftKey] = useState(0);
  const [preferences, setPreferences] = usePreferences();
  const [profile, setProfile] = useStored(userId, "profile", parseProfile);
  const [saved, setSaved] = useStored(userId, "saved", parseSaved);
  const [kept, setKept] = useStored(userId, "maps", parseKept);
  const [ownAgents, setOwnAgents] = useStored(userId, "agents", parseAgents);
  const [slim, setSlim] = useStored(userId, "slim-sidebar", parseFlag);
  const { theme, setTheme } = useTheme();
  const attempts = useRef(new Map<string, QueryRequest>());
  const busy = useRef(false);
  const loadVersion = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const active = conversations.find((c) => c.id === activeId);
  const activeMessages = (activeId && messages[activeId]) || NO_MESSAGES;
  const tripMap = useMemo(() => latestTripMap(activeMessages), [activeMessages]);
  const mapMessage = activeMessages.findLast((m) => m.role === "assistant" && !m.error && parseTripMap(m.trip_map));
  const isPending = pendingId !== null && activeId === pendingId;
  const savedIds = useMemo(() => new Set(saved.map((p) => p.id)), [saved]);
  const trips: Trip[] = useMemo(() => [...conversations].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .map((conversation) => ({ conversation, map: kept.find((k) => k.conversation === conversation.id && k.map.stops.length)?.map ?? null })), [conversations, kept]);

  const go = (next: View, trip: string | null = null) => {
    setView(next); setSidebarOpen(false);
    const address = trip ? `/?trip=${trip}` : next === "home" || next === "chat" ? "/" : `/?view=${next}`;
    if (address !== window.location.pathname + window.location.search) window.history.pushState(null, "", address);
    scroller.current?.scrollTo({ top: 0 });
  };

  useEffect(() => {
    let alive = true;
    // The prototype's unauthenticated browser cache is never read or imported.
    listConversations().then((rows) => {
      if (!alive) return;
      setConversations(rows);
      const { trip } = readAddress();
      if (trip && rows.some((c) => c.id === trip)) void select(trip);
    })
      .catch((e) => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setInitializing(false); });
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const follow = useRef<() => void>(() => {});
  useEffect(() => {
    follow.current = () => {
      const at = readAddress();
      if (at.trip && conversations.some((c) => c.id === at.trip)) void select(at.trip);
      else setView(at.view === "chat" ? "home" : at.view);
    };
  });
  useEffect(() => {
    const onBack = () => follow.current();
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  // A new answer is read from its start; a question or an error is shown at the end.
  useEffect(() => {
    const last = activeMessages.at(-1);
    if (last?.role === "assistant" && !last.error) document.getElementById(`message-${last.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    else bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeMessages, isPending]);

  const select = async (id: string) => {
    setActiveId(id); setError(""); setMapOpen(false); setPane("chat"); setFocusPlace(null); setShowOptions(false);
    go("chat", id);
    if (messages[id]) return;
    const version = ++loadVersion.current;
    setLoadingId(id);
    try {
      const [loaded, pending] = await Promise.all([loadMessages(id), loadPending(id)]);
      if (version !== loadVersion.current) return;
      const rows: Message[] = loaded.map((m) => m.role === "assistant" && !m.trip_map && m.request_id
        ? { ...m, trip_map: kept.find((k) => k.request === m.request_id)?.map } : m);
      remember(id, rows);
      if (pending) {
        attempts.current.set(id, { question: pending.question, thread_id: id, request_id: pending.id });
        rows.push({ id: `user-${pending.id}`, role: "user", content: pending.question });
        rows.push({ id: `error-${pending.id}`, role: "assistant", error: true,
          content: pending.status === "running" ? "This request may still be running. Retry to retrieve the saved answer, or wait for it to finish." : "This request did not finish. You can retry it." });
      }
      setMessages((old) => ({ ...old, [id]: rows }));
    } catch (e) { if (version === loadVersion.current) setError((e as Error).message); }
    finally { if (version === loadVersion.current) setLoadingId(null); }
  };

  const remember = (conversation: string, rows: Message[]) => {
    const found = rows.flatMap((m): KeptMap[] => {
      const map = m.role === "assistant" && m.request_id ? parseTripMap(m.trip_map) : null;
      return map ? [{ request: m.request_id!, conversation, map }] : [];
    });
    if (found.length) setKept((old) => keepMaps(old, found));
  };

  const send = async (text: string, retry = false, conversationId: string | null = activeId) => {
    if (busy.current || initializing || loadingId) return;
    busy.current = true;
    const id = conversationId ?? crypto.randomUUID();
    const body = retry ? attempts.current.get(id) : { question: text, thread_id: id, request_id: crypto.randomUUID(), preferences: toRequest(preferences, profileRequest(profile)) };
    if (!body) { busy.current = false; return; }
    attempts.current.set(id, body);
    setActiveId(id); setPendingId(id); setError(""); setMapOpen(true); setShowOptions(false); setFocusPlace(null);
    go("chat", id);
    ++loadVersion.current;
    if (!conversationId) setConversations((old) => [{ id, title: splitAttachments(text).text.slice(0, 48), updated_at: new Date().toISOString() }, ...old]);
    setMessages((old) => {
      const previous = old[id] ?? [];
      const keep = retry ? previous.slice(0, previous.findLastIndex((m) => m.role === "user")) : previous;
      return { ...old, [id]: [...keep, { id: `user-${body.request_id}`, role: "user", content: body.question }] };
    });
    setSteps([]);
    const stopProgress = watchProgress(body.request_id, setSteps);
    try {
      const result = await sendQuery(body);
      attempts.current.delete(id);
      const answer: Message = { id: `answer-${body.request_id}`, role: "assistant", content: result.answer, trip_map: result.trip_map, request_id: body.request_id };
      remember(id, [answer]);
      setMessages((old) => ({ ...old, [id]: [...(old[id] ?? []), answer] }));
    } catch (e) {
      setMessages((old) => ({ ...old, [id]: [...(old[id] ?? []), { id: `error-${body.request_id}`, role: "assistant", content: (e as Error).message, error: true }] }));
    } finally {
      try { setConversations(await listConversations()); } catch { /* preserve the visible result on a transient list failure */ }
      stopProgress(); setSteps([]);
      setPendingId(null); busy.current = false;
    }
  };

  const runAgent = async (prompt: string, conversationId: string | null) => {
    if (busy.current) { setError("Wait for the current request to finish before starting another."); return; }
    if (conversationId && !messages[conversationId]) await select(conversationId);
    await send(prompt, false, conversationId);
  };

  const remove = async (id: string) => {
    if (busy.current) { setError("Wait for the current request to finish before deleting a trip."); return; }
    try {
      await deleteConversation(id);
      setConversations((old) => old.filter((c) => c.id !== id));
      setMessages((old) => { const next = { ...old }; delete next[id]; return next; });
      setKept((old) => old.filter((k) => k.conversation !== id));
      attempts.current.delete(id);
      if (activeId === id) startNew();
    } catch (e) { setError((e as Error).message); }
  };

  const startNew = () => { ++loadVersion.current; setLoadingId(null); setActiveId(null); setError(""); setMapOpen(false); setPane("chat"); go("home"); };
  const openView = (next: View) => { if (next === "home") startNew(); else { setError(""); go(next); } };
  /** Put an idea in the message box, so dates and travellers can be set before it is sent. */
  const takeIdea = (prompt: string) => { saveDraft(prompt); setDraftKey((k) => k + 1); startNew(); };

  const signOut = async () => {
    setSigningOut(true);
    const { error } = await authClient.signOut();
    if (error) { setError("Could not sign out. Please try again."); setSigningOut(false); }
  };

  const finishProfile = ({ profile: next, preferences: options, idea }: OnboardingResult) => {
    setProfile(() => next); setPreferences(options); setEditingProfile(false);
    if (idea) takeIdea(idea);
  };

  const togglePlace = (place: TripPlace) => setSaved((old) => {
    const id = placeId(place);
    if (old.some((p) => p.id === id)) return old.filter((p) => p.id !== id);
    const { name, area, category, lat, lon } = place;
    return [{ id, name, area, category, lat, lon, savedAt: Date.now() }, ...old];
  });
  const showOnMap = (index: number) => { setMapOpen(true); setPane("map"); setFocusPlace({ index, key: Date.now() }); };

  const firstName = profile.name.trim() || accountName.trim().split(/\s+/)[0] || "";
  const isNew = !profile.done && !initializing && !error && conversations.length === 0;
  if (!profile.done && initializing) return <main className="grid min-h-dvh place-items-center text-soft" role="status">Loading your trips…</main>;
  if (isNew || editingProfile) return <Onboarding profile={{ ...profile, name: profile.name || firstName }} preferences={preferences} editing={editingProfile} onFinish={finishProfile} />;

  const sidebar = (overlay: boolean) => <Sidebar view={view} onView={openView} conversations={conversations} activeId={activeId} onSelect={(id) => void select(id)} onNew={startNew} onDelete={(id) => void remove(id)}
    name={firstName} email={email} theme={theme} onTheme={setTheme} onProfile={() => { setSidebarOpen(false); setEditingProfile(true); }} signingOut={signingOut} onSignOut={() => void signOut()}
    slim={!overlay && slim} onSlim={overlay ? undefined : () => setSlim((old) => !old)} />;
  const blocked = pendingId !== null || initializing || loadingId !== null;
  const facts = tripMap ? tripFacts(tripMap) : [];

  return (
    <div className="flex h-dvh bg-canvas text-fg">
      <aside className={`hidden shrink-0 border-r border-line md:block ${slim ? "w-[4.75rem]" : "w-64"}`}>{sidebar(false)}</aside>
      {sidebarOpen && <div className="fixed inset-0 z-40 md:hidden">
        <div className="absolute inset-0 bg-slate-950/50" onClick={() => setSidebarOpen(false)} />
        <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] shadow-xl" aria-label="Menu">
          {sidebar(true)}<button type="button" aria-label="Close menu" onClick={() => setSidebarOpen(false)} className="absolute top-5 right-3 rounded-md p-1.5"><X className="size-5" /></button>
        </aside>
      </div>}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className={`flex items-center gap-3 border-b border-line px-4 py-2.5 ${view === "chat" ? "" : "md:hidden"}`}>
          <button type="button" aria-label="Open menu" onClick={() => setSidebarOpen(true)} className="rounded-md p-1.5 md:hidden"><Menu className="size-5" /></button>
          {view === "chat" ? <>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{(tripMap && tripTitle(tripMap)) ?? active?.title ?? "New trip"}</p>
              {facts.length > 0 && <p className="truncate text-xs text-soft">{facts.join(", ")}</p>}
            </div>
            {!mapOpen && (tripMap || isPending) && (
              <button type="button" onClick={() => setMapOpen(true)} className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-on-accent transition hover:opacity-90">
                <MapIcon className="size-3.5" />Show map
              </button>
            )}
            {mapOpen && <div className="flex rounded-full bg-tint p-1 lg:hidden" role="group" aria-label="View">
              {([["chat", "Chat", MessageSquare], ["map", "Map", MapIcon]] as const).map(([value, label, Icon]) => (
                <button key={value} type="button" aria-pressed={pane === value} onClick={() => setPane(value)}
                  className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${pane === value ? "bg-panel text-fg shadow-sm" : "text-on-tint"}`}>
                  <Icon className="size-3.5" />{label}
                </button>
              ))}
            </div>}
          </> : <BrandLogo className="text-base" />}
        </header>
        {error && <div role="alert" className="bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}<button className="ml-3 underline" onClick={() => { if (activeId) { void select(activeId); } else { listConversations().then(setConversations).then(() => setError("")).catch((e) => setError(e.message)); } }}>Retry loading</button></div>}

        {view !== "chat" ? <main ref={scroller} className="min-h-0 flex-1 overflow-y-auto pb-24 md:pb-0">
          {view === "home" && <HomeView name={firstName} trips={trips} profileDone={profile.done} onProfile={() => setEditingProfile(true)} onOpen={(id) => void select(id)} onIdea={takeIdea} onView={openView}
            composer={<div className="glass rounded-[2rem] p-3">
              <div className="mb-2.5"><TripOptions value={preferences} onChange={setPreferences} disabled={blocked} /></div>
              <Composer key={draftKey} onSend={(text) => void send(text, false, null)} disabled={blocked} />
            </div>} />}
          {view === "trips" && <TripsView trips={trips} onOpen={(id) => void select(id)} onNew={startNew} />}
          {view === "explore" && <ExploreView onIdea={takeIdea} />}
          {view === "saved" && <SavedView places={saved} onRemove={(id) => setSaved((old) => old.filter((p) => p.id !== id))} onIdea={takeIdea} onExplore={() => openView("explore")} />}
          {view === "agents" && <AgentsView trips={trips} own={ownAgents} onOwn={setOwnAgents} onRun={(prompt, id) => void runAgent(prompt, id)} />}
        </main> : <div className="flex min-h-0 flex-1">
          <main className={`${mapOpen && pane === "map" ? "hidden lg:flex" : "flex"} min-w-0 flex-1 flex-col lg:flex-none lg:transition-[width] lg:duration-700 lg:ease-[cubic-bezier(0.22,1,0.36,1)] ${mapOpen ? "lg:w-[52%] lg:border-r lg:border-line" : "lg:w-full"}`}>
            <div ref={scroller} className="flex flex-1 flex-col overflow-y-auto">
              <div className="flex-1" aria-live="polite" aria-busy={isPending}>
                {loadingId === activeId && loadingId !== null ? <p className="p-8 text-center text-sm">Loading your trip…</p> : (
                  <div className="mx-auto w-full max-w-3xl space-y-8 px-5 pt-8 pb-10">
                    {activeMessages.map((m, i) => <div key={m.id} id={`message-${m.id}`} className="scroll-mt-6">
                      <ChatMessage message={m} onRetry={m.error && i === activeMessages.length - 1 && !pendingId ? () => void send("", true, activeId) : undefined}
                        places={{ isSaved: (id) => savedIds.has(id), onSave: togglePlace, onShowMap: m === mapMessage ? showOnMap : undefined }} />
                    </div>)}
                    {isPending && <ThinkingMessage steps={steps} />}
                    {!pendingId && activeMessages.at(-1)?.role === "assistant" && !activeMessages.at(-1)?.error && (
                      <div className="flex flex-wrap gap-2 sm:pl-11" role="group" aria-label="Refine this plan">
                        {REFINEMENTS.map((text) => (
                          <button key={text} type="button" onClick={() => void send(text)}
                            className="flex items-center gap-1.5 rounded-full border border-line bg-panel px-3.5 py-2 text-xs font-medium transition hover:border-soft">
                            <Wand2 className="size-3" />{text}
                          </button>
                        ))}
                      </div>
                    )}
                    <div ref={bottomRef} className="scroll-mb-40" />
                  </div>
                )}
              </div>
              <div className="sticky bottom-0 z-10 mx-auto w-full max-w-3xl px-3 pb-3 sm:px-5">
                <div className="glass rounded-[2rem] p-2">
                  {showOptions && <div className="px-1 pt-1 pb-2.5"><TripOptions value={preferences} onChange={setPreferences} disabled={blocked} /></div>}
                  <Composer key={activeId ?? "new"} placeholder="Change the plan or ask anything" options={showOptions} onOptions={() => setShowOptions(!showOptions)}
                    onSend={(text) => void send(text)} disabled={blocked || Boolean(activeMessages.at(-1)?.error)} />
                  <p className="px-2 pt-2 pb-0.5 text-center text-xs">Plans can be wrong. Check prices, opening hours and travel rules before you go.</p>
                </div>
              </div>
            </div>
          </main>
          {mapOpen && <section aria-label="Trip map" className={`${pane === "chat" ? "hidden lg:block" : "block"} map-reveal relative min-w-0 flex-1`}>
            <MapPanel data={tripMap} title={active?.title ?? null} theme={theme} pending={isPending} focusPlace={focusPlace} onClose={() => { setMapOpen(false); setPane("chat"); }} />
          </section>}
        </div>}

        {view !== "chat" && <nav aria-label="Main" className="glass absolute inset-x-3 bottom-3 z-20 flex justify-around rounded-full p-1.5 md:hidden">
          {SECTIONS.map(({ view: target, label, icon: Icon }) => <button key={target} type="button" onClick={() => openView(target)} aria-current={view === target ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-medium ${view === target ? "bg-tint text-on-tint" : ""}`}><Icon className="size-4.5" />{label}</button>)}
        </nav>}
      </div>
    </div>
  );
}
