import { sign } from "./sign";
import { Refuse } from "./http";

export const engineOn = () => !!process.env.ENGINE_URL && !!process.env.ENGINE_SECRET;

/** Calls the AWS side (maps, place search, Step Functions) through one signed address. */
export async function engine<T>(op: "places" | "map" | "start" | "voice", data: object, timeoutMs = 8000): Promise<T> {
  if (!engineOn()) throw new Refuse(503, "Place search is not available right now. Use your location or choose a state.");
  const payload = JSON.stringify({ op, ...data }), at = String(Date.now());
  const res = await fetch(process.env.ENGINE_URL!, {
    method: "POST", body: payload, cache: "no-store", signal: AbortSignal.timeout(timeoutMs),
    headers: { "content-type": "application/json", "x-rr-time": at, "x-rr-sign": sign(process.env.ENGINE_SECRET!, payload, at) },
  });
  if (!res.ok) throw new Error(`engine ${op} HTTP ${res.status}`);
  return (await res.json()) as T;
}
