"use client";
import { useCallback, useEffect, useState } from "react";
import { WAVES } from "@/lib/matching";
import type { RequestView } from "@/lib/server/view";
import { Icon, Tag, nice } from "./art";
import { ApiError, api, timeText } from "./client";
import { AreaMap } from "./map";
import { NEEDED, PART, units } from "./need";

type View = RequestView;
const people = (n: number) => `${n} ${n === 1 ? "donor" : "donors"}`;
function line(e: View["events"][number]): [string, string] {
  const d = e.detail as { km?: number; asked?: number; name?: string };
  switch (e.kind) {
    case "created": return ["Request sent", "We started looking"];
    case "wave": return d.asked ? [`${people(d.asked)} asked`, `Within ${d.km} km`] : ["No matching donor free", `We looked within ${d.km} km`];
    case "yes": return [`${d.name} is coming`, `Donor, ${d.km} km away`];
    case "withdrew": return [`${d.name} cannot come any more`, "We are asking others"];
    case "arranged": return ["Blood arranged", "We told donors to rest"];
    case "cancelled": return ["Request closed", "Nobody else will be asked"];
    default: return ["We stopped looking", "This request got too old"];
  }
}
function headline(v: View) {
  if (v.status === "arranged") return "Blood is arranged";
  if (v.status !== "open") return "This request is closed";
  const left = v.units - v.coming.length;
  if (left <= 0) return `${v.coming.length === 1 ? "A donor is" : "Enough donors are"} coming`;
  if (v.coming.length) return `${v.coming.length === 1 ? "One donor is" : `${v.coming.length} donors are`} coming. We need ${left === 1 ? "one" : left} more.`;
  return v.asked ? `${people(v.asked)} asked. Waiting for a yes.` : "Looking for donors nearby";
}

export function Tracker({ token }: { token: string }) {
  const [v, setV] = useState<View | null>(null), [error, setError] = useState(""), [gone, setGone] = useState(false), [busy, setBusy] = useState(false), [said, setSaid] = useState(""), [now, setNow] = useState(() => Date.now()), [sure, setSure] = useState(false);
  const load = useCallback(() => api<View>(`/api/requests/${token}`).then((d) => { setV(d); setError(""); }).catch((e) => { setError(e.message); if (e instanceof ApiError && e.status === 404) setGone(true); }), [token]);
  const open = v ? v.status === "open" : !gone;
  useEffect(() => { void load(); }, [load]);
  // Checks while the page is on screen, and more slowly after the first quarter hour, so the free database can rest.
  useEffect(() => {
    if (!open) return;
    const began = Date.now(); let t: ReturnType<typeof setTimeout>;
    const tick = () => { t = setTimeout(async () => { if (document.visibilityState === "visible") await load(); setNow(Date.now()); tick(); }, Date.now() - began < 9e5 ? 15_000 : 60_000); };
    const back = () => { if (document.visibilityState === "visible") void load(); };
    tick(); document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", back); };
  }, [open, load]);

  async function close(action: "arranged" | "cancelled") { setBusy(true); try { const d = await api<View>(`/api/requests/${token}`, "POST", { action }); setV(d); setSure(false); } catch (e) { setError((e as Error).message); } setBusy(false); }
  async function share() {
    const url = location.href;
    try { if (navigator.share) await navigator.share({ title: "Live blood request", text: `Follow our request for ${nice(v!.group)} blood at ${v!.hospital}`, url }); else { await navigator.clipboard.writeText(url); setSaid("Link copied"); } } catch { /* the person closed the share sheet */ }
  }
  if (gone) return <div className="narrow stack"><h1>We could not find this request</h1><p className="lead">The link may be incomplete, or the family deleted it.</p></div>;
  if (!v) return <div className="narrow"><p role="status">{error || "Opening the request…"}</p></div>;

  const wave = WAVES[Math.max(0, v.wave - 1)]!, after = WAVES[v.wave], mins = v.nextWaveAt ? Math.max(1, Math.ceil((Date.parse(v.nextWaveAt) - now) / 60_000)) : 0;
  return (
    <div className="split">
      <div className="side right stack" style={{ "--g": "22px", order: 1 } as React.CSSProperties}>
        <div className="row" style={{ "--g": "14px" } as React.CSSProperties}><Tag group={v.group} /><div className="grow"><strong style={{ fontSize: 19 }}>{units(v.units)} of {PART[v.component]} for {v.hospital}</strong><div className="muted">{NEEDED[v.needed]}. Code {v.code}</div></div></div>
        <h1 aria-live="polite" style={{ fontSize: "clamp(31px, 3.6vw, 46px)" }}>{headline(v)}</h1>
        <div className="bars" role="img" aria-label={`${Math.min(v.coming.length, v.units)} of ${v.units} units arranged`}>{Array.from({ length: v.units }, (_, i) => <i key={i} className={v.status === "arranged" || i < v.coming.length ? "on" : ""} />)}</div>
        {v.status === "open" && <p className="lead">{v.coming.length >= v.units ? "We are not asking anyone else for now. Keep a blood centre in mind too, in case someone cannot make it." : v.wave === 0 ? "We are starting now." : after && mins ? `Asking donors within ${wave.km} km. In about ${mins} ${mins === 1 ? "minute" : "minutes"} we widen to ${after.km} km.` : `Asking donors within ${wave.km} km. We look again every hour.`}</p>}
        {v.status === "open" && !v.outside && <p className="note">Donors see your request only when they open RaktRelay. Email and phone alerts are not switched on yet, so please keep calling blood centres.</p>}
        {v.status === "open" && v.outside && <p className="note">We ask donors by email, and some may not see it in time. Please keep calling blood centres too.</p>}
        {v.coming.length > 0 && <ul className="card" style={{ paddingBlock: 6 }}>{v.coming.map((c, i) => <li key={i} className="row" style={{ padding: "13px 0", borderTop: i ? "1px solid var(--line)" : 0 }}><span className="face">{c.name[0]?.toUpperCase()}</span><div className="grow"><strong>{c.name}</strong><div className="muted">{nice(c.group)}, {c.km} km away</div></div>{c.phone ? <a className="btn soft sm" href={`tel:${c.phone}`}><Icon name="phone" size={19} />Call</a> : <span className="chip ok">Coming</span>}</li>)}</ul>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row"><button className="btn soft" onClick={() => void share()}><Icon name="share" size={20} />Share with family</button>{v.owner && open && <button className="btn main" disabled={busy} onClick={() => void close("arranged")}>Blood arranged</button>}</div>
        {said && <p role="status" className="muted">{said}</p>}
        {v.owner && open && (sure ? <div className="row"><span>Close it without blood?</span><button className="btn line sm" disabled={busy} onClick={() => void close("cancelled")}>Yes, close it</button><button className="text" onClick={() => setSure(false)}>Keep looking</button></div> : <button className="text" style={{ alignSelf: "start" }} onClick={() => setSure(true)}>Close this request</button>)}
        <ol className="log" style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>{v.events.map((e, i) => { const [a, b] = line(e); return <li key={i}><time dateTime={e.at}>{timeText(e.at)}</time><div><strong>{a}</strong><div className="muted">{b}</div></div></li>; })}</ol>
        <p className="muted small">Anyone with this link can see this page. Phone numbers appear only for the person who made the request.</p>
      </div>
      <AreaMap lat={v.lat} lon={v.lon} label={`Map around ${v.hospital}, showing how far we are asking`} rings={v.status === "open" ? [{ km: wave.km }, ...(after ? [{ km: after.km, next: true }] : [])] : []} />
    </div>
  );
}
