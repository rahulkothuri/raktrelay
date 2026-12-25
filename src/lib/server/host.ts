import { campsInState } from "../camps";
import { cached, centresInState, statesNear } from "../eraktkosh";
import { mayHoldCamp } from "../host";
import { distanceKm, istParts } from "../matching";
import { adminDb, must, type Db } from "./db";
import { Refuse } from "./http";
import { placesInState } from "./places";
import { TOKEN } from "./view";

export interface HostedCamp {
  id: string; owner_id: string; share_token: string; title: string; venue: string; lat: number; lon: number; day: string; from_hour: number; to_hour: number; expected: number;
  status: "planning" | "confirmed" | "cancelled"; centre_id: string | null; centre_name: string | null; centre_phones: string[]; done: string[]; created_at: string;
}
export interface Join { user_id: string; first_name: string; blood_group: string | null; hour: number }
export interface NearCentre { id: string; name: string; address: string; type: string; phones: string[]; km: number; exact: boolean }

export async function campByToken(token: string, db: Db = adminDb()): Promise<HostedCamp> {
  if (!TOKEN.test(token)) throw new Refuse(404, "We could not find this camp.");
  const c = (await must<HostedCamp[]>(db.from("hosted_camps").select("*").eq("share_token", token)))[0];
  if (!c) throw new Refuse(404, "We could not find this camp.");
  return c;
}
/** A camp is over once its last hour has passed, India time. */
export const isOver = (c: Pick<HostedCamp, "day" | "to_hour">, now = Date.now()) => now >= Date.parse(`${c.day}T00:00:00+05:30`) + c.to_hour * 36e5;
export const slotSize = (c: Pick<HostedCamp, "expected" | "from_hour" | "to_hour">) => Math.ceil(c.expected / (c.to_hour - c.from_hour));

/** Everyone sees how full each hour is. Only the organiser sees who is coming. */
export async function campView(c: HostedCamp, viewerId: string | null, db: Db = adminDb()) {
  const joins = await must<Join[]>(db.from("camp_joins").select("user_id,first_name,blood_group,hour").eq("camp_id", c.id).order("hour").order("id").limit(1000));
  const owner = viewerId === c.owner_id, size = slotSize(c), mine = viewerId ? joins.find((j) => j.user_id === viewerId) : undefined;
  return {
    owner, title: c.title, venue: c.venue, lat: c.lat, lon: c.lon, day: c.day, from: c.from_hour, to: c.to_hour, expected: c.expected, status: c.status, over: isOver(c),
    centre: c.status === "confirmed" ? { name: c.centre_name!, phones: c.centre_phones } : null,
    count: joins.length, slots: Array.from({ length: c.to_hour - c.from_hour }, (_, i) => { const hour = c.from_hour + i; return { hour, left: Math.max(0, size - joins.filter((j) => j.hour === hour).length) }; }),
    mine: mine ? { hour: mine.hour } : null,
    people: owner ? joins.map((j) => ({ name: j.first_name, group: j.blood_group, hour: j.hour })) : null,
    done: owner ? c.done : null,
  };
}
export type CampView = Awaited<ReturnType<typeof campView>>;

/** Nearest blood centres that may legally hold a camp, from the government directory. */
export async function centresNear(lat: number, lon: number, radiusKm = 60, max = 12): Promise<NearCentre[]> {
  const states = await statesNear(lat, lon, radiusKm);
  const lists = await Promise.allSettled(states.map(async (s) => {
    const [centres, places] = await Promise.all([centresInState(s), cached(`places:${s}`, 6 * 36e5, 7 * 864e5, () => placesInState(s)).then((p) => p.data).catch(() => new Map())]);
    return centres.data.filter(mayHoldCamp).flatMap((c) => {
      const fix = c.locationReliable ? undefined : places.get(c.id), la = fix?.lat ?? c.lat, lo = fix?.lon ?? c.lon;
      if (la === null || lo === null || la === undefined || lo === undefined) return [];
      const km = distanceKm(lat, lon, la, lo);
      return km <= radiusKm ? [{ id: c.id, name: c.name, address: c.address, type: c.type, phones: c.phones, km: Math.round(km * 10) / 10, exact: fix?.exact ?? c.locationReliable }] : [];
    });
  }));
  const failed = lists.find((r) => r.status === "rejected"), ok = lists.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!ok.length && failed) throw failed.reason;
  // The organiser's next step is a phone call, so centres without a number come last.
  return ok.sort((a, b) => Number(!a.phones.length) - Number(!b.phones.length) || a.km - b.km).slice(0, max);
}

/** Camps the government already lists on that day in the same district, so two camps do not share the same donors. */
export async function sameDay(lat: number, lon: number, near: string, day: string) {
  const [state] = await statesNear(lat, lon, 40);
  if (!state) return null;
  const { data } = await campsInState(state);
  if (day > (data.at(-1)?.day ?? istParts(Date.now()).day)) return null; // the list does not reach that far yet
  const place = near.toLowerCase(), hits = data.filter((c) => c.day === day && c.district && place.includes(c.district.toLowerCase()));
  return hits.length ? { count: hits.length, district: hits[0]!.district } : { count: 0, district: "" };
}
