"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { GROUPS, type Group } from "@/lib/blood";
import { GOV_FORM, JOBS, hourText, kindOf } from "@/lib/host";
import type { CampView, NearCentre } from "@/lib/server/host";
import { Icon, nice } from "./art";
import { ApiError, api, weekDay } from "./client";
import { Bags } from "./host";
import { AreaMap } from "./map";
import { SignIn } from "./sign-in";

const G = (g: string) => ({ "--g": g }) as CSSProperties;
type Send = (data: object) => Promise<boolean>;
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

function Join({ v, send, token }: { v: CampView; send: Send; token: string }) {
  const [edit, setEdit] = useState(false), [name, setName] = useState(""), [group, setGroup] = useState<Group | "" | "unknown">(""), [hour, setHour] = useState<number | null>(v.mine?.hour ?? null), [fit, setFit] = useState(false), [signin, setSignin] = useState(false), [busy, setBusy] = useState(false);
  // A donor who is already signed in should not type their name and group again.
  useEffect(() => { api<{ donor?: { first_name: string; blood_group: Group } | null }>("/api/me").then((m) => { if (m.donor) { setName((n) => n || m.donor!.first_name); setGroup((g) => g || m.donor!.blood_group); } }).catch(() => {}); }, []);
  async function go() {
    setBusy(true);
    try { if (await send({ action: "join", first_name: name, blood_group: group === "unknown" ? null : group, hour, fit })) { setEdit(false); setSignin(false); } }
    catch (e) { if (e instanceof ApiError && e.status === 401) setSignin(true); }
    setBusy(false);
  }
  if (v.mine && !edit) return (
    <section className="panel stack" style={G("14px")}>
      <h2 style={{ fontSize: 30 }}>You are signed up for {hourText(v.mine.hour)}</h2>
      <p>Eat something, drink water, and bring a photo ID. Look at this page again before you leave, because plans can change.</p>
      <div className="row"><a className="btn soft sm" style={{ background: "#fff" }} href={`/api/host/${token}/calendar`}><Icon name="cal" size={20} />Add to my calendar</a><button className="btn line sm" onClick={() => { setHour(v.mine!.hour); setEdit(true); }}>Change my time</button><button className="text" disabled={busy} onClick={async () => { setBusy(true); await send({ action: "leave" }).catch(() => {}); setHour(null); setBusy(false); }}>I cannot come</button></div>
    </section>
  );
  if (signin) return <section className="panel stack"><h2 style={{ fontSize: 28 }}>One step to keep your place</h2><SignIn why="We need your email, so your place is real and you can change it later." onDone={() => void go()} /></section>;
  return (
    <form className="panel stack" style={G("20px")} onSubmit={(e: FormEvent) => { e.preventDefault(); void go(); }}>
      <h2 style={{ fontSize: 30 }}>{v.mine ? "Change your time" : "Give blood at this camp"}</h2>
      <fieldset><legend><strong>When will you come?</strong></legend><Bags name="hour" value={hour} onPick={setHour} hours={v.slots.map((s) => { const size = Math.ceil(v.expected / (v.to - v.from)), full = s.left === 0 && v.mine?.hour !== s.hour; return { hour: s.hour, full: 1 - s.left / size, note: full ? "Full" : `${s.left} left`, off: full }; })} /></fieldset>
      <div className="formgrid">
        <label className="field">First name<input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" required maxLength={40} /></label>
        <label className="field">Blood group<select className="input" required value={group} onChange={(e) => setGroup(e.target.value as Group | "unknown")}><option value="">Choose</option>{GROUPS.map((g) => <option key={g} value={g}>{nice(g)}</option>)}<option value="unknown">I do not know</option></select></label>
      </div>
      <label className="check"><input type="checkbox" required checked={fit} onChange={(e) => setFit(e.target.checked)} /><span>I am 18 to 65 (up to 60 if it is my first time), weigh 45 kg or more, and on that day it will be at least 90 days (men) or 120 days (women) since I last gave blood</span></label>
      <div className="row"><button className="btn main" disabled={busy}>{busy ? "Saving…" : v.mine ? "Save my time" : "Keep me a place"}</button>{v.mine && <button type="button" className="btn line" onClick={() => setEdit(false)}>Keep {hourText(v.mine.hour)}</button>}</div>
      <p className="muted small">Only the organiser sees your first name, blood group and time. The camp doctor checks your health first and decides.</p>
    </form>
  );
}

