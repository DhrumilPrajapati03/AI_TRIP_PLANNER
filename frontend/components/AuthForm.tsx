"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";

export type AuthMode = "signin" | "signup" | "reset";
type Session = ReturnType<typeof authClient.useSession>["data"];

type Props = {
  session: Session;
  initialMode?: AuthMode;
  /** Called after a sign-in, sign-up or verification succeeds. */
  onAuthenticated: () => void | Promise<void>;
  onSignOut?: () => void;
  /** The product page is light only; ignore the app's dark theme there. */
  forceLight?: boolean;
};

// On the product page: no dark-theme colours, and its near-black pill buttons and links instead of the app's teal.
const lightOnly = (classes: string) => classes.split(" ").filter((c) => !c.startsWith("dark:")).join(" ")
  .replace("rounded-xl bg-teal-800", "rounded-full bg-ink").replace("hover:bg-teal-900", "hover:bg-black")
  .replace(/text-teal-800/g, "text-ink").replace(/focus:border-teal-700/g, "focus:border-ink").replace(/ring-teal-700\/(15|30)/g, "ring-ink/15");

const INPUT = "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 outline-none transition focus:border-teal-700 focus:ring-4 focus:ring-teal-700/15 dark:border-slate-600 dark:bg-slate-950 dark:text-white";

/** Clearer wording for emailed codes. Neon's client drops the error code and keeps only the message, so match on that. */
const CODE_ERRORS: Record<string, string> = {
  "Invalid OTP": "That code isn't right. Check the latest email and try again.",
  "OTP expired": "That code has expired. Send a new one.",
  "Too many attempts": "Too many wrong codes. Send a new one.",
};

