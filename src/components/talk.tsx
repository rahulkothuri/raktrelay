"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Card } from "@/lib/voice-card";
import { Icon, Tag, nice } from "./art";
import { api, dayText } from "./client";
import { EMPTY, PART, saveNeed, units } from "./need";

type State = "idle" | "joining" | "on" | "ending" | "over";
interface Line { who: "caller" | "helper"; text: string }
const WHY: Record<string, string> = {
  done: "The call has ended.", time: "Calls end after 5 minutes. You can start another one.", quiet: "The call ended because we could not hear anyone.",
  full: "The voice helper has used up its minutes for today. It is back tomorrow. You can still search by typing.",
  problem: "The call dropped. Please try again, or search by typing.",
};
const SAY = ["मुझे ओ पॉज़िटिव खून चाहिए, निम्स अस्पताल, हैदराबाद", "I need B negative platelets near AIIMS Delhi", "Is there a blood camp in Pune this week?"];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Holds everything one call opens, so one function can close all of it. */
interface Open { ws: WebSocket; ctx: AudioContext; mic: MediaStream; speaker: AudioWorkletNode }

export function Talk() {
  const router = useRouter();
  const [state, setState] = useState<State>("idle"), [lines, setLines] = useState<Line[]>([]), [cards, setCards] = useState<Card[]>([]);
  const [why, setWhy] = useState(""), [error, setError] = useState(""), [talking, setTalking] = useState(false), [looking, setLooking] = useState(false), [secs, setSecs] = useState(0);
  const call = useRef<Open | null>(null), run = useRef(0), ring = useRef<HTMLSpanElement>(null), log = useRef<HTMLDivElement>(null), playing = useRef(false);

  function close() {
    const c = call.current; call.current = null; run.current++;
    if (!c) return;
    c.ws.onclose = c.ws.onmessage = null;
    if (c.ws.readyState <= 1) c.ws.close();
    c.mic.getTracks().forEach((t) => t.stop()); void c.ctx.close().catch(() => {});
    playing.current = false; setTalking(false); setLooking(false);
  }
  useEffect(() => close, []); // leaving the page hangs up and turns the microphone off
  useEffect(() => { if (state !== "on") return; const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }, [state]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" }); }, [lines]);

  function over(reason: string) { close(); setWhy(WHY[reason] ?? WHY.done!); setState("over"); }
  /** Lets the last words finish before hanging up. */
  function finish(reason: string) {
    const mine = run.current, began = Date.now(); setState("ending"); call.current?.mic.getTracks().forEach((t) => t.stop());
    const t = setInterval(() => { if (run.current !== mine) clearInterval(t); else if (!playing.current || Date.now() - began > 12_000) { clearInterval(t); over(reason); } }, 250);
  }

  async function start() {
    close(); const mine = run.current;
    setState("joining"); setError(""); setWhy(""); setLines([]); setCards([]); setSecs(0);
    let ready = false, slow: ReturnType<typeof setTimeout> | undefined, mic: MediaStream | undefined, ctx: AudioContext | undefined;
    const drop = () => { mic?.getTracks().forEach((t) => t.stop()); void ctx?.close().catch(() => {}); };
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") throw new Error("This browser cannot make voice calls. Please search by typing.");
      ctx = new AudioContext(); void ctx.resume(); // must happen inside the tap, or phones keep it silent
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
        .catch((e: Error) => { throw new Error(e.name === "NotFoundError" ? "We could not find a microphone on this device." : "RaktRelay needs your microphone for this. Allow it in your browser settings, then try again."); });
      if (run.current !== mine) return drop();
      slow = setTimeout(() => { if (!ready && run.current === mine) { drop(); over("problem"); } }, 20_000);
      const [{ url }] = await Promise.all([api<{ url: string }>("/api/voice", "POST", {}), ctx.audioWorklet.addModule("/voice.js")]);
      if (run.current !== mine) { clearTimeout(slow); return drop(); }
      const speaker = new AudioWorkletNode(ctx, "speaker", { numberOfInputs: 0, outputChannelCount: [1] }), ears = new AudioWorkletNode(ctx, "mic", { numberOfOutputs: 0 });
      speaker.connect(ctx.destination); ctx.createMediaStreamSource(mic).connect(ears);
      const ws = new WebSocket(url); ws.binaryType = "arraybuffer";
      call.current = { ws, ctx, mic, speaker };
      const level = (n: number) => ring.current?.style.setProperty("--level", String(Math.min(1, n * 2.2).toFixed(2)));
      speaker.port.onmessage = (e) => { playing.current = e.data.playing; setTalking(e.data.playing); if (e.data.playing) level(e.data.peak); };
      ears.port.onmessage = (e) => { if (ready && ws.readyState === 1) ws.send(e.data.pcm); if (!playing.current) level(e.data.peak); };
      ws.onmessage = (e) => {
        if (typeof e.data !== "string") { speaker.port.postMessage(e.data, [e.data]); return; }
        const m = JSON.parse(e.data);
        if (m.type === "ready") { ready = true; clearTimeout(slow); setState("on"); }
        else if (m.type === "caption") { setLooking(false); setLines((l) => { const last = l.at(-1); return last?.who === m.who ? [...l.slice(0, -1), { who: m.who, text: `${last!.text} ${m.text.trim()}` }] : [...l, { who: m.who, text: m.text.trim() }]; }); }
        else if (m.type === "interrupted") speaker.port.postMessage("clear");
        else if (m.type === "looking") setLooking(true);
        else if (m.type === "card") { setLooking(false); setCards((c) => [m.card, ...c.filter((x) => x.kind !== m.card.kind)]); }
        else if (m.type === "end") { clearTimeout(slow); finish(m.reason); }
      };
      ws.onclose = () => { clearTimeout(slow); if (run.current === mine) over("problem"); };
    } catch (e) { clearTimeout(slow); drop(); if (run.current === mine) { setError((e as Error).message); setState("idle"); } }
  }
  function hangUp() { const c = call.current; if (c?.ws.readyState === 1) c.ws.send('{"type":"stop"}'); setTimeout(() => over("done"), 150); }
  function ask(c: Extract<Card, { kind: "blood" }>) { saveNeed({ ...EMPTY, group: c.group, component: c.component, units: c.units, spot: c.spot }); close(); router.push("/find?go=1"); }

  const live = state === "joining" || state === "on" || state === "ending";
  const status = state === "joining" ? "Connecting. Allow the microphone if asked." : state === "ending" ? "Ending the call…" : looking ? "Checking…" : talking ? "RaktRelay is speaking" : "Listening. Go ahead.";
  return (
    <div className="narrow stack talk" style={{ "--g": "24px" } as React.CSSProperties}>
      {!live && <div className="stack" style={{ "--g": "10px" } as React.CSSProperties}>
        <h1>{state === "over" ? "Call ended" : "Say what you need"}</h1>
        <p className="lead" role={state === "over" ? "status" : undefined}>{state === "over" ? why : <>Speak in Hindi or English. RaktRelay finds the nearest blood centres that list the blood, and reads you their phone numbers.</>}</p>
      </div>}
      {live && <h1 className="skip">On a call with RaktRelay</h1>}

      <section className="panel stack callbox" data-live={live || undefined}>
        <span className="ear" ref={ring} data-busy={state === "joining" || looking || undefined} aria-hidden="true"><Icon name="mic" size={44} width={1.5} /></span>
        {live ? <>
          <p className="now" role="status">{status}</p>
          <button className="btn line" onClick={hangUp} disabled={state === "ending"}>End call{state === "on" && <span className="muted">{clock(secs)}</span>}</button>
        </> : <>
          <button className="btn main" onClick={() => void start()}><Icon name="mic" size={21} />{state === "over" ? "Talk again" : "Talk to RaktRelay"}</button>
          {error && <p className="error" role="alert">{error}</p>}
          <p className="muted small agree">You will talk to a computer voice, for up to 5 minutes. Your speech is sent to Amazon&rsquo;s servers in Tokyo, Japan, to be understood. We do not record or save the call.</p>
        </>}
      </section>

      {cards.map((c) => c.kind === "blood" ? (
        <section key="blood" className="stack" style={{ "--g": "12px" } as React.CSSProperties}>
          <div className="row"><Tag group={c.group} size={52} /><p className="grow"><strong>{units(c.units)} of {PART[c.component]}</strong><br /><span className="muted">near {c.spot.name}</span></p></div>
          {c.matches.length ? <ul className="stack" style={{ "--g": "10px" } as React.CSSProperties}>{c.matches.map((m) => (
            <li key={m.id} className="card row heard">
              <div className="grow"><strong>{m.name}</strong><div className="muted small">{m.distanceKm !== null && `${m.distanceKm} km away, `}{m.units.map((u) => `${units(u.count)} of ${nice(u.group)}`).join(" and ")}{m.freshness === "old" && ". Old listing, call first"}{m.freshness === "this_week" && ". Listed this week, call first"}</div></div>
              {m.phones[0] ? <a className="btn soft sm" href={`tel:${m.phones[0]}`}><Icon name="phone" size={19} />{m.phones[0].replace("+91", "0")}</a> : <span className="muted small">No phone number listed</span>}
            </li>))}</ul> : <p className="note">No blood centre within 100 km lists this right now.</p>}
          <button className="btn soft" style={{ alignSelf: "start" }} onClick={() => ask(c)}>Ask donors nearby</button>
        </section>
      ) : (
        <section key="camps" className="stack" style={{ "--g": "12px" } as React.CSSProperties}>
          <h2 style={{ fontSize: 26 }}>Camps in {c.state}</h2>
          {c.camps.length ? <ul className="stack" style={{ "--g": "10px" } as React.CSSProperties}>{c.camps.map((x) => <li key={x.id} className="card"><strong>{dayText(x.day, false)}{x.time && `, ${x.time}`}</strong><div>{x.name}</div><div className="muted small">{[x.venue, x.district].filter(Boolean).join(", ")}</div></li>)}</ul> : <p className="note">No camps are listed in the next 30 days.</p>}
          <Link className="btn soft" style={{ alignSelf: "start" }} href="/camps">See all camps</Link>
        </section>
      ))}

      {lines.length > 0 && <div className="said" ref={log} tabIndex={0} role="log" aria-label="What was said">{lines.map((l, i) => <p key={i} className={l.who}><span className="skip">{l.who === "caller" ? "You: " : "RaktRelay: "}</span>{l.text}</p>)}</div>}

      {state === "idle" && <section className="stack" style={{ "--g": "10px" } as React.CSSProperties}><h2 style={{ fontSize: 26 }}>You could say</h2><ul className="stack" style={{ "--g": "8px" } as React.CSSProperties}>{SAY.map((s) => <li key={s} lang={/[\u0900-\u097f]/.test(s) ? "hi" : undefined}>&ldquo;{s}&rdquo;</li>)}</ul></section>}
      <p className="muted small">In an emergency, call <a href="tel:108">108</a>. The helper can mishear, so check the blood group on screen and call the centre before you travel. <Link href="/find">Search by typing instead</Link></p>
    </div>
  );
}
