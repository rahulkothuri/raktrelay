"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "./client";

export function StopEmails({ token }: { token: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done">("ask"), [error, setError] = useState("");
  async function stop() { setState("busy"); setError(""); try { await api(`/api/stop/${token}`, "POST"); setState("done"); } catch (e) { setError((e as Error).message); setState("ask"); } }
  if (state === "done") return <div className="narrow stack"><h1>We will not email you again</h1><p className="lead">Requests near you still appear on your page. You can turn emails back on there.</p><Link className="btn soft" href="/donate">Go to my page</Link></div>;
  return <div className="narrow stack"><h1>Stop emails about blood requests?</h1><p className="lead">You stay a donor, and your details do not change.</p>{error && <p className="error" role="alert">{error}</p>}<button className="btn main" disabled={state === "busy"} onClick={() => void stop()}>Stop emails</button></div>;
}
