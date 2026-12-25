import { acceptableGroups, type Component, type Group } from "./blood";
import { distanceKm } from "./matching";
import type { Place } from "./positions";
import { cached, centresInState, statesNear, stockInState, type Centre, type Stock } from "./eraktkosh";

export type Freshness = "live" | "today" | "this_week" | "old";
export interface Match {
  id: string; name: string; address: string; type: string; phones: string[];
  distanceKm: number | null; distanceReliable: boolean;
  lat: number | null; lon: number | null;
  freshness: Freshness; updatedAt: string | null;
  units: { group: Group; count: number; exact: boolean }[];
  enough: boolean; reasons: string[];
}
export interface SearchInput {
  group: Group; component: Component; unitsNeeded: number;
  stateCode?: number; lat?: number; lon?: number; radiusKm: number;
}
export interface SearchResult {
  matches: Match[]; totalMatches: number; centresChecked: number; staleSource: boolean;
  /** States that did not answer, so results may be missing. */
  missingStates: number[]; fetchedAt: string | null;
}

export function freshnessOf(s: Pick<Stock, "live" | "updatedAt">, now: number): Freshness {
  if (s.live) return "live";
  const age = s.updatedAt ? now - Date.parse(s.updatedAt) : Infinity;
  return age <= 864e5 ? "today" : age <= 7 * 864e5 ? "this_week" : "old";
}

const FRESH_PENALTY: Record<Freshness, number> = { live: 0, today: 0, this_week: 15, old: 80 };

/** Lower is better. Every penalty is in "equivalent kilometres", so the order can be explained. */
export function rank(stock: Stock[], centres: Centre[], q: SearchInput, now = Date.now(), places: ReadonlyMap<string, Place> = new Map()): Match[] {
  const byId = new Map(centres.map((c) => [c.id, c]));
  const groups = acceptableGroups(q.group, q.component);
  const here = q.lat !== undefined && q.lon !== undefined ? { lat: q.lat, lon: q.lon } : null;
  const scored: { m: Match; score: number }[] = [];

  for (const s of stock) {
    const units = groups.flatMap((g) => {
      const count = s.units[g] ?? 0;
      return count ? [{ group: g, count, exact: g === q.group }] : [];
    });
    if (!units.length) continue;
    const c = byId.get(s.id);
    const fix = c?.locationReliable ? undefined : places.get(s.id);
    const lat = fix?.lat ?? c?.lat ?? null, lon = fix?.lon ?? c?.lon ?? null;
    const reliable = fix?.exact ?? c?.locationReliable ?? false;
    const km = here && lat !== null && lon !== null ? distanceKm(here.lat, here.lon, lat, lon) : null;
    if (here && (km === null || km > q.radiusKm)) continue;

    const exact = units.find((u) => u.exact)?.count ?? 0;
    const total = units.reduce((n, u) => n + u.count, 0);
    const freshness = freshnessOf(s, now);
    const phones = [...new Set([...(c?.phones ?? []), ...s.phones])];
    const reasons = [
      exact >= q.unitsNeeded ? `${exact} units of ${q.group} listed`
        : exact ? `Only ${exact} of ${q.unitsNeeded} units listed in ${q.group}`
        : `No ${q.group} listed, but a compatible group is`,
      { live: "Live feed from the centre", today: "Updated in the last 24 hours", this_week: "Updated this week, call to confirm", old: "Old listing, do not travel without calling" }[freshness],
    ];
    if (here && !reliable) reasons.push("Exact location not confirmed, check the address");
    if (!phones.length) reasons.push("No working phone number listed");

    const score = (km ?? 0) + FRESH_PENALTY[freshness] + (here && !reliable ? 12 : 0) +
      (exact >= q.unitsNeeded ? 0 : exact ? 10 : 20) + (total >= q.unitsNeeded ? 0 : 15) + (phones.length ? 0 : 10);
    scored.push({ score, m: {
      id: s.id, name: c?.name || s.name, address: s.address || c?.address || "", type: s.type, phones,
      distanceKm: km === null ? null : Math.round(km * 10) / 10, distanceReliable: reliable, lat, lon,
      freshness, updatedAt: s.updatedAt, units, enough: total >= q.unitsNeeded, reasons,
    } });
  }
  return scored.sort((a, b) => a.score - b.score || a.m.name.localeCompare(b.m.name)).map((x) => x.m);
}

/** Corrected positions from our database. Search still works without them. */
export type PlacesInState = (state: number) => Promise<Map<string, Place>>;
const noPlaces: PlacesInState = async () => new Map();

export async function search(q: SearchInput, placesInState: PlacesInState = noPlaces): Promise<SearchResult> {
  const states = q.lat !== undefined && q.lon !== undefined ? await statesNear(q.lat, q.lon, q.radiusKm) : [q.stateCode!];
  const settled = await Promise.allSettled(states.map(async (s) => {
    const [stock, centres, places] = await Promise.all([
      stockInState(s, q.component),
      centresInState(s).catch(() => null), // stock without a map is still useful for a state search
      cached(`places:${s}`, 6 * 36e5, 7 * 864e5, () => placesInState(s)).then((p) => p.data).catch((err) => { console.error("places", err instanceof Error ? err.message : err); return new Map<string, Place>(); }),
    ]);
    return { stock, centres, places };
  }));
  const parts = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const failed = settled.find((r) => r.status === "rejected");
  if (!parts.length && failed) throw failed.reason;
  const all = rank(parts.flatMap((p) => p.stock.data), parts.flatMap((p) => p.centres?.data ?? []), q, Date.now(), new Map(parts.flatMap((p) => [...p.places])));
  return {
    matches: all.slice(0, 40), totalMatches: all.length,
    centresChecked: parts.reduce((n, p) => n + p.stock.data.length, 0),
    staleSource: parts.some((p) => p.stock.stale),
    missingStates: states.filter((_, i) => settled[i]!.status === "rejected"),
    fetchedAt: parts.length ? new Date(Math.min(...parts.map((p) => p.stock.fetchedAt))).toISOString() : null,
  };
}
