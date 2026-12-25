/**
 * Read-only client for the anonymous searches used by the public e-RaktKosh portal.
 * There is no published API contract, so every field is treated as untrusted and may change.
 */
import { distanceKm } from "./matching";
import { COMPONENTS, parseQuantities, type Component, type Group } from "./blood";

const BASE = "https://eraktkosh.mohfw.gov.in/eraktkoshPortal/eraktkosh";
const MIN = 60_000;

export interface Centre {
  id: string; name: string; address: string; type: string;
  phones: string[]; stateCode: number; lat: number | null; lon: number | null;
  /** False when the coordinates look like a shared placeholder, not a surveyed address. */
  locationReliable: boolean;
}
export interface Stock {
  id: string; name: string; address: string; type: string; phones: string[];
  live: boolean; updatedAt: string | null;
  units: Partial<Record<Group, number>>;
}
export interface Cached<T> { data: T; fetchedAt: number; stale: boolean }

export class SourceError extends Error {}

const cache = new Map<string, { data: unknown; at: number }>();
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, ttl: number, maxStale: number, load: () => Promise<T>): Promise<Cached<T>> {
  const hit = cache.get(key) as { data: T; at: number } | undefined;
  if (hit && Date.now() - hit.at < ttl) return { data: hit.data, fetchedAt: hit.at, stale: false };
  let job = inflight.get(key) as Promise<T> | undefined;
  if (!job) {
    job = load().then((data) => {
      cache.delete(key);
      cache.set(key, { data, at: Date.now() });
      if (cache.size > 300) cache.delete(cache.keys().next().value!);
      return data;
    }).finally(() => inflight.delete(key));
    inflight.set(key, job);
  }
  try {
    const data = await job;
    return { data, fetchedAt: cache.get(key)?.at ?? Date.now(), stale: false };
  } catch (err) {
    if (hit && Date.now() - hit.at < maxStale) return { data: hit.data, fetchedAt: hit.at, stale: true };
    throw err;
  }
}

export async function getRows(path: string, params: Record<string, string>): Promise<Record<string, unknown>[]> {
  const url = `${BASE}/${path}?${new URLSearchParams(params)}`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000), cache: "no-store", headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // The source sometimes emits raw control characters inside strings, which strict JSON rejects.
      const body: unknown = JSON.parse((await res.text()).replace(/[\u0000-\u001f]/g, " "));
      if (!Array.isArray(body)) throw new Error("unexpected response shape");
      return body.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null);
    } catch (err) { lastError = err; }
  }
  throw new SourceError(`e-RaktKosh ${path} unavailable: ${lastError instanceof Error ? lastError.message : "unknown"}`);
}

export const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim() : "");

/** Keeps only diallable Indian numbers; the source mixes in PIN codes, dashes and extensions. */
export function parsePhones(raw: unknown): string[] {
  const out = new Set<string>();
  for (const part of text(raw).split(/[,/;]|\s{2,}/)) {
    let d = part.replace(/\D/g, "");
    if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
    if (d.length === 11 && /^0[6-9]\d{9}$/.test(d) && !part.includes("-")) d = d.slice(1);
    if (/^[6-9]\d{9}$/.test(d)) out.add(`+91${d}`);
    else if (/^0[1-8]\d{9}$/.test(d)) out.add(`+91${d.slice(1)}`);
  }
  return [...out];
}

