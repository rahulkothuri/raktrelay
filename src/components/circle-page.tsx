"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { EVERY, span } from "@/lib/circle";
import { addDays, istParts } from "@/lib/matching";
import type { CircleView } from "@/lib/server/circle";
import { Icon, nice } from "./art";
import { CircleArt } from "./circle-art";
import { often } from "./circles";
import { ApiError, api, dayText, weekDay } from "./client";
import { EMPTY, saveNeed } from "./need";
import { SignIn } from "./sign-in";
import { WaitList } from "./wait-list";

const G = (g: string) => ({ "--g": g }) as CSSProperties;
type Send = (data: object) => Promise<boolean>;
const donors = (n: number) => `${n} ${n === 1 ? "donor" : "donors"}`, unit = (n: number) => `${n} ${n === 1 ? "unit" : "units"}`;
const BLOCKED = { paused: "Alerts paused", age: "Outside the age limits", first_time: "Outside the age limits", weight: "Under 45 kg", too_soon: "" } as const;

function Join({ v, send, reload, token }: { v: CircleView; send: Send; reload: () => void; token: string }) {
  const [phone, setPhone] = useState(""), [ok, setOk] = useState(false), [busy, setBusy] = useState(false);
  if (v.join === "group") return <section className="panel stack"><h2 style={{ fontSize: 28 }}>Your blood group does not match</h2><p>This child can take only {v.groups.map(nice).join(", ")}. You can help by sharing the link with someone who matches.</p></section>;
  if (v.join === "elsewhere") return <section className="panel stack"><h2 style={{ fontSize: 28 }}>You already belong to a circle</h2><p>One is enough, so you can rest between turns. You can still share this link.</p></section>;
  return (
    <section className="panel stack" style={G("18px")}>
      <h2 style={{ fontSize: 30 }}>Join this circle</h2>
      <p>You will be asked about three or four times a year, only when it is safe for you. You can say no to any turn, or leave at any time.{v.mails && " We email you before your turn."}</p>
      {v.join === "signin" ? <SignIn why="Sign in or join with your email. There is no password to remember." onDone={reload} />
        : v.join === "nodonor" ? <><p><strong>First, tell us your blood group and last donation.</strong> It takes a minute, and we bring you back here.</p><Link className="btn main" style={{ alignSelf: "start" }} href="/donate" onClick={() => { try { sessionStorage.setItem("rr-back", `/g/${token}`); } catch { /* private mode */ } }}>Add my details</Link></>
        : <form className="stack" style={G("16px")} onSubmit={async (e) => { e.preventDefault(); setBusy(true); await send({ action: "join", not_family: ok, ...(phone.trim() ? { phone } : {}) }); setBusy(false); }}>
          <label className="field">Your mobile number, if you want to share it<input className="input" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} /><small>Only the person who looks after the circle sees it. You can leave this empty.</small></label>
          <label className="check"><input type="checkbox" required checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>I am not the child&rsquo;s parent, brother or sister</span></label>
          <p className="muted small">Doctors advise against blood from close family, because it can cause problems, above all if the child later needs a transplant from them.</p>
          <button className="btn main" disabled={busy}>{busy ? "Joining…" : "Join as a donor"}</button>
        </form>}
    </section>
  );
}

