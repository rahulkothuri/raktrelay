"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { encode } from "uqr";
import { hourText } from "@/lib/host";
import type { CampView } from "@/lib/server/host";
import { Icon, Logo } from "./art";
import { api, weekDay } from "./client";

function Code({ url }: { url: string }) {
  const { data, size } = encode(url, { ecc: "M", border: 2 });
  return <svg role="img" aria-label="Code to scan with a phone camera" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff" /><path fill="#2b1821" d={data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("")} /></svg>;
}
export function Poster({ token }: { token: string }) {
  const [v, setV] = useState<CampView | null>(null), [error, setError] = useState(""), [url, setUrl] = useState("");
  useEffect(() => { setUrl(`${location.origin}/c/${token}`); api<CampView>(`/api/host/${token}`).then(setV).catch((e) => setError(e.message)); }, [token]);
  if (!v) return <div className="narrow"><p role="status">{error || "Making the poster…"}</p></div>;
  return (
    <div className="narrow stack">
      <div className="row noprint"><button className="btn main" onClick={() => print()}>Print or save as PDF</button><Link className="btn line" href={`/c/${token}`}>Back to the camp</Link></div>
      {v.status === "planning" && <p className="note noprint">No blood centre has agreed yet. Wait until one has before you put this up.</p>}
      <article className="poster">
        <h1>Give blood.<br />Someone here needs it.</h1>
        <div className="poster-body">
          <div className="stack" style={{ "--g": "14px" } as React.CSSProperties}>
            <h2>{weekDay(v.day)}</h2><p><strong>{hourText(v.from)} to {hourText(v.to)}</strong></p><p>{v.venue}</p><p>Hosted by {v.title}</p>{v.centre && <p>Blood collected by {v.centre.name}</p>}
          </div>
          <div className="scan">{url && <Code url={url} />}<p>Scan to choose your time</p></div>
        </div>
        <ul>{["18 to 65 years, or 60 the first time", "45 kg or more", "Eat first and drink water", "Bring a photo ID"].map((t) => <li key={t}><Icon name="ok" size={22} width={2.4} />{t}</li>)}</ul>
        <p className="logo"><Logo /></p>
      </article>
    </div>
  );
}
