"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import type { MyCircles as Mine } from "@/app/api/circles/route";
import { GROUPS, type Group } from "@/lib/blood";
import { EVERY, circleSize } from "@/lib/circle";
import { addDays, istParts } from "@/lib/matching";
import { Tag, abo, nice } from "./art";
import { CircleArt } from "./circle-art";
import { ApiError, api, backend, dayText } from "./client";
import { PlaceInput, type Spot } from "./place-input";
import { SignIn } from "./sign-in";

const G = (g: string) => ({ "--g": g }) as CSSProperties;
export const often = (days: number) => `every ${days / 7} weeks`;
/** "between 25 and 29 December", or with both months when they differ. */
export const span = (from: string, by: string) => (from >= by ? `on ${dayText(by, false)}` : `between ${from.slice(0, 7) === by.slice(0, 7) ? Number(from.slice(8)) : dayText(from, false)} and ${dayText(by, false)}`);

/** Circles this person runs or gives in, and children nearby whose circle still has room. Shows nothing when there are none. */
export function MyCircles() {
  const [d, setD] = useState<Mine | null>(null);
  useEffect(() => { api<Mine>("/api/circles").then(setD).catch(() => {}); }, []);
  if (!d || (!d.mine.length && !d.member && !d.near.length)) return null;
  const row = (key: string, group: string, title: string, words: string, act: string, main = false) => <Link key={key} href={`/g/${key}`} className="card row" style={{ textDecoration: "none", borderColor: "var(--liquid)" }}><Tag group={group} /><div className="grow" style={{ minWidth: 180 }}><strong style={{ fontSize: 19 }}>{title}</strong><div className="muted">{words}</div></div><span className={`btn sm ${main ? "main" : "soft"}`}>{act}</span></Link>;
  const m = d.member, t = m?.turn;
  return (
    <section className="stack" style={G("12px")} aria-label="Thalassemia circles">
      {m && row(m.token, m.group, m.name, !t ? "No turn planned for you yet" : t.state === "gave" ? `You gave for ${dayText(t.day, false)}. Thank you.` : t.state === "yes" ? `You are giving ${span(t.from, t.by)}` : `Can you give ${span(t.from, t.by)}?`, t?.state === "asked" ? "Answer" : "Open", t?.state === "asked")}
      {d.mine.map((c) => row(c.token, c.group, c.name, "You look after this circle", "Open"))}
      {d.near.length > 0 && <h2 style={{ fontSize: 28 }}>{d.near.length === 1 ? "A child near you needs" : "Children near you need"} regular donors</h2>}
      {d.near.map((c) => row(c.token, c.group, `${c.units === 1 ? "1 unit" : `${c.units} units`} ${often(c.every)}`, `${c.hospital}, ${c.km} km away. ${c.have} of ${c.want} donors so far.`, "See"))}
    </section>
  );
}

export function CircleForm() {
  const router = useRouter(), [today, setToday] = useState("");
  const [f, setF] = useState({ name: "", group: "" as Group | "", units: 1, every: 21, next: "", open: true, guardian: false }), [spot, setSpot] = useState<Spot | null>(null), [step, setStep] = useState<"" | "signin" | "saving">(""), [error, setError] = useState("");
  const set = (x: Partial<typeof f>) => setF((v) => ({ ...v, ...x })), want = circleSize(f.units, f.every);
  useEffect(() => setToday(istParts(Date.now()).day), []);
  async function make() {
    setStep("saving"); setError("");
    try { const { token } = await api<{ token: string }>("/api/circles", "POST", { ...f, hospital: spot?.name, lat: spot?.lat, lon: spot?.lon }); router.push(`/g/${token}`); }
    catch (e) { const signin = e instanceof ApiError && e.status === 401; setStep(signin ? "signin" : ""); if (!signin) setError((e as Error).message); }
  }
  async function start() {
    if (!spot) { setError("Please choose the hospital from the list."); return; }
    setError(""); const { data } = await backend().auth.getSession().catch(() => ({ data: { session: null } }));
    if (data.session) void make(); else setStep("signin");
  }
  return (
    <div className="wrap stack" style={{ ...G("26px"), paddingTop: 28, paddingBottom: 72 }}>
      <h1>Start a circle</h1>
      <div className="home">
        <form className="stack" style={G("24px")} onSubmit={(e) => { e.preventDefault(); void start(); }}>
          <label className="field">Name of the circle<input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} required minLength={2} maxLength={60} placeholder="Little Star circle" /><small>Please do not use the child&rsquo;s full name. Donors will see this.</small></label>
          <fieldset><legend><strong>Child&rsquo;s blood group</strong></legend><div className="groups" style={{ marginTop: 10 }}>{GROUPS.map((g) => <label key={g}><input type="radio" name="g" required checked={f.group === g} onChange={() => set({ group: g })} /><span className={abo(g)}>{nice(g)}</span></label>)}</div></fieldset>
          <fieldset><legend><strong>Units each time</strong></legend><div className="pills" style={{ marginTop: 10 }}>{[1, 2, 3].map((n) => <label key={n}><input type="radio" name="units" checked={f.units === n} onChange={() => set({ units: n })} /><span>{n}</span></label>)}</div></fieldset>
          <fieldset><legend><strong>How often?</strong></legend><div className="pills" style={{ marginTop: 10 }}>{EVERY.map((n) => <label key={n}><input type="radio" name="every" checked={f.every === n} onChange={() => set({ every: n })} /><span>{n / 7} weeks</span></label>)}</div><small className="hint">Use what the child&rsquo;s doctor told you.</small></fieldset>
          <label className="field">Next transfusion<input className="input" type="date" required min={today || undefined} max={today ? addDays(today, 60) : undefined} value={f.next} onChange={(e) => set({ next: e.target.value })} /></label>
          <PlaceInput label="Hospital" value={spot} onChange={setSpot} placeholder="Type the hospital name" />
          <label className="check"><input type="checkbox" checked={f.open} onChange={(e) => set({ open: e.target.checked })} /><span>Show this circle to matching donors near the hospital, so they can join</span></label>
          <label className="check"><input type="checkbox" required checked={f.guardian} onChange={(e) => set({ guardian: e.target.checked })} /><span>I look after this child, or the family asked me to do this</span></label>
          {error && <p className="error" role="alert">{error}</p>}
          {step !== "signin" && <button className="btn main" disabled={step === "saving"}>{step === "saving" ? "Making the circle…" : "Make the circle"}</button>}
          {step === "signin" && <p className="muted">Sign in below to finish.</p>}
        </form>
        <section className="panel stack" style={{ ...G("14px"), alignItems: "center", textAlign: "center" }} aria-live="polite">
          <CircleArt want={want} have={0} group={f.group || "O+"} size={260} />
          <h2 style={{ fontSize: 30 }}>Aim for {want} donors</h2>
          <p className="muted" style={{ maxWidth: "36ch" }}>Then everyone can rest for up to 120 days between turns, with two to spare if someone is unwell.</p>
        </section>
      </div>
      {step === "signin" && <section className="panel stack" style={{ maxWidth: 620 }} ref={(el) => el?.scrollIntoView({ block: "center" })}><h2 style={{ fontSize: 28 }}>One step before we make it</h2><SignIn why="Sign in with your email, so only you can manage this circle." onDone={() => void make()} /></section>}
    </div>
  );
}