function MyTurn({ v, send }: { v: CircleView; send: Send }) {
  const today = istParts(Date.now()).day, [on, setOn] = useState(today), [gave, setGave] = useState(false), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const me = v.me!, t = me.turn, act = async (d: object) => { setBusy(true); await send(d); setBusy(false); setGave(false); };
  return (
    <section className="panel stack" style={G("16px")}>
      {!t ? <><h2 style={{ fontSize: 30 }}>No turn for you yet</h2><p>{me.blocked === "too_soon" ? `You can give again on ${dayText(me.rest!)}. Until then, rest.` : me.blocked === "paused" ? "Your alerts are paused, so we skip you. Turn them on in your page when you are ready." : me.blocked ? "Your donor details say you cannot give right now, so we skip you." : "The coming turns are planned for others. We will show your turn here."}</p></>
        : t.state === "gave" ? <><h2 style={{ fontSize: 30 }}>Thank you for giving</h2><p>You gave for the transfusion on {dayText(t.day, false)}. We will not ask you again until it is safe.</p></>
        : t.state === "yes" ? <><h2 style={{ fontSize: 30 }}>Please give {span(t.from, t.by)}</h2><p>Go to the blood centre at {v.hospital}. Tell them it is for {v.name}. Eat something, drink water, and bring a photo ID. The transfusion is on {dayText(t.day, false)}.</p>
          {gave ? <form className="row" style={{ alignItems: "end" }} onSubmit={(e) => { e.preventDefault(); void act({ action: "gave", day: t.day, on }); }}><label className="field">Which day did you give?<input className="input" type="date" required min={addDays(t.day, -21)} max={today} value={on} onChange={(e) => setOn(e.target.value)} /></label><button className="btn main" disabled={busy}>Save</button></form>
            : <div className="row"><button className="btn main" disabled={busy} onClick={() => setGave(true)}>I gave blood</button><button className="text" disabled={busy} onClick={() => void act({ action: "answer", day: t.day, answer: "no" })}>I cannot come after all</button></div>}</>
        : <><h2 style={{ fontSize: 30 }}>Can you give {span(t.from, t.by)}?</h2><p>It is for the transfusion on {weekDay(t.day)}, at {v.hospital}.</p>
          <div className="row"><button className="btn main" disabled={busy} onClick={() => void act({ action: "answer", day: t.day, answer: "yes" })}>Yes, I will</button><button className="btn line" disabled={busy} onClick={() => void act({ action: "answer", day: t.day, answer: "no" })}>Not this time</button></div>
          <details><summary>Reasons to say no</summary><WaitList component="red_cells" /></details></>}
      {sure ? <div className="row"><span>Leave this circle?</span><button className="btn line sm" disabled={busy} onClick={() => void act({ action: "leave" })}>Yes, leave</button><button className="text" onClick={() => setSure(false)}>Stay</button></div> : <button className="text" style={{ alignSelf: "start" }} onClick={() => setSure(true)}>Leave this circle</button>}
    </section>
  );
}

