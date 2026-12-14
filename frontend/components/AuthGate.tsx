"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { TripPlanner } from "./TripPlanner";

export function AuthGate() {
  const { data: session, isPending, error: sessionError, refetch } = authClient.useSession();
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  if (isPending) return <main className="grid min-h-dvh place-items-center" role="status">Loading your account…</main>;
  const resetToken = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("token") : null;
  const recovery = Boolean(resetToken);
  const verify = Boolean(session?.user && !session.user.emailVerified && !recovery);
  if (session?.user.emailVerified && !recovery) return <TripPlanner key={session.user.id} email={session.user.email} />;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (verify) {
        const { error } = await authClient.emailOtp.verifyEmail({ email: session!.user.email, otp });
        if (error) throw new Error(error.message);
        await authClient.getSession({ query: { disableCookieCache: true }, fetchOptions: { headers: { "X-Force-Fetch": "true" } } });
        await refetch();
      } else if (recovery) {
        const { error } = await authClient.resetPassword({ newPassword: password, token: resetToken! });
        if (error) throw new Error(error.message);
        window.history.replaceState({}, "", "/");
        setMode("signin"); setNotice("Password updated. Sign in with your new password.");
      } else if (mode === "signup") {
        const { error } = await authClient.signUp.email({ email, password, name, callbackURL: window.location.origin });
        if (error) throw new Error(error.message);
        setNotice("Account created. Verify your email to start planning.");
        await refetch();
      } else if (mode === "reset") {
        const { error } = await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/?reset=1` });
        if (error) throw new Error(error.message);
        setNotice("If an account exists, a password reset link will be sent to your email.");
      } else {
        const { error } = await authClient.signIn.email({ email, password });
        if (error) throw new Error(error.message);
        await refetch();
      }
      setPassword("");
    } catch (error) { setError(error instanceof Error ? error.message : "Sign-in failed. Please try again."); }
    finally { setBusy(false); }
  };

  const sendCode = async () => {
    if (busy || !session) return;
    setBusy(true); setError("");
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({ email: session.user.email, type: "email-verification" });
      if (error) throw new Error(error.message);
      setNotice("A verification code has been sent to your email.");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not send the code."); }
    finally { setBusy(false); }
  };

  return <main className="grid min-h-dvh place-items-center bg-slate-50 p-6 dark:bg-slate-950">
    <section className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h1 className="text-2xl font-semibold">Trip Planner</h1>
      <p className="mt-2 text-sm text-slate-500">Sign in to keep your trip plans private and available across devices.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <h2 className="font-medium">{verify ? "Verify your email" : recovery ? "Choose a new password" : mode === "signup" ? "Create an account" : mode === "reset" ? "Reset your password" : "Welcome back"}</h2>
        {verify ? <>
          <p className="break-words text-sm">Verify {session!.user.email} before planning a trip.</p>
          <button type="button" disabled={busy} onClick={() => void sendCode()} className="text-sm text-teal-700 underline">Send verification code</button>
          <label className="block text-sm">Verification code<input required inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={6} pattern="[0-9]{6}" value={otp} onChange={(e) => setOtp(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2" /></label>
        </> : <>
          {mode === "signup" && !recovery && <label className="block text-sm">Name<input required autoComplete="name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600" /></label>}
          {!recovery && <label className="block text-sm">Email<input required type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600" /></label>}
          {(mode !== "reset" || recovery) && <label className="block text-sm">Password<input required type="password" minLength={mode === "signin" && !recovery ? 1 : 12} maxLength={128} autoComplete={mode === "signin" && !recovery ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600" />{(mode === "signup" || recovery) && <span className="mt-1 block text-xs text-slate-500">Use at least 12 characters.</span>}</label>}
        </>}
        {(error || sessionError) && <p role="alert" className="text-sm text-red-600">{error || sessionError?.message || "Unable to load your session."}</p>}
        {notice && <p role="status" className="text-sm text-teal-700 dark:text-teal-300">{notice}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-teal-700 p-2.5 font-medium text-white disabled:opacity-50">{busy ? "Please wait…" : verify ? "Verify email" : recovery ? "Update password" : mode === "signup" ? "Create account" : mode === "reset" ? "Send reset link" : "Sign in"}</button>
      </form>
      {verify ? <button onClick={() => void authClient.signOut().then(() => refetch())} className="mt-4 text-sm underline">Sign out</button> : !recovery && <div className="mt-4 flex flex-wrap justify-between gap-3 text-sm">
        <button onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(""); setNotice(""); setPassword(""); }} className="text-teal-700 underline dark:text-teal-300">{mode === "signin" ? "Create an account" : "Back to sign in"}</button>
        {mode === "signin" && <button onClick={() => { setMode("reset"); setError(""); setNotice(""); }} className="text-slate-500 underline">Forgot password?</button>}
      </div>}
    </section>
  </main>;
}
