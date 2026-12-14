"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LogOut, Map as MapIcon, Menu, MessageSquare, Moon, Sun, Wand2, X } from "lucide-react";
import { deleteConversation, listConversations, loadMessages, loadPending, sendQuery, type Conversation, type Message, type QueryRequest } from "@/lib/api";
import { authClient } from "@/lib/auth/client";
import { ChatMessage, ThinkingMessage } from "./ChatMessage";
import { Composer } from "./Composer";
import { EmptyState } from "./EmptyState";
import { Sidebar } from "./Sidebar";
import { MapPanel } from "./map/MapPanel";
import { latestTripMap } from "@/lib/tripMap";
import { useTheme } from "@/lib/theme";
import { toRequest, usePreferences } from "@/lib/preferences";
import { TripOptions } from "./TripOptions";

const NO_MESSAGES: Message[] = [];
// One-tap refinements after a plan, the follow-ups people most often ask for.
const REFINEMENTS = ["Make it more budget-friendly", "Upgrade to luxury stays", "Add one more day", "Slow the pace down", "Suggest a different route order"];

export function TripPlanner({ email }: { email: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [error, setError] = useState("");
  const [initializing, setInitializing] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [view, setView] = useState<"chat" | "map">("chat");
  // The map stays closed until the user asks for a trip, then opens with a reveal animation.
  const [mapOpen, setMapOpen] = useState(false);
  const [preferences, setPreferences] = usePreferences();
  const { theme, setTheme } = useTheme();
  const attempts = useRef(new Map<string, QueryRequest>());
  const busy = useRef(false);
  const loadVersion = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const active = conversations.find((c) => c.id === activeId);
  const activeMessages = (activeId && messages[activeId]) || NO_MESSAGES;
  const tripMap = useMemo(() => latestTripMap(activeMessages), [activeMessages]);
  const isPending = pendingId !== null && activeId === pendingId;

  useEffect(() => {
    let alive = true;
    // The prototype's unauthenticated browser cache is never read or imported.
    listConversations().then((rows) => { if (alive) setConversations(rows); })
      .catch((e) => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setInitializing(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [activeMessages.length, isPending]);

  const select = async (id: string) => {
    setActiveId(id); setSidebarOpen(false); setError(""); setMapOpen(false); setView("chat");
    if (messages[id]) return;
    const version = ++loadVersion.current;
    setLoadingId(id);
    try {
      const [rows, pending] = await Promise.all([loadMessages(id), loadPending(id)]);
      if (version !== loadVersion.current) return;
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

  const send = async (text: string, retry = false, conversationId: string | null = activeId) => {
    if (busy.current || initializing || loadingId) return;
    busy.current = true;
    const id = conversationId ?? crypto.randomUUID();
    const body = retry ? attempts.current.get(id) : { question: text, thread_id: id, request_id: crypto.randomUUID(), preferences: toRequest(preferences) };
    if (!body) { busy.current = false; return; }
    attempts.current.set(id, body);
    setActiveId(id); setPendingId(id); setError(""); setMapOpen(true);
    ++loadVersion.current;
    if (!conversationId) setConversations((old) => [{ id, title: text.slice(0, 48), updated_at: new Date().toISOString() }, ...old]);
    setMessages((old) => {
      const previous = old[id] ?? [];
      const keep = retry ? previous.slice(0, previous.findLastIndex((m) => m.role === "user")) : previous;
      return { ...old, [id]: [...keep, { id: `user-${body.request_id}`, role: "user", content: body.question }] };
    });
    try {
      const result = await sendQuery(body);
      attempts.current.delete(id);
      setMessages((old) => ({ ...old, [id]: [...(old[id] ?? []), { id: `answer-${body.request_id}`, role: "assistant", content: result.answer, trip_map: result.trip_map }] }));
    } catch (e) {
      setMessages((old) => ({ ...old, [id]: [...(old[id] ?? []), { id: `error-${body.request_id}`, role: "assistant", content: (e as Error).message, error: true }] }));
    } finally {
      try { setConversations(await listConversations()); } catch { /* preserve the visible result on a transient list failure */ }
      setPendingId(null); busy.current = false;
    }
  };

  const remove = async (id: string) => {
    if (busy.current) { setError("Wait for the current request to finish before deleting a trip."); return; }
    try {
      await deleteConversation(id);
      setConversations((old) => old.filter((c) => c.id !== id));
      setMessages((old) => { const next = { ...old }; delete next[id]; return next; });
      attempts.current.delete(id);
      if (activeId === id) setActiveId(null);
    } catch (e) { setError((e as Error).message); }
  };

  const startNew = () => { ++loadVersion.current; setLoadingId(null); setActiveId(null); setSidebarOpen(false); setError(""); setMapOpen(false); setView("chat"); };
  const sidebar = <Sidebar conversations={conversations} activeId={activeId} onSelect={(id) => void select(id)} onNew={startNew} onDelete={(id) => void remove(id)} />;
  const signOut = async () => {
    setSigningOut(true);
    const { error } = await authClient.signOut();
    if (error) { setError("Could not sign out. Please try again."); setSigningOut(false); }
  };

  return (
    <div className="flex h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <aside className="hidden w-72 shrink-0 border-r border-slate-200 md:block dark:border-slate-800">{sidebar}</aside>
      {sidebarOpen && <div className="fixed inset-0 z-40 md:hidden">
        <div className="absolute inset-0 bg-slate-950/40" onClick={() => setSidebarOpen(false)} />
        <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] shadow-xl" aria-label="Trip navigation">
          {sidebar}<button type="button" aria-label="Close menu" onClick={() => setSidebarOpen(false)} className="absolute top-4 right-3 rounded-md p-1.5"><X className="size-4" /></button>
        </aside>
      </div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
          <button type="button" aria-label="Open menu" onClick={() => setSidebarOpen(true)} className="rounded-md p-1.5 md:hidden"><Menu className="size-5" /></button>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{active?.title ?? "New trip"}</span>
          {!mapOpen && (tripMap || isPending) && (
            <button type="button" onClick={() => setMapOpen(true)} className="flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white shadow-sm transition hover:bg-slate-700 dark:bg-white dark:text-slate-900">
              <MapIcon className="size-3.5" />Show map
            </button>
          )}
          {mapOpen && <div className="flex rounded-full bg-slate-100 p-0.5 lg:hidden dark:bg-slate-800" role="group" aria-label="View">
            {([["chat", "Chat", MessageSquare], ["map", "Map", MapIcon]] as const).map(([value, label, Icon]) => (
              <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${view === value ? "bg-white shadow-sm dark:bg-slate-950" : "text-slate-500"}`}>
                <Icon className="size-3.5" />{label}
              </button>
            ))}
          </div>}
          <div className="flex rounded-full bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="Theme">
            {([["dark", "Dark theme", Moon], ["light", "Light theme", Sun]] as const).map(([value, label, Icon]) => (
              <button key={value} type="button" aria-label={label} aria-pressed={theme === value} onClick={() => setTheme(value)}
                className={`rounded-full p-1.5 transition ${theme === value ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-amber-300" : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"}`}>
                <Icon className="size-3.5" />
              </button>
            ))}
          </div>
          <span className="hidden max-w-48 truncate text-xs text-slate-500 xl:inline">{email}</span>
          <button disabled={signingOut} onClick={() => void signOut()} className="flex items-center gap-1 rounded-md p-1.5 text-sm"><LogOut className="size-4" />Sign out</button>
        </header>
        {error && <div role="alert" className="bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}<button className="ml-3 underline" onClick={() => { if (activeId) { void select(activeId); } else { listConversations().then(setConversations).then(() => setError("")).catch((e) => setError(e.message)); } }}>Retry loading</button></div>}
        <div className="flex min-h-0 flex-1">
          <main className={`${mapOpen && view === "map" ? "hidden lg:flex" : "flex"} min-w-0 flex-1 flex-col lg:flex-none lg:transition-[width] lg:duration-700 lg:ease-[cubic-bezier(0.22,1,0.36,1)] ${mapOpen ? "lg:w-[440px] lg:border-r lg:border-slate-200 xl:w-[500px] dark:lg:border-slate-800" : "lg:w-full"}`}>
            <div className="flex flex-1 flex-col overflow-y-auto" aria-live="polite" aria-busy={isPending}>
              {initializing || loadingId === activeId && loadingId !== null ? <p className="p-8 text-center text-sm">Loading your trips…</p> : activeId ? (
                <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
                  {activeMessages.map((m, i) => <ChatMessage key={m.id} message={m} onRetry={m.error && i === activeMessages.length - 1 && !pendingId ? () => void send("", true, activeId) : undefined} />)}
                  {isPending && <ThinkingMessage />}
                  {!pendingId && activeMessages.at(-1)?.role === "assistant" && !activeMessages.at(-1)?.error && (
                    <div className="flex flex-wrap gap-2 pl-11" aria-label="Refine this plan">
                      {REFINEMENTS.map((text) => (
                        <button key={text} type="button" onClick={() => void send(text)}
                          className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 transition hover:border-teal-600/50 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-teal-200">
                          <Wand2 className="size-3" />{text}
                        </button>
                      ))}
                    </div>
                  )}
                  <div ref={bottomRef} />
                </div>
              ) : <EmptyState onPick={(prompt) => void send(prompt, false, null)} />}
            </div>
            <div className="mx-auto w-full max-w-3xl px-4 pb-4">
              <TripOptions value={preferences} onChange={setPreferences} disabled={pendingId !== null} />
              <Composer onSend={(text) => void send(text)} disabled={pendingId !== null || initializing || loadingId !== null || Boolean(activeMessages.at(-1)?.error)} />
              <p className="mt-2 text-center text-xs text-slate-500">AI-generated plans can be wrong. Verify prices, opening hours and travel requirements before you go.</p>
            </div>
          </main>
          {mapOpen && <section aria-label="Trip map" className={`${view === "chat" ? "hidden lg:block" : "block"} map-reveal relative min-w-0 flex-1`}>
            <MapPanel data={tripMap} title={active?.title ?? null} theme={theme} pending={isPending} onClose={() => { setMapOpen(false); setView("chat"); }} />
          </section>}
        </div>
      </div>
    </div>
  );
}
