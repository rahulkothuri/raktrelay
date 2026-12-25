"use client";
import { useState, type FormEvent } from "react";
import { backend, tellSignedIn } from "./client";

const WORDS: Record<string, string> = {
  INVALID_OTP: "That code is not right. Check it and try again.", OTP_EXPIRED: "That code has expired. Ask for a new one.",
  TOO_MANY_ATTEMPTS: "Too many wrong codes. Ask for a new one.", over_request_rate_limit: "Too many codes asked for. Please wait a minute.",
};
const say = (e: { code?: string; status?: number }) => (e.status === 0 ? "We cannot reach the server. Check your internet and try again." : WORDS[e.code ?? ""] ?? "That did not work. Please try again.");

export function SignIn({ onDone, why }: { onDone: () => void; why: string }) {
  const [email, setEmail] = useState(""), [code, setCode] = useState("");
  const [sent, setSent] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function run(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const auth = backend().auth;
    const { error } = sent ? await auth.signIn.emailOtp({ email: email.trim(), otp: code.trim() }) : await auth.emailOtp.sendVerificationOtp({ email: email.trim() });
    setBusy(false);
    if (error) setError(say(error)); else if (sent) { tellSignedIn(true); onDone(); } else setSent(true);
  }
  return (
    <form onSubmit={run} className="stack">
      <p className="muted">{sent ? `We sent a 6-digit code to ${email}. Look in spam too.` : why}</p>
      {sent
        ? <label className="field">Code<input key="code" className="input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus required minLength={6} /></label>
        : <label className="field">Your email<input key="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={200} /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn main" disabled={busy}>{busy ? "One moment…" : sent ? "Sign in" : "Email me a code"}</button>
      {sent && <button type="button" className="text" onClick={() => { setSent(false); setCode(""); setError(""); }}>Use another email or get a new code</button>}
    </form>
  );
}
