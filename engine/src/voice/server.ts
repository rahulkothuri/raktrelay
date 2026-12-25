import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { campsInState } from "../../../src/lib/camps";
import { search } from "../../../src/lib/search";
import { takeDaily } from "../../../src/lib/server/cap";
import { placesInState } from "../../../src/lib/server/places";
import { suggest } from "../geo";
import { fresh } from "./link";
import { Talk, costOf, voiceClient } from "./talk";
import type { Card } from "../../../src/lib/voice-card";
import { GREETING, SYSTEM, TOOLS, runTool } from "./tools";

/** Our own limits. Together with the daily ceiling in cap.ts they bound what talking can cost. */
const LONGEST = 300_000, WARN = 270_000, SILENCE = 60_000;
const client = voiceClient();
let busy: WebSocket | null = null, answered = false;

function call(ws: WebSocket) {
  // One microVM serves one caller, so a link that is opened twice gets a single conversation.
  if (busy) return ws.close(1008, "busy");
  busy = ws;
  const began = Date.now(), used: string[] = [], timers: NodeJS.Timeout[] = [];
  let heard = Date.now(), over = false;
  const send = (m: object) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
  const bye = (reason: string) => { if (over) return; over = true; send({ type: "end", reason }); talk.stop(); };
  const talk = new Talk(client, {
    audio: (b64) => { const pcm = Buffer.from(b64, "base64"); for (let i = 0; i < pcm.length; i += 16000) if (ws.readyState === ws.OPEN) ws.send(pcm.subarray(i, i + 16000)); },
    caption: (who, text) => { heard = Date.now(); send({ type: "caption", who, text }); },
    interrupted: () => send({ type: "interrupted" }),
    tool: async (name, args) => {
      used.push(name);
      if (name === "end_call") { setTimeout(() => bye("done"), 1500); return { ok: true, note: "The call is ending. Say nothing more." }; }
      send({ type: "looking" });
      return runTool(name, args, {
        spots: async (q) => { if (!(await takeDaily("places"))) throw new Error("PlaceCap"); return suggest(q); },
        blood: (q) => search(q, placesInState), camps: async (s) => (await campsInState(s)).data, show: (card: Card) => send({ type: "card", card }),
      });
    },
    ended: (error) => {
      timers.forEach(clearInterval); busy = null;
      if (error) console.error("voice", error);
      if (!over) { over = true; send({ type: "end", reason: "problem" }); }
      setTimeout(() => ws.close(1000), 200);
      // Counts only. Words, places and blood groups are never logged.
      console.log(JSON.stringify({ msg: "call", seconds: Math.round((Date.now() - began) / 1000), tools: used, usage: talk.usage, usd: Number(costOf(talk.usage).toFixed(5)) }));
    },
  }, { system: SYSTEM, tools: TOOLS, voice: "kiara" });

  ws.on("message", (data: Buffer, binary) => {
    if (binary) { if (data.length <= 8192 && data.length % 2 === 0) talk.hear(data.toString("base64")); return; }
    if (data.length < 100 && data.toString() === '{"type":"stop"}') bye("done");
  });
  ws.on("close", () => { over = true; talk.stop(); });
  ws.on("error", () => ws.terminate());

  const minute = () => takeDaily("voice").catch((err) => { console.error("voice cap", err instanceof Error ? err.message : "unknown"); return false; });
  void minute().then((ok) => {
    if (!ok) { over = true; busy = null; send({ type: "end", reason: "full" }); setTimeout(() => ws.close(1000), 200); return; }
    if (over) { busy = null; return; }
    send({ type: "ready" });
    void talk.start(GREETING);
    timers.push(
      setInterval(() => void minute().then((more) => { if (!more) bye("full"); }), 60_000),
      setInterval(() => { if (Date.now() - heard > SILENCE) bye("quiet"); }, 5000),
      setTimeout(() => talk.say("The call ends in 25 seconds. Finish in one short sentence and say goodbye."), WARN),
      setTimeout(() => bye("time"), LONGEST),
    );
  });
}

const http = createServer((req, res) => {
  if (req.url === "/ping") return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ status: busy ? "HealthyBusy" : "Healthy" }));
  res.writeHead(404).end();
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
http.on("upgrade", (req, socket, head) => {
  if (new URL(req.url ?? "/", "http://x").pathname !== "/ws") return void socket.destroy();
  // Each link is good for one call, soon after it was made. The time is signed, so a caller cannot remove or change it.
  // If AWS ever stops passing it on, calls still work and the daily ceiling still holds.
  // LOCAL is set only by engine/local.mjs.
  if (!process.env.LOCAL) {
    const at = Number(req.headers["x-amzn-bedrock-agentcore-runtime-custom-issued"] ?? NaN), ageMs = Date.now() - at;
    console.log(JSON.stringify({ msg: "link", answered, ageMs, inUrl: (req.url ?? "").includes("Custom-Issued") }));
    if (answered || (ageMs > -10_000 && !fresh(req.headers))) return void socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    answered = true;
  }
  wss.handleUpgrade(req, socket, head, call);
});
http.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? "0.0.0.0", () => console.log("voice helper ready"));
