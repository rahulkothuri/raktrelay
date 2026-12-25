"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { EXPECTED, MAX_DAYS_AHEAD, hourText, plan } from "@/lib/host";
import { addDays, istParts } from "@/lib/matching";
import { Icon } from "./art";
import { ApiError, api, backend, dayText } from "./client";
import { PlaceInput, type Spot } from "./place-input";
import { SignIn } from "./sign-in";

const G = (g: string) => ({ "--g": g }) as CSSProperties;
const HOURS = Array.from({ length: 15 }, (_, i) => i + 6);

/** One small bag for each hour. It fills as people sign up. */
export function Bags({ hours, name, value, onPick }: { hours: { hour: number; full: number; note: string; off?: boolean }[]; name?: string; value?: number | null; onPick?: (h: number) => void }) {
  return <div className="bags">{hours.map((h) => {
    const inside = <><span className="bagslot" style={{ "--full": h.full } as CSSProperties}><b>{h.hour % 12 || 12}</b>{h.hour < 12 ? "am" : "pm"}</span><small>{h.note}</small></>;
    return onPick ? <label key={h.hour}><input type="radio" name={name} required checked={value === h.hour} disabled={h.off} onChange={() => onPick(h.hour)} aria-label={`${hourText(h.hour)}, ${h.note}`} />{inside}</label> : <div key={h.hour}>{inside}</div>;
  })}</div>;
}

export function HostForm() {
  const router = useRouter(), [today, setToday] = useState("");
  const [title, setTitle] = useState(""), [spot, setSpot] = useState<Spot | null>(null), [day, setDay] = useState(""), [from, setFrom] = useState(9), [to, setTo] = useState(14), [expected, setExpected] = useState(100);
  const [others, setOthers] = useState<{ count: number; district: string } | null>(null), [step, setStep] = useState<"" | "signin" | "saving">(""), [error, setError] = useState("");
  useEffect(() => setToday(istParts(Date.now()).day), []);
  useEffect(() => {
    setOthers(null);
    if (!spot || !/^20\d\d-/.test(day)) return;
    let live = true;
    api<{ others: typeof others }>("/api/host/check", "POST", { lat: spot.lat, lon: spot.lon, near: spot.near ?? spot.name, day }).then((r) => { if (live) setOthers(r.others); }).catch(() => {});
    return () => { live = false; };
  }, [spot, day]);
  const p = plan(expected, from, to);

  async function make() {
    setStep("saving"); setError("");
    try {
      const { token } = await api<{ token: string }>("/api/host", "POST", { title, venue: (spot?.near ?? spot?.name)?.replace(/, India$/, ""), short: spot?.name, lat: spot?.lat, lon: spot?.lon, day, from, to, expected });
      router.push(`/c/${token}`);
    } catch (e) { const signin = e instanceof ApiError && e.status === 401; setStep(signin ? "signin" : ""); if (!signin) setError((e as Error).message); }
  }
  async function start() {
    if (!spot) { setError("Please choose the place from the list."); return; }
    setError("");
    const { data } = await backend().auth.getSession().catch(() => ({ data: { session: null } }));
    if (data.session) void make(); else setStep("signin");
  }
  return (
    <div className="wrap stack" style={{ ...G("26px"), paddingTop: 28, paddingBottom: 72 }}>
      <div className="stack" style={G("10px")}><h1>Host a blood camp</h1><p className="lead">You bring the place and the people. A licensed blood centre brings the doctor, the nurses and the equipment.</p></div>
      <div className="home">
        <form className="stack" style={G("22px")} onSubmit={(e) => { e.preventDefault(); void start(); }}>
          <label className="field">Who is hosting?<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={80} placeholder="College, company, temple or housing society" /></label>
          <PlaceInput label="Where?" value={spot} onChange={setSpot} placeholder="Type the building or area" hint="A clean, airy hall with steady electricity works best." />
          <label className="field">Which day?<input className="input" type="date" value={day} min={today ? addDays(today, 1) : undefined} max={today ? addDays(today, MAX_DAYS_AHEAD) : undefined} onChange={(e) => setDay(e.target.value)} required /><small>The blood centre must agree to this day, so leave them time.</small></label>
          {others && others.count > 0 && <p className="note">{others.count === 1 ? "Another camp is" : `${others.count} other camps are`} already listed in {others.district} on {dayText(day, false)}. A different day may bring you more donors.</p>}
          <div className="formgrid pair">
            <label className="field">From<select className="input" value={from} onChange={(e) => { const f = Number(e.target.value); setFrom(f); setTo(Math.min(20, Math.max(f + 2, Math.min(to, f + 10)))); }}>{HOURS.filter((h) => h <= 18).map((h) => <option key={h} value={h}>{hourText(h)}</option>)}</select></label>
            <label className="field">Until<select className="input" value={to} onChange={(e) => setTo(Number(e.target.value))}>{HOURS.filter((h) => h >= from + 2 && h <= from + 10).map((h) => <option key={h} value={h}>{hourText(h)}</option>)}</select></label>
          </div>
          <fieldset><legend><strong>How many people may give?</strong></legend><div className="pills" style={{ marginTop: 10 }}>{EXPECTED.map((n) => <label key={n}><input type="radio" name="expected" checked={expected === n} onChange={() => setExpected(n)} /><span>{n}</span></label>)}</div></fieldset>
          {error && <p className="error" role="alert">{error}</p>}
          {step !== "signin" && <button className="btn main" disabled={step === "saving"}>{step === "saving" ? "Making your page…" : "Make the camp page"}</button>}
        </form>
        <section className="panel stack" style={G("18px")} aria-live="polite">
          <h2 style={{ fontSize: 30 }}>{expected} people in {p.hours} hours</h2>
          <Bags hours={Array.from({ length: p.hours }, (_, i) => ({ hour: from + i, full: 0.55, note: `${p.perHour}` }))} />
          <ul className="stack" style={G("12px")}>
            <li className="row"><Icon name="clock" /><span className="grow">About {p.perHour} people every hour</span></li>
            <li className="row"><Icon name="bed" /><span className="grow">{p.beds[0]} to {p.beds[1]} donor beds, which you arrange with the centre</span></li>
            <li className="row" style={{ alignItems: "flex-start" }}><Icon name="people" /><span className="grow">{p.teams === 1 ? "One team" : `${p.teams} teams`} from the blood centre: {p.people.slice(0, -1).join(", ")} and {p.people.at(-1)}</span></li>
          </ul>
          {p.teams > 1 && <p className="note">This needs {p.teams} teams. If the centre can send only one, choose fewer people or a longer day.</p>}
          <p className="muted small">Team size and pace follow the Drugs Rules for blood camps.</p>
        </section>
      </div>
      {step === "signin" && <section className="panel stack" style={{ maxWidth: 620 }} ref={(el) => el?.scrollIntoView({ block: "center" })}><h2 style={{ fontSize: 28 }}>One step before we make it</h2><SignIn why="Sign in with your email, so only you can change this camp." onDone={() => void make()} /></section>}
    </div>
  );
}