function Centres({ v, send, token }: { v: CampView; send: Send; token: string }) {
  const [list, setList] = useState<NearCentre[] | null>(null), [error, setError] = useState(""), [pick, setPick] = useState(""), [more, setMore] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(() => { setError(""); api<{ centres: NearCentre[] }>(`/api/host/${token}`, "POST", { action: "centres" }).then((r) => setList(r.centres)).catch((e) => setError(e.message)); }, [token]);
  useEffect(load, [load]);
  const say = async (data: object) => { setBusy(true); await send(data).catch(() => {}); setBusy(false); setPick(""); };
  return (
    <section className="stack" style={G("14px")}>
      <h2 style={{ fontSize: 30 }}>First, call a blood centre</h2>
      <p>Say this: &ldquo;We want to host a blood camp at {v.venue.split(",")[0]} on {weekDay(v.day)}, {hourText(v.from)} to {hourText(v.to)}. We expect about {v.expected} people. Can you send a team?&rdquo;</p>
      <p className="muted">These are the nearest government, Red Cross and charitable centres. Only these may hold a camp.</p>
      {error ? <div className="error" role="alert">{error} <button className="text" onClick={load}>Try again</button></div> : !list ? <p role="status" className="muted">Finding blood centres near the camp…</p> : list.length === 0 ? <p>We found no such centre within 60 km. The government form below reaches centres further away.</p>
        : <ul className="stack" style={G("12px")}>{list.slice(0, more ? 12 : 4).map((c) => <li key={c.id} className="card stack" style={G("10px")}>
          <div><strong>{c.name}</strong><div className="muted">{kindOf(c.type)}, {c.exact ? "" : "about "}{c.km} km away</div></div>
          {pick === c.id ? <div className="stack" style={G("10px")}><p>Did {c.name} say yes to {weekDay(v.day)}? Everyone will see their name and number on this page.</p><div className="row"><button className="btn main sm" disabled={busy} onClick={() => void say({ action: "confirm", centre_id: c.id })}>Yes, they agreed</button><button className="btn line sm" onClick={() => setPick("")}>Not yet</button></div></div>
            : <div className="row">{c.phones[0] ? <a className="btn soft sm" href={`tel:${c.phones[0]}`}><Icon name="phone" size={19} />Call</a> : <span className="muted">No phone number listed</span>}<button className="btn line sm" onClick={() => setPick(c.id)}>They agreed</button></div>}
        </li>)}</ul>}
      {list && list.length > 4 && !more && <button className="btn line" onClick={() => setMore(true)}>Show {list.length - 4} more</button>}
      <p className="muted">You can also send your plan through the <a href={GOV_FORM} target="_blank" rel="noreferrer">government camp form</a>.</p>
    </section>
  );
}

function Organiser({ v, send, token }: { v: CampView; send: Send; token: string }) {
  const [busy, setBusy] = useState(false), [sure, setSure] = useState("");
  const done = v.done ?? [], groups = new Map<string, number>();
  for (const p of v.people ?? []) groups.set(p.group ?? "", (groups.get(p.group ?? "") ?? 0) + 1);
  const act = async (data: object) => { setBusy(true); await send(data).catch(() => {}); setBusy(false); setSure(""); };
  return (
    <>
      {v.status === "planning" && <Centres v={v} send={send} token={token} />}
      <section className="stack" style={G("6px")}>
        <h2 style={{ fontSize: 30 }}>Get the place ready</h2>
        <p className="muted" role="status">{done.length === JOBS.length ? "Everything is ready." : `${done.length} of ${JOBS.length} done`}</p>
        {JOBS.map(([id, words]) => <label key={id} className="check"><input type="checkbox" disabled={busy} checked={done.includes(id)} onChange={(e) => void act({ action: "done", done: e.target.checked ? [...done, id] : done.filter((x) => x !== id) })} /><span>{words}</span></label>)}
      </section>
      <section className="stack" style={G("12px")}>
        <h2 style={{ fontSize: 30 }}>{v.count ? `${people(v.count)} signed up` : "Nobody has signed up yet"}</h2>
        {v.count === 0 && <p className="muted">Share this page in your groups, or print the poster.</p>}
        {groups.size > 0 && <div className="row" style={G("8px")}>{[...groups].sort((a, b) => b[1] - a[1]).map(([g, n]) => <span key={g} className="chip">{g ? nice(g) : "Not known"}: {n}</span>)}</div>}
        {v.count > 0 && <details><summary>See who is coming</summary><ul>{v.people!.map((p, i) => <li key={i} className="gift"><span><strong>{p.name}</strong> <span className="muted">{p.group ? nice(p.group) : "group not known"}</span></span><span>{hourText(p.hour)}</span></li>)}</ul></details>}
      </section>
      <div className="row" style={G("20px")}>
        {v.status === "confirmed" && (sure === "centre" ? <><span>Remove {v.centre!.name} from this camp?</span><button className="btn line sm" disabled={busy} onClick={() => void act({ action: "unconfirm" })}>Yes, remove</button><button className="text" onClick={() => setSure("")}>Keep it</button></> : <button className="text" onClick={() => setSure("centre")}>The blood centre changed</button>)}
        {sure === "cancel" ? <><span>Cancel the whole camp? {v.count > 0 && "People who signed up will see it here, but we do not email them. "}You cannot undo this.</span><button className="btn line sm" disabled={busy} onClick={() => void act({ action: "cancel" })}>Yes, cancel it</button><button className="text" onClick={() => setSure("")}>Keep the camp</button></> : <button className="text" onClick={() => setSure("cancel")}>Cancel this camp</button>}
      </div>
    </>
  );
}

