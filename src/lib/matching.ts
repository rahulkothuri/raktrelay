import { acceptableGroups, type Component, type Group } from "./blood";

/**
 * Donor alert rules. Fixed and tested, never decided by an AI model. The blood centre always has the final say.
 * Sources: Drugs Rules, Schedule F, "Criteria for blood donation" (G.S.R. 166(E), 11 March 2020), and the health ministry's
 * "Guidelines for Voluntary Blood Donation" with the criteria approved in December 2024. Where they differ we keep the stricter one.
 */
export const WAVES = [
  { km: 5, limit: 15 },
  { km: 15, limit: 25 },
  { km: 40, limit: 40 },
] as const;
export const GAP_DAYS = { male: 90, female: 120 } as const;
/** `first` is the oldest a first-time donor may be, `machine` the oldest for platelets or plasma collected by machine. */
export const AGE = { min: 18, max: 65, first: 60, machine: 60 } as const;
export const byMachine = (c: Component) => c === "platelets" || c === "plasma";
export type Needed = "now" | "today" | "tomorrow" | "later";

export interface DonorRow {
  user_id: string; first_name: string; blood_group: Group; sex: "male" | "female"; birth_year: number;
  weight_ok: boolean; area: string; lat: number; lon: number; travel_km: number; last_donated: string | null;
  quiet_from: number; quiet_to: number; wake_if_urgent: boolean; by_email: boolean; by_push: boolean; paused: boolean;
  stop_token?: string; email_problem?: "bounced" | "complained" | null;
}
export interface NeedRow { blood_group: Group; component: Component; lat: number; lon: number; needed: Needed }

/** India has one time zone, so its clock is always UTC+5:30. */
export function istParts(now: number) {
  const d = new Date(now + 330 * 60_000);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), year: d.getUTCFullYear() };
}
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** First day this donor may give again, or null when they have no recorded donation. */
export const nextSafeDay = (last: string | null, sex: "male" | "female") => (last ? addDays(last, GAP_DAYS[sex]) : null);

export function inQuietHours(hour: number, from: number, to: number): boolean {
  if (from === to) return false;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** Why a donor cannot give at all right now. Null means they may be asked. */
export function notEligible(d: DonorRow, now: number): "paused" | "age" | "first_time" | "weight" | "too_soon" | null {
  const { day, year } = istParts(now);
  if (d.paused) return "paused";
  // Only the birth year is stored, so both ends use the stricter reading.
  if (year - d.birth_year - 1 < AGE.min || year - d.birth_year > AGE.max) return "age";
  if (!d.last_donated && year - d.birth_year > AGE.first) return "first_time";
  if (!d.weight_ok) return "weight";
  const next = nextSafeDay(d.last_donated, d.sex);
  return next && next > day ? "too_soon" : null;
}

export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 +
    Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export interface Pick { donor: DonorRow; km: number }

/** Donors to ask in this wave: right group, close enough for both sides, allowed to give, and awake. */
export function pickDonors(need: NeedRow, donors: DonorRow[], wave: 1 | 2 | 3, now: number, skip: ReadonlySet<string> = new Set()): Pick[] {
  const groups = new Set(acceptableGroups(need.blood_group, need.component));
  const { km: reach, limit } = WAVES[wave - 1]!;
  const { hour, year } = istParts(now);
  const out: Pick[] = [];
  for (const donor of donors) {
    if (skip.has(donor.user_id) || !groups.has(donor.blood_group) || notEligible(donor, now)) continue;
    if (byMachine(need.component) && year - donor.birth_year > AGE.machine) continue;
    if (inQuietHours(hour, donor.quiet_from, donor.quiet_to) && !(donor.wake_if_urgent && need.needed === "now")) continue;
    const km = distanceKm(need.lat, need.lon, donor.lat, donor.lon);
    if (km > Math.min(reach, donor.travel_km)) continue;
    out.push({ donor, km: Math.round(km * 10) / 10 });
  }
  // Same group first, so scarce O- donors are kept for the people who can take nothing else.
  const same = (p: Pick) => (p.donor.blood_group === need.blood_group ? 0 : 1);
  return out.sort((a, b) => same(a) - same(b) || a.km - b.km).slice(0, limit);
}

/** A square around the point, for a cheap first cut in the database. */
export function box(lat: number, lon: number, km: number) {
  const dLat = km / 110.5, dLon = km / (111.3 * Math.cos((lat * Math.PI) / 180));
  return { minLat: lat - dLat - 0.01, maxLat: lat + dLat + 0.01, minLon: lon - dLon - 0.01, maxLon: lon + dLon + 0.01 };
}
