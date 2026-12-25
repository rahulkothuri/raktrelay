"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { GROUPS, type Group } from "@/lib/blood";
import { GAP_DAYS, istParts, type DonorRow } from "@/lib/matching";
import { Ring, Tag, abo, nice } from "./art";
import { MyCircles } from "./circles";
import { api, backend, dayText, tellSignedIn } from "./client";
import { PlaceInput, type Spot } from "./place-input";
import { SignIn } from "./sign-in";

interface Me {
  user: { email: string } | null; donor: DonorRow | null; donations: { id: number; donated_on: string; place: string }[];
  requests: { share_token: string; blood_group: string; units: number; hospital: string; status: string; created_at: string }[];
  alerts: { token: string; distance_km: number; answer: string | null; requests: { blood_group: string; hospital: string } }[];
  next: string | null; blocked: "paused" | "age" | "first_time" | "weight" | "too_soon" | null; outside: boolean; phone: boolean;
}
const G = (g: string) => ({ "--g": g }) as React.CSSProperties;
const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

async function turnOnPush(): Promise<string> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "This browser cannot show alerts. On an iPhone, add RaktRelay to your home screen first, then open it from there.";
  const { key } = await api<{ key: string | null }>("/api/push");
  if (!key) return "Phone alerts are not switched on yet. We saved your choice.";
  if ((await Notification.requestPermission()) !== "granted") return "Phone alerts are blocked. You can allow them in your browser settings.";
  const reg = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  const raw = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  const { endpoint, keys } = sub.toJSON();
  await api("/api/push", "POST", { endpoint, keys });
  return "";
}

