"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CampCard } from "@/app/api/host/route";
import type { Camp } from "@/lib/camps";
import { addDays, istParts } from "@/lib/matching";
import { hourText } from "@/lib/host";
import { STATES } from "@/lib/states";
import { Icon } from "./art";
import { api, dayText, weekDay } from "./client";

const MON = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", month: "short" });
const DAY = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "short" });

export function CampRow({ c }: { c: Camp }) {
  return (
    <li className="camp">
      <div className="date">{Number(c.day.slice(8))}<small>{MON(c.day)}</small></div>
      <div><strong>{c.name}</strong><div className="muted">{[c.venue, c.district].filter(Boolean).join(", ")}</div><div className="muted small">{[c.time, c.centre && `Blood collected by ${c.centre}`].filter(Boolean).join(". ")}</div></div>
      <a className="btn line sm" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.venue, c.district].filter(Boolean).join(", "))}`}>Directions</a>
    </li>
  );
}
export function useCamps() {
  const [state, setState] = useState<number | null>(null), [data, setData] = useState<{ camps: Camp[]; fetchedAt: string; stale: boolean } | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  useEffect(() => { const s = Number(localStorage.getItem("rr-state")); setState(STATES.some(([c]) => c === s) ? s : 36); }, []);
  useEffect(() => {
    if (state === null) return;
    let live = true; setData(null); setError("");
    api<{ camps: Camp[]; fetchedAt: string; stale: boolean }>(`/api/camps?state=${state}`).then((d) => { if (live) setData(d); }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [state, turn]);
  return { state, data, error, retry: () => setTurn(turn + 1), choose: (s: number) => { localStorage.setItem("rr-state", String(s)); setState(s); } };
}
export function StatePick({ state, choose }: { state: number | null; choose: (s: number) => void }) {
  return <label className="field" style={{ maxWidth: 340 }}>State<select className="input" value={state ?? ""} onChange={(e) => choose(Number(e.target.value))}>{state === null && <option value="" />}{STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>;
}
const Wait = () => <p className="muted" role="status">Asking the government camp list…</p>;

export function CampsPreview() {
  const { state, data, error, retry, choose } = useCamps();
  return (
    <div className="stack">
      <StatePick state={state} choose={choose} />
      {error ? <div className="error" role="alert">{error} <button className="text" onClick={retry}>Try again</button></div> : !data ? <Wait /> : data.camps.length === 0 ? <p>No camps are listed here for the next 30 days. Try a nearby state.</p>
        : <ul>{data.camps.slice(0, 3).map((c) => <CampRow key={c.id} c={c} />)}</ul>}
    </div>
  );
}
/** Camps this person hosts or signed up for. Nothing shows for anyone else. */
function MyCamps() {
  const [d, setD] = useState<{ hosting: CampCard[]; joined: (CampCard & { hour: number })[] } | null>(null);
  useEffect(() => { api<NonNullable<typeof d>>("/api/host").then(setD).catch(() => {}); }, []);
  const all = [...(d?.hosting ?? []).map((c) => ({ c, words: `You are hosting on ${weekDay(c.day)}` })), ...(d?.joined ?? []).map((c) => ({ c, words: c.status === "cancelled" ? "Cancelled by the organiser" : `You are signed up for ${weekDay(c.day)}, ${hourText(c.hour)}` }))];
  if (!all.length) return null;
  return <section className="stack" style={{ "--g": "10px" } as React.CSSProperties} aria-label="Your camps">{all.map(({ c, words }) => <Link key={c.token} href={`/c/${c.token}`} className="card row" style={{ textDecoration: "none", borderColor: "var(--liquid)" }}><Icon name="cal" /><div className="grow" style={{ minWidth: 190 }}><strong>{c.title} blood camp</strong><div className="muted">{words}</div></div><span className="btn soft sm">Open</span></Link>)}</section>;
}
export function CampsPage() {
  const { state, data, error, retry, choose } = useCamps();
  const [day, setDay] = useState(""), [district, setDistrict] = useState("");
  const today = istParts(Date.now()).day, days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const all = data?.camps ?? [], districts = [...new Set(all.map((c) => c.district).filter(Boolean))].sort();
  const place = districts.includes(district) ? district : "";
  const inPlace = all.filter((c) => !place || c.district === place), list = inPlace.filter((c) => !day || c.day === day);
  return (
    <div className="wrap stack" style={{ "--g": "24px", paddingTop: 28, paddingBottom: 72 } as React.CSSProperties}>
      <div className="row" style={{ "--g": "16px 28px", justifyContent: "space-between" } as React.CSSProperties}><h1>Blood camps near you</h1><Link href="/camps/host" className="btn soft">Host a blood camp</Link></div>
      <MyCamps />
      <div className="row" style={{ "--g": "16px", alignItems: "end" } as React.CSSProperties}>
        <div className="grow" style={{ flexBasis: 220, maxWidth: 340 }}><StatePick state={state} choose={(s) => { setDay(""); setDistrict(""); choose(s); }} /></div>
        <label className="field grow" style={{ flexBasis: 220, maxWidth: 340 }}>District<select className="input" value={place} onChange={(e) => setDistrict(e.target.value)}><option value="">All districts</option>{districts.map((d) => <option key={d}>{d}</option>)}</select></label>
      </div>
      <div className="days" role="group" aria-label="Choose a day">{days.map((d) => { const n = inPlace.filter((c) => c.day === d).length; return <button key={d} className={n ? "has" : ""} aria-pressed={day === d} aria-label={`${dayText(d)}, ${n} camps`} onClick={() => setDay(day === d ? "" : d)}>{DAY(d)}<b>{Number(d.slice(8))}</b></button>; })}</div>
      {error ? <div className="error" role="alert">{error} <button className="text" onClick={retry}>Try again</button></div> : !data ? <Wait /> : <>
        <p role="status">{list.length === 0 ? "No camps are listed for this choice. Try another day or district." : `${list.length} ${list.length === 1 ? "camp" : "camps"} ${day ? `on ${dayText(day, false)}` : "in the next 30 days"}`}</p>
        <ul>{list.map((c) => <CampRow key={c.id} c={c} />)}</ul>
        <p className="muted small">From the government portal eRaktKosh{data.stale ? ". The portal is not answering, so this list may be a few hours old" : ""}. Plans can change, so check with the blood centre before you go. Bring a photo ID.</p>
      </>}
    </div>
  );
}
export const CampIcon = () => <Icon name="cal" />;