function Turns({ v, send }: { v: CircleView; send: Send }) {
  const [busy, setBusy] = useState(false), words = { gave: "Gave", yes: "Said yes", asked: "Not answered" } as const;
  return (
    <section className="stack" style={G("6px")}>
      <h2 style={{ fontSize: 30 }}>The next turns</h2>
      <ol>{v.turns!.map((t) => <li key={t.day} className="camp turn"><div className="date">{Number(t.day.slice(8))}<small>{new Date(`${t.day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", month: "short" })}</small></div>
        <div className="stack" style={G("8px")}>
          {t.people.map((p, i) => <div key={i} className="row" style={G("6px 12px")}>{v.owner && <strong>{p.name}</strong>}<span className={`chip ${p.state === "asked" ? "" : "ok"}`}>{words[p.state]}</span>{v.owner && p.state !== "gave" && p.member && <button className="text" style={{ minHeight: 32 }} disabled={busy} onClick={async () => { setBusy(true); await send({ action: "skip", day: t.day, member: p.member }); setBusy(false); }}>Choose someone else</button>}</div>)}
          {t.mine && !v.owner && <strong>Your turn</strong>}
          {t.short > 0 && <span className="chip warn" style={{ alignSelf: "start" }}>{t.people.length ? `${t.short} more needed` : "Nobody free yet"}</span>}
          {(t.short > 0 || t.people.some((p) => p.state !== "gave")) && <span className="muted small">Give {span(t.from, t.by)}</span>}
        </div></li>)}</ol>
    </section>
  );
}

function Family({ v, send }: { v: CircleView; send: Send }) {
  const router = useRouter(), [sure, setSure] = useState<number | "end" | null>(null), [edit, setEdit] = useState(false), [busy, setBusy] = useState(false), [f, setF] = useState({ next: v.next!, every: v.every, units: v.units, open: v.open });
  const today = istParts(Date.now()).day, act = async (d: object) => { setBusy(true); const ok = await send(d); setBusy(false); setSure(null); return ok; };
  const first = v.turns![0]!, soon = first.short > 0 && first.day <= addDays(today, 14);
  return (
    <>
      {soon && <section className="note stack" style={G("12px")}><p><strong>{unit(first.short)} still missing for {dayText(first.day, false)}.</strong> You can ask other donors near the hospital, as with any request.</p><button className="btn soft sm" style={{ alignSelf: "start", background: "#fff" }} onClick={() => { saveNeed({ ...EMPTY, group: v.group, units: first.short, spot: { name: v.hospital, lat: v.lat, lon: v.lon }, needed: first.day <= today ? "today" : first.day === addDays(today, 1) ? "tomorrow" : "later" }); router.push("/find?go=1"); }}>Find blood for this date</button></section>}
      {v.members!.length > 0 && <><Turns v={v} send={send} /><p className="muted">{v.mails ? "We email each donor a week before they can give, and again when it is time. If someone does not answer, please call them." : "We do not email donors about turns yet. Please remind them yourself, or ask them to look at this page."}</p></>}
      <section className="stack" style={G("6px")}>
        <h2 style={{ fontSize: 30 }}>{v.members!.length ? donors(v.members!.length) : "No donors yet"}</h2>
        {!v.members!.length && <p className="muted">Share the link with friends, neighbours and colleagues. When someone joins, we plan the turns here. Parents, brothers and sisters should not give to the child.</p>}
        <ul>{v.members!.map((m) => <li key={m.id} className="gift" style={{ flexWrap: "wrap" }}><div className="grow" style={{ minWidth: 150 }}><strong>{m.name}</strong> <span className="muted">{nice(m.group)}</span><div className="muted small">{m.blocked === "too_soon" ? `Can give again on ${dayText(m.rest!, false)}` : m.blocked ? BLOCKED[m.blocked] : "Can give now"}{v.mails && !m.mails && ". Gets no emails, so please call"}</div></div>
          {sure === m.id ? <div className="row"><button className="btn line sm" disabled={busy} onClick={() => void act({ action: "remove", member: m.id })}>Yes, remove</button><button className="text" onClick={() => setSure(null)}>Keep</button></div> : <div className="row">{m.phone && <a className="btn soft sm" href={`tel:${m.phone}`}><Icon name="phone" size={19} />Call</a>}<button className="text" aria-label={`Remove ${m.name}`} onClick={() => setSure(m.id)}>Remove</button></div>}</li>)}</ul>
        {v.members!.length > 0 && <p className="muted small" style={{ marginTop: 8 }}>Before a donor&rsquo;s first turn, ask the hospital to check that their C, E and Kell types suit the child too.</p>}
      </section>
      {edit ? <form className="card stack" style={G("18px")} onSubmit={async (e) => { e.preventDefault(); if (await act({ action: "change", ...f })) setEdit(false); }}>
        <label className="field">Next transfusion<input className="input" type="date" required min={today} max={addDays(today, 60)} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></label>
        <div className="formgrid pair"><label className="field">How often<select className="input" value={f.every} onChange={(e) => setF({ ...f, every: Number(e.target.value) })}>{EVERY.map((n) => <option key={n} value={n}>{n / 7} weeks</option>)}</select></label><label className="field">Units<select className="input" value={f.units} onChange={(e) => setF({ ...f, units: Number(e.target.value) })}>{[1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select></label></div>
        <label className="check"><input type="checkbox" checked={f.open} onChange={(e) => setF({ ...f, open: e.target.checked })} /><span>Show this circle to matching donors near the hospital</span></label>
        <p className="muted small">If you change the date or how often, donors must answer again.</p>
        <div className="row"><button className="btn main sm" disabled={busy}>Save changes</button><button type="button" className="btn line sm" onClick={() => setEdit(false)}>Back</button></div>
      </form> : <div className="row" style={G("20px")}><button className="text" onClick={() => { setF({ next: v.next!, every: v.every, units: v.units, open: v.open }); setEdit(true); }}>Change dates or units</button>{sure === "end" ? <><span>End this circle for everyone? You cannot undo this.</span><button className="btn line sm" disabled={busy} onClick={() => void act({ action: "end" })}>Yes, end it</button><button className="text" onClick={() => setSure(null)}>Keep it</button></> : <button className="text" onClick={() => setSure("end")}>End this circle</button>}</div>}
    </>
  );
}

function headline(v: CircleView) {
  if (v.ended) return "This circle has ended";
  if (!v.turns) return `${donors(Math.max(0, v.want - v.have))} still needed`;
  if (v.coveredAll) return "Planned for the whole year";
  return v.covered ? `Planned until ${dayText(v.covered, false)}` : v.have ? "The next turn has no donor yet" : "Waiting for the first donor";
}

export function CirclePage({ token }: { token: string }) {
  const [v, setV] = useState<CircleView | null>(null), [error, setError] = useState(""), [gone, setGone] = useState(false), [said, setSaid] = useState("");
  const load = useCallback(() => api<CircleView>(`/api/circles/${token}`).then((d) => { setV(d); setError(""); }).catch((e) => { setError(e.message); if (e instanceof ApiError && e.status === 404) setGone(true); }), [token]);
  useEffect(() => { void load(); const back = () => { if (document.visibilityState === "visible") void load(); }; document.addEventListener("visibilitychange", back); return () => document.removeEventListener("visibilitychange", back); }, [load]);
  const send: Send = async (data) => { setError(""); try { setV(await api<CircleView>(`/api/circles/${token}`, "POST", data)); return true; } catch (e) { setError((e as Error).message); return false; } };
  async function share() {
    const url = location.href;
    try { if (navigator.share) await navigator.share({ title: v!.name, text: `A child needs ${nice(v!.group)} blood ${often(v!.every)}. Can you be one of ${v!.want} donors who take turns?`, url }); else { await navigator.clipboard.writeText(url); setSaid("Link copied"); } } catch { /* the person closed the share sheet */ }
  }
  if (gone) return <div className="narrow stack"><h1>We could not find this circle</h1><p className="lead">The link may be incomplete, or the family deleted it.</p><Link className="btn soft" href="/circles">About circles</Link></div>;
  if (!v) return <div className="narrow">{error ? <div className="error" role="alert">{error} <button className="text" onClick={() => void load()}>Try again</button></div> : <p role="status">Opening the circle…</p>}</div>;
  const turn = v.members && v.turns ? v.members.findIndex((m) => v.turns![0]?.people.some((p) => p.member === m.id)) : -1;
  return (
    <div className="wrap home circlepage" style={{ paddingTop: 28, paddingBottom: 72 }}>
      <section className="panel stack circleside" style={G("16px")}>
        <CircleArt want={v.want} have={v.have} group={v.group} turn={turn < 0 ? null : turn} />
        <h2 style={{ fontSize: 32 }} aria-live="polite">{headline(v)}</h2>
        <p className="muted">{!v.ended && `${v.have} of ${donors(v.want)} have joined.`}{v.given > 0 && ` Together they have given ${unit(v.given)}.`}</p>
        {!v.ended && <button className="btn soft" style={{ background: "#fff" }} onClick={() => void share()}><Icon name="share" size={20} />{v.owner ? "Invite donors" : "Share this circle"}</button>}
        {said && <p role="status" className="muted">{said}</p>}
      </section>
      <div className="stack" style={G("28px")}>
        <div className="stack" style={G("8px")}><h1 style={{ fontSize: "clamp(34px, 4vw, 50px)" }}>{v.name}</h1><p className="lead">A child needs {unit(v.units)} of {nice(v.group)} red cells {often(v.every)}, at {v.hospital}.</p></div>
        {error && <p className="error" role="alert">{error}</p>}
        {v.ended && <p>Thank you to everyone who gave. <Link href="/circles">See how circles work</Link></p>}
        {v.join && <Join v={v} send={send} reload={() => void load()} token={token} />}
        {v.me && !v.ended && <><MyTurn v={v} send={send} /><Turns v={v} send={send} /><p className="muted">{v.mails && v.me.mails ? "We email you a week before you can give, and again when it is time." : v.mails ? "Your emails are off, so please look here now and then. You can turn them on in your details." : "We do not email you about turns yet, so please look here or on your page now and then."}</p></>}
        {v.owner && !v.ended && <Family v={v} send={send} />}
        <p className="muted small">Anyone with this link can see this summary. Names, dates and numbers are not shown to them. The hospital tests every unit and decides what the child receives, so a unit may also help someone else. Donors are never paid.</p>
      </div>
    </div>
  );
}