/** Source timestamps are India time without an offset. */
export function parseIst(raw: unknown): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(text(raw));
  const t = m ? Date.parse(`${m[1]}T${m[2]}+05:30`) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function toCentres(rows: Record<string, unknown>[]): Centre[] {
  const key = (r: Record<string, unknown>) => `${r.latitude},${r.longitude}`;
  const shared = new Map<string, number>();
  for (const r of rows) shared.set(key(r), (shared.get(key(r)) ?? 0) + 1);
  const out = rows.filter((r) => text(r.hospitalCode)).map((r) => {
    const lat = Number(r.latitude), lon = Number(r.longitude);
    const inIndia = lat > 6 && lat < 38 && lon > 68 && lon < 98;
    return {
      id: text(r.hospitalCode), name: text(r.name), address: text(r.address), type: text(r.hospitalType),
      phones: parsePhones(r.phone), stateCode: Number(r.stateCode),
      lat: inIndia ? lat : null, lon: inIndia ? lon : null,
      locationReliable: inIndia && (shared.get(key(r)) ?? 0) < 3,
    };
  });
  // Some positions are hundreds of kilometres outside their own state. Those are dropped, not shown.
  const ok = out.filter((c) => c.locationReliable), mid = (k: "lat" | "lon") => ok.map((c) => c[k]!).sort((a, b) => a - b)[ok.length >> 1]!;
  if (ok.length > 3) {
    const lat = mid("lat"), lon = mid("lon");
    for (const c of out) if (c.lat !== null && c.lon !== null && distanceKm(lat, lon, c.lat, c.lon) > 700) Object.assign(c, { lat: null, lon: null, locationReliable: false });
  }
  return out;
}

export function toStock(rows: Record<string, unknown>[], component: Component): Stock[] {
  return rows.filter((r) => text(r.hospitalCode)).map((r) => {
    const parts = (r.components ?? {}) as Record<string, { available_WithQty?: string | null } | null>;
    const units: Stock["units"] = {};
    for (const name of Object.values(COMPONENTS[component].source))
      for (const [g, n] of Object.entries(parseQuantities(parts[name]?.available_WithQty)))
        units[g as Group] = (units[g as Group] ?? 0) + n;
    return {
      id: text(r.hospitalCode), name: text(r.hospitalname), address: text(r.hospitaladd), type: text(r.hospitalType),
      phones: parsePhones(/Phone:(.*?),\s*Fax/i.exec(text(r.hospitalcontact))?.[1]),
      live: text(r.offline) === "0", updatedAt: parseIst(r.entrydate), units,
    };
  });
}

export const centresInState = (state: number) =>
  cached(`centres:${state}`, 24 * 60 * MIN, 7 * 24 * 60 * MIN, async () =>
    toCentres(await getRows("bloodbank/nearest", { stateCode: String(state), districtCode: "-1" })));

/** Asks for one component at a time: the unfiltered reply for a large state takes over 12 seconds. */
export const stockInState = (state: number, component: Component) =>
  cached(`stock:${state}:${component}`, 3 * MIN, 6 * 60 * MIN, async () => {
    const replies = await Promise.all(Object.keys(COMPONENTS[component].source).map((componentId) =>
      getRows("blood-availability", { stateCode: String(state), componentId })));
    const merged = new Map<string, Stock>();
    for (const s of replies.flatMap((rows) => toStock(rows, component))) {
      const seen = merged.get(s.id);
      if (!seen) { merged.set(s.id, s); continue; }
      for (const [g, n] of Object.entries(s.units)) seen.units[g as Group] = (seen.units[g as Group] ?? 0) + n;
    }
    return [...merged.values()];
  });

/** States worth searching around a point. Coordinates are rounded to about 1 km before leaving our server. */
export async function statesNear(lat: number, lon: number, radiusKm: number): Promise<number[]> {
  const a = lat.toFixed(2), o = lon.toFixed(2);
  const { data } = await cached(`near:${a},${o},${radiusKm}`, 24 * 60 * MIN, 7 * 24 * 60 * MIN, async () => {
    const counts = new Map<number, number>();
    for (const r of await getRows("bloodbank/nearest", { latitude: a, longitude: o, radius: String(radiusKm * 1000) })) {
      const s = Number(r.stateCode);
      if (s > 0) counts.set(s, (counts.get(s) ?? 0) + 1);
    }
    return [...counts].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([s]) => s);
  });
  return data;
}