export function AuthForm({ session, initialMode = "signin", onAuthenticated, onSignOut, forceLight = false }: Props) {
  const tone = (classes: string) => forceLight ? lightOnly(classes) : classes;
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const resetToken = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("token") : null;
  const recovery = Boolean(resetToken);
  const verify = Boolean(session?.user && !session.user.emailVerified && !recovery);

  const enterReset = mode === "reset" && resetSent && !recovery && !verify;

  const switchMode = (next: AuthMode) => { setMode(next); setError(""); setNotice(""); setPassword(""); setOtp(""); setResetSent(false); };

  // A code, not a link: reset links open a neon.tech address, which some internet providers block.
  const requestReset = async () => {
    const { error } = await authClient.emailOtp.requestPasswordReset({ email });
    if (error) throw new Error(error.message);
    setOtp(""); setResetSent(true);
    setNotice("If an account exists for that email, a code is on its way.");
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (verify) {
        const { error } = await authClient.emailOtp.verifyEmail({ email: session!.user.email, otp });
        if (error) throw new Error(error.message);
        await authClient.getSession({ query: { disableCookieCache: true }, fetchOptions: { headers: { "X-Force-Fetch": "true" } } });
        await onAuthenticated();
      } else if (recovery) {
        const { error } = await authClient.resetPassword({ newPassword: password, token: resetToken! });
        if (error) throw new Error(error.message);
        window.history.replaceState({}, "", "/");
        setMode("signin"); setNotice("Password updated. Sign in with your new password.");
      } else if (mode === "signup") {
        const { error } = await authClient.signUp.email({ email, password, name, callbackURL: window.location.origin });
        if (error) throw new Error(error.message);
        setNotice("Account created. Verify your email to start planning.");
        await onAuthenticated();
      } else if (mode === "reset") {
        if (!resetSent) await requestReset();
        else {
          const { error } = await authClient.emailOtp.resetPassword({ email, otp, password });
          if (error) throw new Error(error.message);
          switchMode("signin"); setNotice("Password updated. Sign in with your new password.");
        }
      } else {
        const { error } = await authClient.signIn.email({ email, password });
        if (error) throw new Error(error.message);
        await onAuthenticated();
      }
      setPassword("");
    } catch (error) { setError(error instanceof Error ? CODE_ERRORS[error.message] ?? error.message : "Sign-in failed. Check your details and try again."); }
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

  const resendReset = async () => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await requestReset(); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not send the code."); }
    finally { setBusy(false); }
  };

  const heading = verify ? "Verify your email" : recovery || enterReset ? "Choose a new password" : mode === "signup" ? "Create your account" : mode === "reset" ? "Reset your password" : "Welcome back";
  const intro = verify ? `Enter the 6-digit code we sent to ${session!.user.email}.`
    : recovery ? "Pick a password with at least 12 characters."
    : mode === "signup" ? "Your trips are saved to your account and stay private."
    : enterReset ? "Enter the 6-digit code from the email, then your new password."
    : mode === "reset" ? "Enter your email and we'll send you a 6-digit code."
    : "Sign in to pick up your trips where you left them.";

  return <div>
    <h2 className={tone("text-2xl font-semibold tracking-tight text-slate-950 dark:text-white")}>{heading}</h2>
    <p className={tone("mt-1.5 text-[15px] break-words text-slate-600 dark:text-slate-400")}>{intro}</p>
    <form onSubmit={submit} className={tone("mt-6 space-y-4")}>
      {verify ? <>
        <button type="button" disabled={busy} onClick={() => void sendCode()} className={tone("text-sm font-medium text-teal-800 underline underline-offset-4 dark:text-teal-300")}>Send me a code</button>
        <label className={tone("block text-sm font-medium text-slate-800 dark:text-slate-200")}>Verification code
          <input required inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={6} pattern="[0-9]{6}" value={otp} onChange={(e) => setOtp(e.target.value)} className={tone(`${INPUT} tracking-[0.4em]`)} />
        </label>
      </> : <>
        {mode === "signup" && !recovery && <label className={tone("block text-sm font-medium text-slate-800 dark:text-slate-200")}>Name
          <input required autoComplete="name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={tone(INPUT)} /></label>}
        {!recovery && <label className={tone("block text-sm font-medium text-slate-800 dark:text-slate-200")}>Email
          <input required type="email" autoComplete="email" maxLength={254} readOnly={enterReset} value={email} onChange={(e) => setEmail(e.target.value)} className={tone(INPUT)} /></label>}
        {enterReset && <label className={tone("block text-sm font-medium text-slate-800 dark:text-slate-200")}>Reset code
          <input required autoFocus inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={6} pattern="[0-9]{6}" value={otp} onChange={(e) => setOtp(e.target.value)} className={tone(`${INPUT} tracking-[0.4em]`)} />
        </label>}
        {(mode !== "reset" || enterReset || recovery) && <label className={tone("block text-sm font-medium text-slate-800 dark:text-slate-200")}>{enterReset || recovery ? "New password" : "Password"}
          <input required type="password" minLength={mode === "signin" && !recovery ? 1 : 12} maxLength={128} autoComplete={mode === "signin" && !recovery ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} className={tone(INPUT)} />
          {(mode === "signup" || enterReset || recovery) && <span className={tone("mt-1.5 block text-xs font-normal text-slate-500")}>At least 12 characters.</span>}
        </label>}
      </>}
      {error && <p role="alert" className={tone("rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300")}>{error}</p>}
      {notice && <p role="status" className={tone("rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800 dark:bg-teal-950/50 dark:text-teal-200")}>{notice}</p>}
      <button disabled={busy} className={tone("w-full rounded-xl bg-teal-800 px-4 py-3 font-semibold text-white transition hover:bg-teal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/30 disabled:opacity-50")}>
        {busy ? "Please wait…" : verify ? "Verify email" : recovery || enterReset ? "Update password" : mode === "signup" ? "Create account" : mode === "reset" ? "Send code" : "Sign in"}
      </button>
    </form>
    {verify ? <button onClick={onSignOut} className={tone("mt-5 text-sm text-slate-600 underline underline-offset-4 dark:text-slate-400")}>Use a different account</button>
      : !recovery && <div className={tone("mt-5 flex flex-wrap items-center justify-between gap-3 text-sm")}>
        <p className={tone("text-slate-600 dark:text-slate-400")}>{mode === "signup" ? "Already have an account?" : mode === "reset" ? "Remembered it?" : "New here?"}{" "}
          <button type="button" onClick={() => switchMode(mode === "signin" ? "signup" : "signin")} className={tone("font-medium text-teal-800 underline underline-offset-4 dark:text-teal-300")}>{mode === "signin" ? "Create an account" : "Sign in"}</button>
        </p>
        {mode === "signin" && <button type="button" onClick={() => switchMode("reset")} className={tone("text-slate-500 underline underline-offset-4")}>Forgot password?</button>}
        {enterReset && <button type="button" disabled={busy} onClick={() => void resendReset()} className={tone("text-slate-500 underline underline-offset-4")}>Send a new code</button>}
      </div>}
  </div>;
}
