"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { AlertView } from "@/app/api/alerts/[token]/route";
import { Bag, Icon, nice } from "./art";
import { api, dayText } from "./client";
import { PART } from "./need";
import { WaitList } from "./wait-list";

const WHEN = { now: "now", today: "today", tomorrow: "tomorrow", later: "in the next few days" } as const;
export function Answer({ token }: { token: string }) {
  const [a, setA] = useState<AlertView | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [phone, setPhone] = useState(""), [again, setAgain] = useState(false);
  useEffect(() => { api<AlertView>(`/api/alerts/${token}`).then(setA).catch((e) => setError(e.message)); }, [token]);
  async function send(answer: "yes" | "no") {
    setBusy(true); setError("");
    try { setA(await api<AlertView>(`/api/alerts/${token}`, "POST", { answer, ...(answer === "yes" && phone.trim() ? { phone } : {}) })); setAgain(false); scrollTo(0, 0); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  if (!a) return <div className="narrow stack">{error ? <><h1>We could not open this</h1><p className="lead">{error}</p><Link className="btn soft" href="/donate">Go to my page</Link></> : <p role="status">Opening the request…</p>}</div>;
  if (!a.open || a.full) return <div className="narrow stack"><h1>Thank you, {a.name}. {a.open ? "Enough donors are already coming." : "This request is closed."}</h1><p className="lead">You can rest today. We will ask again only when someone near you needs {nice(a.group)}.</p><Link className="btn soft" href="/donate">Go to my page</Link></div>;
  if (a.answer && !again) return (
    <div className="narrow stack" style={{ "--g": "22px" } as React.CSSProperties}>
      <h1>{a.answer === "yes" ? `Thank you, ${a.name}. The family knows you are coming.` : `That is fine, ${a.name}. We are asking the next donor.`}</h1>
      {a.answer === "yes" ? <>
        <div className="panel stack"><p>Go to the blood centre at</p><h2 style={{ fontSize: 30 }}>{a.hospital}</h2><p>Show this code: <strong style={{ fontSize: 21 }}>{a.code}</strong></p><a className="btn main" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lon}`}><Icon name="pin" />Directions</a></div>
        <p className="muted">Eat something, drink water, and bring a photo ID. The centre checks your health first and decides. After you give, add it on your page so we know when to let you rest.</p>
        <div className="stack" style={{ "--g": "8px" } as React.CSSProperties}><h2 style={{ fontSize: 25 }}>Check before you leave</h2><p>If any of these is true, please change your answer.</p><WaitList component={a.component} /></div>
        {a.sharedPhone && <p className="muted">The person who asked can see your phone number until this request closes.</p>}</>
        : <p className="lead">You will not be asked again for this request.</p>}
      <button className="btn line" onClick={() => setAgain(true)}>Change my answer</button>
    </div>
  );
  return (
    <div className="narrow stack" style={{ "--g": "20px", paddingTop: 8 } as React.CSSProperties}>
      <div style={{ background: "var(--petal)", borderRadius: 28, overflow: "hidden", display: "flex", justifyContent: "center" }}><svg aria-hidden="true" width="350" height="190" viewBox="0 0 350 190"><Bag x={97} y={36} scale={0.62} /></svg></div>
      <h1 style={{ fontSize: "clamp(33px, 5vw, 44px)" }}>{a.name}, someone near you needs {nice(a.group)} {WHEN[a.needed]}</h1>
      <ul className="stack" style={{ "--g": "9px", fontSize: 18 } as React.CSSProperties}>
        <li className="row"><Icon name="pin" /><span className="grow">{a.hospital}, about {a.km} km from you</span></li>
        <li className="row"><Icon name="drop" /><span className="grow">They need {PART[a.component]}</span></li>
        <li className="row"><Icon name="lock" /><span className="grow">The family sees your first name only if you say yes</span></li>
      </ul>
      <label className="field">Your mobile number, if you want to share it<input className="input" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} /><small>Only the person who asked can see it. You can leave this empty.</small></label>
      {error && <p className="error" role="alert">{error}</p>}
      {a.circleTurn && <p className="note">You have a turn in your thalassemia circle on {dayText(a.circleTurn, false)}. If you give now, you will still be resting then, and another donor must take that turn.</p>}
      <p>Please say no if you are unwell, pregnant, or gave blood recently. Nobody will ask why.</p>
      <button className="btn main" style={{ minHeight: 62, fontSize: 19 }} disabled={busy} onClick={() => void send("yes")}>Yes, I can come</button>
      <button className="btn line" disabled={busy} onClick={() => void send("no")}>Not this time</button>
      <details><summary>Other reasons to say no</summary><WaitList component={a.component} /></details>
    </div>
  );
}