export function CampPage({ token }: { token: string }) {
  const [v, setV] = useState<CampView | null>(null), [error, setError] = useState(""), [gone, setGone] = useState(false), [said, setSaid] = useState("");
  const load = useCallback(() => api<CampView>(`/api/host/${token}`).then((d) => { setV(d); setError(""); }).catch((e) => { setError(e.message); if (e instanceof ApiError && e.status === 404) setGone(true); }), [token]);
  useEffect(() => { void load(); const back = () => { if (document.visibilityState === "visible") void load(); }; document.addEventListener("visibilitychange", back); return () => document.removeEventListener("visibilitychange", back); }, [load]);
  /** Shows any refusal on the page. A missing sign-in is passed on, so the form can ask for it. */
  const send: Send = async (data) => {
    setError("");
    try { setV(await api<CampView>(`/api/host/${token}`, "POST", data)); return true; } catch (e) { if (e instanceof ApiError && e.status === 401) throw e; setError((e as Error).message); return false; }
  };
  async function share() {
    const url = location.href;
    try { if (navigator.share) await navigator.share({ title: `${v!.title} blood camp`, text: `Give blood on ${weekDay(v!.day)} at ${v!.venue.split(",")[0]}. Choose your time here:`, url }); else { await navigator.clipboard.writeText(url); setSaid("Link copied"); } } catch { /* the person closed the share sheet */ }
  }
  if (gone) return <div className="narrow stack"><h1>We could not find this camp</h1><p className="lead">The link may be incomplete, or the organiser deleted it.</p><Link className="btn soft" href="/camps">See other camps</Link></div>;
  if (!v) return <div className="narrow">{error ? <div className="error" role="alert">{error} <button className="text" onClick={() => void load()}>Try again</button></div> : <p role="status">Opening the camp…</p>}</div>;
  const live = !v.over && v.status !== "cancelled";
  const [chip, words] = v.status === "cancelled" ? ["chip warn", "Cancelled"] : v.over ? ["chip", "This camp is over"] : v.status === "confirmed" ? ["chip ok", "Blood centre agreed"] : ["chip warn", "Not confirmed yet"];
  return (
    <div className="split">
      <div className="side right stack" style={{ ...G("26px"), order: 1 }}>
        <div className="stack" style={G("12px")}>
          <span className={chip} style={{ alignSelf: "start" }}>{words}</span>
          <h1 style={{ fontSize: "clamp(33px, 3.8vw, 48px)" }}>{v.title} blood camp</h1>
          <p style={{ fontSize: 20, fontWeight: 600 }}>{weekDay(v.day)}, {hourText(v.from)} to {hourText(v.to)}</p>
          <p className="muted">{v.venue}</p>
          <div className="row"><button className="btn soft sm" onClick={() => void share()}><Icon name="share" size={20} />Share</button><a className="btn line sm" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lon}`}>Directions</a>{v.owner && live && <Link className="btn line sm" href={`/c/${token}/poster`}>Print a poster</Link>}</div>
          {said && <p role="status" className="muted">{said}</p>}
        </div>
        {v.status === "cancelled" && <p className="note">The organiser cancelled this camp, so please do not travel. <Link href="/camps">Find another camp</Link></p>}
        {v.over && v.status !== "cancelled" && <p>If you gave blood here, <Link href="/donate">add it on your page</Link>, so we know when to let you rest.</p>}
        {live && v.status === "planning" && !v.owner && <p className="note">No blood centre has agreed yet. You can sign up to show there is interest, but please do not travel until this page says a centre has agreed.</p>}
        {live && v.centre && <div className="card row"><div className="grow" style={{ minWidth: 190 }}><strong>{v.centre.name}</strong><div className="muted">Collects the blood, as told to us by the organiser</div></div>{v.centre.phones[0] && <a className="btn soft sm" href={`tel:${v.centre.phones[0]}`}><Icon name="phone" size={19} />Call to check</a>}</div>}
        {error && <p className="error" role="alert">{error}</p>}
        {live && v.owner && <Organiser v={v} send={send} token={token} />}
        {live && <Join v={v} send={send} token={token} />}
        <p className="muted small">This page was made by a RaktRelay user and is not from the government list. Anyone with the link can open it. Donors are never paid.</p>
      </div>
      <AreaMap lat={v.lat} lon={v.lon} label={`Map around ${v.venue}`} />
    </div>
  );
}
