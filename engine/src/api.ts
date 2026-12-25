import { GeoMapsClient, GetStaticMapCommand } from "@aws-sdk/client-geo-maps";
import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { z } from "zod";
import { suggest } from "./geo";
import { talkLink } from "./voice/link";
import { verify } from "../../src/lib/server/sign";

const maps = new GeoMapsClient({}), sfn = new SFNClient({});
const lat = z.number().min(6).max(38), lon = z.number().min(68).max(98);
const Op = z.discriminatedUnion("op", [
  z.object({ op: z.literal("places"), q: z.string().min(3).max(100), lat: lat.optional(), lon: lon.optional() }),
  z.object({ op: z.literal("map"), lat, lon, zoom: z.number().int().min(9).max(14) }),
  z.object({ op: z.literal("start"), requestId: z.uuid() }),
  z.object({ op: z.literal("voice") }),
]);

/** A ceiling per running copy, so a flood of map or place searches cannot run up a bill. */
let windowStart = 0, used = 0;
const MAX_GEO_AN_HOUR = 1500;
function geoAllowed(now = Date.now()) {
  if (now - windowStart > 36e5) { windowStart = now; used = 0; }
  return ++used <= MAX_GEO_AN_HOUR;
}
const reply = (statusCode: number, data: unknown) => ({ statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

export async function handler(event: { body?: string; isBase64Encoded?: boolean; headers: Record<string, string | undefined> }) {
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString() : event.body ?? "";
  if (raw.length > 4000 || !verify(process.env.ENGINE_SECRET ?? "", raw, event.headers["x-rr-time"], event.headers["x-rr-sign"])) return reply(403, { error: "forbidden" });
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return reply(400, { error: "bad json" }); }
  const parsed = Op.safeParse(json);
  if (!parsed.success) return reply(400, { error: "bad request" });
  const q = parsed.data;

  if (q.op === "start") {
    // The request id is the run's name, so asking twice can never start two searches for one patient.
    try {
      await sfn.send(new StartExecutionCommand({ stateMachineArn: process.env.STATE_MACHINE_ARN, name: q.requestId, input: JSON.stringify({ requestId: q.requestId }) }));
    } catch (err) { if ((err as Error).name !== "ExecutionAlreadyExists") throw err; }
    return reply(200, { ok: true });
  }
  if (q.op === "voice") {
    if (!process.env.VOICE_ARN) return reply(503, { error: "voice is off" });
    return reply(200, { url: await talkLink(process.env.VOICE_ARN, fromNodeProviderChain()) });
  }
  if (!geoAllowed()) return reply(429, { error: "busy" });
  if (q.op === "places") {
    const near = q.lat !== undefined && q.lon !== undefined;
    return reply(200, { places: await suggest(q.q, near ? { lat: q.lat!, lon: q.lon! } : undefined) });
  }
  const img = await maps.send(new GetStaticMapCommand({
    FileName: "map@2x", Center: `${q.lon},${q.lat}`, Zoom: q.zoom, Width: 640, Height: 480, Style: "Standard", Language: "en", PoliticalView: "IND",
  }));
  return reply(200, { image: Buffer.from(img.Blob!).toString("base64") });
}
