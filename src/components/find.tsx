"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { COMPONENTS, GROUPS, type Component } from "@/lib/blood";
import type { Needed } from "@/lib/matching";
import type { Freshness, Match, SearchResult } from "@/lib/search";
import { STATES } from "@/lib/states";
import { Icon, abo, nice } from "./art";
import { ApiError, api, backend } from "./client";
import { AreaMap } from "./map";
import { EMPTY, NEEDED, PART, loadNeed, saveNeed, units, type Need } from "./need";
import { PlaceInput } from "./place-input";
import { SignIn } from "./sign-in";

const FRESH: Record<Freshness, [string, string]> = { live: ["Live feed", "ok"], today: ["Updated today", "info"], this_week: ["This week, call first", "warn"], old: ["Old, call first", "warn"] };
const maps = (m: Match) => `https://www.google.com/maps/dir/?api=1&destination=${m.distanceReliable && m.lat !== null ? `${m.lat},${m.lon}` : encodeURIComponent(`${m.name}, ${m.address}`)}`;

function Result({ m, best, near }: { m: Match; best: boolean; near: string | null }) {
  const [text, tone] = FRESH[m.freshness], total = m.units.reduce((n, u) => n + u.count, 0), other = m.units.filter((u) => !u.exact);
  return (
    <li className={best ? "card result best" : "card result"}>
      <div className="num">{total}<small>{total === 1 ? "unit" : "units"}</small></div>
      <div><strong style={{ fontSize: 19, lineHeight: 1.3 }}>{m.name}</strong><div className="muted">{m.distanceKm !== null && near ? `${m.distanceReliable ? "" : "About "}${m.distanceKm} km from ${near}` : m.address}</div></div>
      <span className={`chip ${tone}`}>{text}</span>
      {other.length > 0 && <p className="muted small" style={{ gridColumn: "1 / -1" }}>Includes {other.map((u) => `${u.count} ${nice(u.group)}`).join(", ")}, which can also be given.</p>}
      <div className="acts">
        {m.phones[0] ? <a className="btn soft sm" href={`tel:${m.phones[0]}`}><Icon name="phone" size={19} />{m.phones[0].replace("+91", "0")}</a> : <span className="muted small">No phone number is listed</span>}
        <a className="btn line sm" href={maps(m)} target="_blank" rel="noreferrer"><Icon name="pin" size={19} />Directions</a>
      </div>
    </li>
  );
}