function DonorForm({ donor, phone, onSaved, onCancel }: { donor: DonorRow | null; phone: boolean; onSaved: () => void; onCancel?: () => void }) {
  const [f, setF] = useState({
    first_name: donor?.first_name ?? "", blood_group: donor?.blood_group ?? ("" as Group | ""), sex: donor?.sex ?? ("" as "male" | "female" | ""), birth_year: donor ? String(donor.birth_year) : "", weight_ok: donor?.weight_ok ?? false,
    travel_km: donor?.travel_km ?? 15, quiet_from: donor?.quiet_from ?? 22, quiet_to: donor?.quiet_to ?? 7, wake_if_urgent: donor?.wake_if_urgent ?? false, by_email: donor?.by_email ?? true, by_push: donor?.by_push ?? false, last_donated: "", consent: !!donor,
  });
  const [spot, setSpot] = useState<Spot | null>(donor ? { name: donor.area, lat: Number(donor.lat), lon: Number(donor.lon) } : null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const set = (x: Partial<typeof f>) => setF((v) => ({ ...v, ...x })), today = istParts(Date.now()).day;
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const { last_donated, ...rest } = f;
      await api("/api/donor", "PUT", { ...rest, birth_year: Number(f.birth_year) || undefined, area: spot?.name ?? "", lat: spot?.lat, lon: spot?.lon, paused: donor?.paused ?? false, ...(donor ? {} : { last_donated: last_donated || null }) });
      if (f.by_push && !donor?.by_push) { const problem = await turnOnPush().catch(() => "We could not turn on phone alerts. You can try again later."); if (problem) alert(problem); }
      onSaved();
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }
  return (
    <form className="stack" style={G("24px")} onSubmit={save}>
      <label className="field">First name<input className="input" value={f.first_name} onChange={(e) => set({ first_name: e.target.value })} autoComplete="given-name" required maxLength={40} /><small>The family sees this only after you say yes.</small></label>
      <fieldset><legend><strong>Your blood group</strong></legend><div className="groups" style={{ marginTop: 10 }}>{GROUPS.map((g) => <label key={g}><input type="radio" name="bg" required checked={f.blood_group === g} onChange={() => set({ blood_group: g })} /><span className={abo(g)}>{nice(g)}</span></label>)}</div></fieldset>
      <div className="formgrid">
        <fieldset><legend><strong>Sex</strong></legend><div className="pills" style={{ marginTop: 8 }}>{(["female", "male"] as const).map((s) => <label key={s}><input type="radio" name="sex" required checked={f.sex === s} onChange={() => set({ sex: s })} /><span>{s === "female" ? "Female" : "Male"}</span></label>)}</div><small className="hint">Sets the safe gap: {GAP_DAYS.female} days for women, {GAP_DAYS.male} for men.</small></fieldset>
        <label className="field">Year of birth<input className="input" inputMode="numeric" value={f.birth_year} onChange={(e) => set({ birth_year: e.target.value.replace(/\D/g, "").slice(0, 4) })} required minLength={4} /><small>Donors must be 18 to 65, or up to 60 the first time.</small></label>
        <div className="full"><PlaceInput label="Your area" value={spot} onChange={setSpot} placeholder="Type your area or a landmark" hint="We keep it to about 1 km, never your exact address." /></div>
        <label className="field">How far would you go?<select className="input" value={f.travel_km} onChange={(e) => set({ travel_km: Number(e.target.value) })}>{[5, 10, 15, 25, 40].map((k) => <option key={k} value={k}>Up to {k} km</option>)}</select></label>
        {!donor && <label className="field">Last time you gave blood<input className="input" type="date" max={today} value={f.last_donated} onChange={(e) => set({ last_donated: e.target.value })} /><small>Leave it empty if you never have.</small></label>}
      </div>
      <label className="check"><input type="checkbox" checked={f.weight_ok} onChange={(e) => set({ weight_ok: e.target.checked })} /><span>I weigh 45 kg or more</span></label>
      <fieldset className="stack" style={G("8px")}><legend><strong>How should we reach you?</strong></legend>
        <label className="check"><input type="checkbox" checked={f.by_email} onChange={(e) => set({ by_email: e.target.checked })} /><span>Email</span></label>
        {phone && <label className="check"><input type="checkbox" checked={f.by_push} onChange={(e) => set({ by_push: e.target.checked })} /><span>Alerts on this phone or computer</span></label>}
        <div className="formgrid"><label className="field">Do not disturb from<select className="input" value={f.quiet_from} onChange={(e) => set({ quiet_from: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{clock(h)}</option>)}</select></label><label className="field">Until<select className="input" value={f.quiet_to} onChange={(e) => set({ quiet_to: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{clock(h)}</option>)}</select></label></div>
        <label className="check"><input type="checkbox" checked={f.wake_if_urgent} onChange={(e) => set({ wake_if_urgent: e.target.checked })} /><span>You may wake me when blood is needed right now</span></label>
      </fieldset>
      {!donor && <label className="check"><input type="checkbox" required checked={f.consent} onChange={(e) => set({ consent: e.target.checked })} /><span>RaktRelay may keep these details to match me with patients nearby. I can stop or delete everything at any time. <Link href="/privacy">Privacy</Link></span></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button className="btn main" disabled={busy}>{busy ? "Saving…" : donor ? "Save changes" : "Become a donor"}</button>{onCancel && <button type="button" className="btn line" onClick={onCancel}>Back</button>}</div>
    </form>
  );
}

function AddDonation({ onSaved }: { onSaved: () => void }) {
  const today = istParts(Date.now()).day, [open, setOpen] = useState(false), [day, setDay] = useState(today), [place, setPlace] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  if (!open) return <button className="btn soft sm" style={{ alignSelf: "start" }} onClick={() => setOpen(true)}>Add a donation</button>;
  return (
    <form className="card stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await api("/api/donations", "POST", { donated_on: day, place }); setOpen(false); setPlace(""); onSaved(); } catch (err) { setError((err as Error).message); } setBusy(false); }}>
      <label className="field">Day<input className="input" type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} /></label>
      <label className="field">Where<input className="input" required maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Blood centre or camp" /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button className="btn main sm" disabled={busy}>Save donation</button><button type="button" className="btn line sm" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

const BLOCK = { paused: ["Alerts are paused", "Turn them on when you are ready."], age: ["You can help in other ways", "Donors must be between 18 and 65. You can still share camps with others."], first_time: ["Have you given blood before?", "After 60, only people who have given before can donate. If you have, add your last donation on this page."], weight: ["We are not asking you yet", "Donors must weigh 45 kg or more. Change this in your details if it is wrong."] } as const;

function Home({ me, reload }: { me: Me & { donor: DonorRow }; reload: () => void }) {
  const d = me.donor, [edit, setEdit] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (edit) return <div className="narrow stack" style={G("24px")}><h1>Your details</h1><DonorForm donor={d} phone={me.phone} onSaved={() => { setEdit(false); reload(); }} onCancel={() => setEdit(false)} /></div>;
  const gap = GAP_DAYS[d.sex], today = istParts(Date.now()).day, left = me.next ? Math.max(0, Math.round((Date.parse(me.next) - Date.parse(today)) / 864e5)) : 0;
  async function act(fn: () => Promise<unknown>) { setBusy(true); setError(""); try { await fn(); reload(); } catch (e) { setError((e as Error).message); } setBusy(false); }
  const pause = () => act(() => api("/api/donor", "PUT", { ...d, lat: Number(d.lat), lon: Number(d.lon), paused: !d.paused, consent: true }));
  const waiting = me.alerts.filter((a) => a.answer === null), going = me.alerts.filter((a) => a.answer === "yes");
  return (
    <div className="wrap stack" style={{ ...G("28px"), paddingTop: 28, paddingBottom: 72 }}>
      <div className="row" style={{ ...G("18px"), justifyContent: "space-between" }}><h1>Hello, {d.first_name}</h1><Tag group={d.blood_group} size={64} /></div>
      {[...waiting, ...going].map((a) => <Link key={a.token} href={`/a/${a.token}`} className="card row" style={{ textDecoration: "none", borderColor: "var(--liquid)" }}><Tag group={a.requests.blood_group} /><div className="grow" style={{ minWidth: 200 }}><strong style={{ fontSize: 20 }}>{a.answer ? "You said you are coming" : "Someone near you needs blood"}</strong><div className="muted">{a.requests.hospital}, {Number(a.distance_km)} km away</div></div><span className={`btn sm ${a.answer ? "soft" : "main"}`}>{a.answer ? "Open" : "Answer"}</span></Link>)}
      <MyCircles />
      <div className="home">
        <div className="stack" style={G("28px")}>
          <section className="panel row" style={G("22px")}>
            {me.blocked && me.blocked !== "too_soon" ? <div><h2 style={{ fontSize: 30 }}>{BLOCK[me.blocked][0]}</h2><p className="muted" style={{ marginTop: 6 }}>{BLOCK[me.blocked][1]}</p></div>
              : left > 0 ? <><Ring part={(gap - left) / gap} label={String(left)} sub={left === 1 ? "day" : "days"} /><div className="grow" style={{ minWidth: 190 }}><h2 style={{ fontSize: 30 }}>You can give again on {dayText(me.next!, false)}</h2><p className="muted" style={{ marginTop: 6 }}>We will not ask you until then. Rest well.</p></div></>
              : <><Ring part={1} label="Ready" sub="to give" /><div className="grow" style={{ minWidth: 190 }}><h2 style={{ fontSize: 30 }}>You can give now</h2><p className="muted" style={{ marginTop: 6 }}>We ask when someone within {d.travel_km} km of {d.area} needs you.</p></div></>}
          </section>
          {!me.outside && <p className="note">Email and phone alerts are not switched on yet. For now, requests near you appear on this page.</p>}
          {me.outside && !d.by_email && !d.email_problem && !(me.phone && d.by_push) && <p className="note">Emails are off, so you will see requests only on this page. You can turn emails on in your details.</p>}
          {d.email_problem && <p className="note">{d.email_problem === "bounced" ? "Our emails to you came back, so we stopped sending them. You will still see requests on this page." : "An email from us was marked as spam, so we stopped sending them. You can turn emails back on in your details."}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row"><button className="btn line sm" onClick={() => setEdit(true)}>Change my details</button><button className="btn line sm" disabled={busy} onClick={() => void pause()}>{d.paused ? "Turn alerts on" : "Pause alerts"}</button></div>
          {me.requests.length > 0 && <section className="stack" style={G("8px")}><h2 style={{ fontSize: 30 }}>Your requests</h2><ul>{me.requests.map((r) => <li key={r.share_token} className="gift"><div><strong>{r.units} {r.units === 1 ? "unit" : "units"} of {nice(r.blood_group)}</strong><div className="muted">{r.hospital}</div></div><Link className="btn line sm" href={`/r/${r.share_token}`}>{r.status === "open" ? "Open" : "See"}</Link></li>)}</ul></section>}
        </div>
        <section className="stack">
          <h2 style={{ fontSize: 34 }}>{me.donations.length ? `You have given ${me.donations.length} ${me.donations.length === 1 ? "time" : "times"}` : "Your donations"}</h2>
          {me.donations.length === 0 && <p className="muted">After you give blood, add it here. We use the date to work out when it is safe to ask you again.</p>}
          <AddDonation onSaved={reload} />
          <ul>{me.donations.map((x) => <li key={x.id} className="gift"><div><strong>{dayText(x.donated_on)}</strong><div className="muted">{x.place}</div></div><button className="text" disabled={busy} aria-label={`Remove the donation of ${dayText(x.donated_on)}`} onClick={() => void act(() => api("/api/donations", "DELETE", { id: x.id }))}>Remove</button></li>)}</ul>
          <Link className="text" href="/camps">Find a camp</Link>
        </section>
      </div>
      <Account email={me.user!.email} />
    </div>
  );
}
function Account({ email }: { email: string }) {
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const out = async () => { await backend().auth.signOut(); tellSignedIn(false); location.assign("/"); };
  return (
    <section className="stack" style={{ ...G("8px"), borderTop: "1px solid var(--line)", paddingTop: 20 }}>
      <p className="muted">Signed in as {email}</p>
      <div className="row" style={G("22px")}><button className="text" onClick={() => void out()}>Sign out</button>{!sure && <button className="text" onClick={() => setSure(true)}>Delete my account</button>}</div>
      {sure && <div className="card stack" style={{ maxWidth: 520 }}><p>This deletes your details, donations, requests, camps, circles and sign-ups. It cannot be undone.</p><div className="row"><button className="btn line sm" disabled={busy} onClick={async () => { setBusy(true); try { await api("/api/me", "DELETE"); await out(); } catch (e) { setError((e as Error).message); setBusy(false); } }}>Delete everything</button><button className="btn soft sm" onClick={() => setSure(false)}>Keep my account</button></div>{error && <p role="alert">{error}</p>}</div>}
    </section>
  );
}

export function Donate() {
  const router = useRouter(), [me, setMe] = useState<Me | null>(null), [error, setError] = useState("");
  /** Someone who came from a circle goes back to it once their details are saved. */
  const joined = () => { let to: string | null = null; try { to = sessionStorage.getItem("rr-back"); sessionStorage.removeItem("rr-back"); } catch { /* private mode */ } if (to && /^\/g\/[\w-]+$/.test(to)) router.push(to); else load(); };
  const load = useCallback(() => { api<Me>("/api/me").then((m) => { setMe(m); setError(""); }).catch((e) => setError(e.message)); }, []);
  useEffect(load, [load]);
  if (!me) return <div className="narrow">{error ? <div className="error" role="alert">{error} <button className="text" onClick={load}>Try again</button></div> : <p role="status">Opening your page…</p>}</div>;
  if (!me.user) return <div className="narrow stack" style={G("22px")}><h1>Give blood when someone near you needs it</h1><p className="lead">You choose how far you will go and when we may ask. We work out when it is safe for you to give again.</p><div className="panel"><SignIn why="Sign in or join with your email. There is no password to remember." onDone={load} /></div></div>;
  if (!me.donor) return <div className="narrow stack" style={G("22px")}><h1>Tell us a little about you</h1><p className="lead">It takes about a minute.</p><MyCircles /><DonorForm donor={null} phone={me.phone} onSaved={joined} /><Account email={me.user.email} />{me.requests.length > 0 && <Link className="text" href={`/r/${me.requests[0]!.share_token}`}>Open my latest request</Link>}</div>;
  return <Home me={me as Me & { donor: DonorRow }} reload={load} />;
}
