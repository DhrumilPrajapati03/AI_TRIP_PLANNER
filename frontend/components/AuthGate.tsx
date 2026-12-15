"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth/client";
import { AuthForm } from "./AuthForm";
import { Landing } from "./landing/Landing";
import { TripPlanner } from "./TripPlanner";

/** fresh: the user just signed in on the product page, so the cached signed-out session must be fetched again. */
export function AuthGate({ fresh = false }: { fresh?: boolean }) {
  const { data: session, isPending, error: sessionError, refetch } = authClient.useSession();
  const [refreshing, setRefreshing] = useState(fresh);
  useEffect(() => {
    if (!fresh) return;
    let active = true;
    refetch().finally(() => { if (active) setRefreshing(false); });
    return () => { active = false; };
  }, [fresh, refetch]);

  if (isPending || refreshing) return <main className="grid min-h-dvh place-items-center text-slate-500" role="status">Loading your account…</main>;
  const recovery = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("token");
  if (session?.user.emailVerified && !recovery) return <TripPlanner key={session.user.id} userId={session.user.id} email={session.user.email} accountName={session.user.name ?? ""} />;
  // Signed out (or an expired session cookie): show the product page, which opens sign-in in a dialog.
  if (!session && !recovery) return <Landing notice={sessionError ? "We couldn't check your session. Sign in again." : undefined} />;

  return <main className="grid min-h-dvh place-items-center bg-[#eef3f1] p-6 dark:bg-slate-950">
    <section className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-[0_30px_80px_-30px_rgba(11,43,48,0.35)] dark:bg-slate-900">
      <AuthForm session={session} onAuthenticated={async () => { await refetch(); }}
        onSignOut={() => void authClient.signOut().then(() => refetch())} />
    </section>
  </main>;
}