export function Find({ go }: { go: boolean }) {
  const router = useRouter(), top = useRef<HTMLDivElement>(null);
  const [need, setNeed] = useState<Need>(EMPTY), [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [found, setFound] = useState<SearchResult | null>(null), [km, setKm] = useState(40), [more, setMore] = useState(false);
  const [ask, setAsk] = useState<"" | "signin" | "sending">("");
  const set = (x: Partial<Need>) => setNeed((n) => { const v = { ...n, ...x }; saveNeed(v); return v; });

  async function search(n: Need, radiusKm = 40) {
    if (!n.spot && !n.stateCode) { setError("Add the hospital, or choose a state."); return; }
    setError(""); setBusy("Checking blood centres. This can take up to 20 seconds."); setKm(radiusKm); setMore(false);
    try {
      setFound(await api<SearchResult>("/api/search", "POST", { group: n.group, component: n.component, unitsNeeded: n.units, ...(n.spot ? { lat: n.spot.lat, lon: n.spot.lon, radiusKm } : { stateCode: n.stateCode }) }));
      requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }
  useEffect(() => { const n = loadNeed(); setNeed(n); setReady(true); if (go && n.spot) void search(n); /* only on arrival */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function here() {
    setError(""); setBusy("Getting your location…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setBusy(""); set({ spot: { name: "My location", lat: p.coords.latitude, lon: p.coords.longitude }, stateCode: null }); },
      () => { setBusy(""); setError("We could not get your location. Type the hospital name instead."); }, { timeout: 10_000, maximumAge: 300_000 });
  }
  async function send() {
    const n = loadNeed();
    if (!n.spot) return;
    setAsk("sending"); setError("");
    try {
      const { token } = await api<{ token: string }>("/api/requests", "POST", { group: n.group, component: n.component, units: n.units, hospital: n.spot.name, lat: n.spot.lat, lon: n.spot.lon, needed: n.needed });
      router.push(`/r/${token}`);
    } catch (e) { setAsk(e instanceof ApiError && e.status === 401 ? "signin" : ""); if (!(e instanceof ApiError && e.status === 401)) setError((e as Error).message); }
  }
  async function start() { const { data } = await backend().auth.getSession(); if (data.session) void send(); else setAsk("signin"); }

  const enough = found?.matches.filter((m) => m.enough).length ?? 0, shown = found ? found.matches.slice(0, more ? 40 : 6) : [], here2 = need.spot?.name === "My location";

  const form = (
    <form className="stack" style={{ "--g": "22px" } as React.CSSProperties} onSubmit={(e) => { e.preventDefault(); void search(need); }}>
      <h1>What do you need?</h1>
      <fieldset className="stack" style={{ "--g": "10px" } as React.CSSProperties}><legend><strong>Patient&rsquo;s blood group</strong></legend>
        <div className="groups" style={{ marginTop: 10 }}>{GROUPS.map((g) => <label key={g}><input type="radio" name="g" checked={need.group === g} onChange={() => set({ group: g })} /><span className={abo(g)}>{nice(g)}</span></label>)}</div>
        <small className="hint">Oh+ and Oh&minus; are the rare Bombay group.</small>
      </fieldset>
      <div className="formgrid">
        <label className="field">What to look for<select className="input" value={need.component} onChange={(e) => set({ component: e.target.value as Component })}>{Object.entries(COMPONENTS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select></label>
        <label className="field">Units<select className="input" value={need.units} onChange={(e) => set({ units: Number(e.target.value) })}>{Array.from({ length: 20 }, (_, i) => <option key={i}>{i + 1}</option>)}</select></label>
      </div>
      <div className="stack" style={{ "--g": "8px" } as React.CSSProperties}>
        <PlaceInput label="Hospital" value={need.spot} onChange={(spot) => set({ spot, ...(spot ? { stateCode: null } : {}) })} placeholder="Type the hospital name" />
        <button type="button" className="text" style={{ alignSelf: "start" }} onClick={here}>Use my location instead</button>
      </div>
      {!need.spot && <label className="field">Or search a whole state<select className="input" value={need.stateCode ?? ""} onChange={(e) => set({ stateCode: Number(e.target.value) || null })}><option value="">Choose a state</option>{STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>}
      <fieldset><legend><strong>When is it needed?</strong></legend><div className="pills" style={{ marginTop: 10 }}>{(Object.keys(NEEDED) as Needed[]).map((k) => <label key={k}><input type="radio" name="when" checked={need.needed === k} onChange={() => set({ needed: k })} /><span>{NEEDED[k]}</span></label>)}</div></fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn main" disabled={!!busy || !ready}>{busy ? "Checking…" : "Find blood"}</button>
      {busy && <p className="muted" role="status">{busy}</p>}
    </form>
  );
  if (!found) return <div className="narrow">{form}</div>;

  const results = (
    <div className="stack" ref={top} style={{ "--g": "20px", scrollMarginTop: 12 } as React.CSSProperties}>
      <div className="row" style={{ justifyContent: "space-between" }}><p className="muted">{units(need.units)} of {nice(need.group)} {PART[need.component]}, {need.spot ? (here2 ? "near you" : `near ${need.spot.name}`) : STATES.find(([c]) => c === need.stateCode)?.[1]}</p><button className="text" onClick={() => { setFound(null); setAsk(""); setError(""); }}>Change</button></div>
      <h1 style={{ fontSize: "clamp(31px, 3.4vw, 42px)" }}>{enough ? `${found.totalMatches > 40 ? "More than " : ""}${enough} ${enough === 1 ? "centre lists" : "centres list"} enough blood` : found.matches.length ? "No single centre lists enough" : "No centre lists this blood here"}</h1>
      {found.missingStates.length > 0 && <p className="note">Part of the government list did not answer, so some centres may be missing.</p>}
      {found.staleSource && <p className="note">The government list is slow right now, so this may be a few hours old. Call before you go.</p>}
      <section className="panel stack">
        {ask === "signin" ? <><h2 style={{ fontSize: 28 }}>One step before we ask donors</h2><SignIn why="We need a real email for each request, so donors are never sent out for a fake one." onDone={() => void send()} /></>
          : <><h2 style={{ fontSize: 28 }}>Don&rsquo;t wait on one place</h2><p className="muted">Stock can run out before you arrive. Donors nearby can be asked at the same time.</p>
            {need.spot ? <button className="btn main" style={{ alignSelf: "start" }} disabled={ask === "sending"} onClick={() => void start()}>{ask === "sending" ? "Asking donors…" : "Ask nearby donors too"}</button> : <p><strong>Add the hospital first.</strong> Donors need to know where to go. <button className="text" onClick={() => setFound(null)}>Add hospital</button></p>}</>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <ul className="stack" style={{ "--g": "12px" } as React.CSSProperties}>{shown.map((m, i) => <Result key={m.id} m={m} best={i === 0} near={need.spot ? (here2 ? "you" : "the hospital") : null} />)}</ul>
      {found.matches.length > shown.length && <button className="btn line" onClick={() => setMore(true)}>Show {found.matches.length - shown.length} more</button>}
      {need.spot && km < 100 && <button className="btn line" disabled={!!busy} onClick={() => void search(need, 100)}>{busy ? "Checking…" : "Look up to 100 km away"}</button>}
      <p className="muted small">We checked {found.centresChecked} centres on eRaktKosh. The blood centre decides what is safe to give.</p>
    </div>
  );
  if (!need.spot) return <div className="narrow">{results}</div>;
  return (
    <div className="split">
      <div className="side">{results}</div>
      <AreaMap lat={need.spot.lat} lon={need.spot.lon} label="Map of blood centres with stock" pins={found.matches.filter((m) => m.lat !== null && m.distanceReliable).slice(0, 6).reverse().map((m) => ({ lat: m.lat!, lon: m.lon!, label: String(m.units.reduce((n, u) => n + u.count, 0)), old: m.freshness === "old" }))} />
    </div>
  );
}
