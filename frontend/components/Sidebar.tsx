"use client";

import { useEffect, useState } from "react";
import { Bot, Compass, Heart, Home, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Plus, Route, Sun, Trash2, UserRound } from "lucide-react";
import { BrandLogo, BrandMark } from "@/components/brand/Logo";
import { checkHealth, type Conversation } from "@/lib/api";
import type { Theme } from "@/lib/theme";

export type View = "home" | "chat" | "trips" | "explore" | "saved" | "agents";
export const SECTIONS = [
  { view: "home", label: "Home", icon: Home }, { view: "trips", label: "Trips", icon: Route }, { view: "explore", label: "Explore", icon: Compass },
  { view: "saved", label: "Saved", icon: Heart }, { view: "agents", label: "Agents", icon: Bot },
] as const;

function BackendStatus() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let active = true;
    const poll = () => checkHealth().then((ok) => active && setOnline(ok));
    poll();
    const timer = setInterval(poll, 15000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  // Only worth space when something is wrong.
  return online ? null : <p role="status" className="flex items-center gap-2 px-5 py-2 text-xs text-soft"><span className="size-2 shrink-0 rounded-full bg-red-500" />Planner offline</p>;
}

type Props = {
  view: View; onView: (view: View) => void;
  conversations: Conversation[]; activeId: string | null;
  onSelect: (id: string) => void; onNew: () => void; onDelete: (id: string) => void;
  name: string; email: string; theme: Theme; onTheme: (theme: Theme) => void; onProfile: () => void;
  signingOut: boolean; onSignOut: () => void;
  slim?: boolean; onSlim?: () => void;
};

export function Sidebar({ view, onView, conversations, activeId, onSelect, onNew, onDelete, name, email, theme, onTheme, onProfile, signingOut, onSignOut, slim = false, onSlim }: Props) {
  const sorted = [...conversations].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const item = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${slim ? "justify-center" : ""}`;
  const dark = theme === "dark", themeLabel = dark ? "Light theme" : "Dark theme";
  return <div className="flex h-full flex-col bg-canvas">
    <div className={`flex items-center px-4 pt-5 pb-4 ${slim ? "flex-col gap-3" : "justify-between"}`}>
      {slim ? <BrandMark /> : <BrandLogo className="text-fg" />}
      {onSlim && <button type="button" onClick={onSlim} aria-label={slim ? "Expand sidebar" : "Collapse sidebar"} className="rounded-lg p-1.5 text-soft hover:bg-tint hover:text-on-tint">
        {slim ? <PanelLeftOpen className="size-4.5" /> : <PanelLeftClose className="size-4.5" />}</button>}
    </div>
    <nav aria-label="Sections" className="space-y-0.5 px-3">
      {SECTIONS.map(({ view: target, label, icon: Icon }) => (
        <button key={target} type="button" onClick={() => onView(target)} aria-current={view === target ? "page" : undefined} aria-label={label} title={slim ? label : undefined}
          className={`${item} ${view === target ? "bg-tint text-on-tint" : "hover:bg-tint/60"}`}><Icon className="size-4.5 shrink-0" />{!slim && label}</button>
      ))}
    </nav>
    <div className="px-3 pt-4">
      <button type="button" onClick={onNew} aria-label="New trip" title={slim ? "New trip" : undefined}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-accent px-3 py-2.5 text-sm font-semibold text-on-accent transition hover:opacity-90"><Plus className="size-4" />{!slim && "New trip"}</button>
    </div>
    <nav className="mt-5 min-h-0 flex-1 overflow-y-auto px-3" aria-label="Recent trips">
      {!slim && sorted.length > 0 && <>
        <p className="px-3 pb-1 text-xs font-medium text-soft">Recent</p>
        <ul>{sorted.slice(0, 30).map((c) => {
          const current = c.id === activeId && view === "chat";
          return <li key={c.id} className="group relative">
            <button type="button" onClick={() => onSelect(c.id)} aria-current={current ? "page" : undefined}
              className={`block w-full truncate rounded-xl py-2 pr-9 pl-3 text-left text-sm transition ${current ? "bg-panel font-medium ring-1 ring-line ring-inset" : "text-soft hover:bg-tint/60 hover:text-fg"}`}>{c.title}</button>
            <button type="button" aria-label={`Delete ${c.title}`} onClick={() => { if (window.confirm(`Delete "${c.title}"?`)) onDelete(c.id); }}
              className="absolute top-1/2 right-1 -translate-y-1/2 rounded-lg p-1.5 text-soft opacity-0 transition group-hover:opacity-100 hover:text-red-600 focus:opacity-100"><Trash2 className="size-3.5" /></button>
          </li>;
        })}</ul>
      </>}
    </nav>
    <BackendStatus />
    <div className="border-t border-line p-3">
      <button type="button" onClick={onProfile} aria-label="Your profile" title={slim ? "Your profile" : undefined} className={`${item} hover:bg-tint/60`}>
        <UserRound className="size-4.5 shrink-0" />
        {!slim && <span className="min-w-0 text-left"><span className="block truncate">{name || "Your profile"}</span><span className="block truncate text-xs font-normal text-soft">{email}</span></span>}
      </button>
      <div className={`flex gap-1 ${slim ? "flex-col" : ""}`}>
        <button type="button" onClick={() => onTheme(dark ? "light" : "dark")} aria-label={themeLabel} title={themeLabel} className="flex justify-center rounded-xl p-2.5 text-soft hover:bg-tint/60 hover:text-fg">
          {dark ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}</button>
        <button type="button" disabled={signingOut} onClick={onSignOut} aria-label="Sign out" title={slim ? "Sign out" : undefined}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl p-2.5 text-sm font-medium text-soft hover:bg-tint/60 hover:text-fg"><LogOut className="size-4.5" />{!slim && "Sign out"}</button>
      </div>
    </div>
  </div>;
}
