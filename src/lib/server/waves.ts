import { randomBytes } from "node:crypto";
import { acceptableGroups, type Component, type Group } from "../blood";
import { WAVES, box, pickDonors, type DonorRow, type Needed } from "../matching";
import { must, type Db } from "./db";

export const newToken = () => randomBytes(18).toString("base64url");
export interface RequestRow {
  id: string; owner_id: string; share_token: string; blood_group: Group; component: Component; units: number;
  hospital: string; lat: number; lon: number; needed: Needed; status: "open" | "arranged" | "cancelled" | "ended";
  wave: number; next_wave_at: string | null; created_at: string; closed_at: string | null;
}
export interface Outgoing { alertId: string; token: string; km: number; donor: DonorRow; request: RequestRow }
export type Deliver = (list: Outgoing[], db: Db) => Promise<void>;

/** How long we keep looking, in hours. */
const LIFE: Record<Needed, number> = { now: 12, today: 24, tomorrow: 48, later: 96 };
const MAX_ALERTS_A_DAY = 3;
const DONOR = "user_id,first_name,blood_group,sex,birth_year,weight_ok,area,lat,lon,travel_km,last_donated,quiet_from,quiet_to,wake_if_urgent,by_email,by_push,paused,stop_token,email_problem";

/**
 * One step of a request: ask the next ring of donors, then say how long to wait.
 * Safe to repeat: a donor can only ever have one alert per request.
 */
export async function runStep(db: Db, requestId: string, deliver: Deliver, now = Date.now()): Promise<{ done: boolean; waitSeconds: number; asked: number }> {
  const rows = await must<RequestRow[]>(db.from("requests").select("*").eq("id", requestId));
  const r = rows[0];
  if (!r || r.status !== "open") return { done: true, waitSeconds: 0, asked: 0 };

  if (now - Date.parse(r.created_at) > LIFE[r.needed] * 36e5) {
    const closed = await must<{ id: string }[]>(db.from("requests").update({ status: "ended", closed_at: new Date(now).toISOString(), next_wave_at: null }).eq("id", r.id).eq("status", "open").select("id"));
    if (closed.length) await must(db.from("request_events").insert({ request_id: r.id, kind: "ended" }).select("id"));
    return { done: true, waitSeconds: 0, asked: 0 };
  }

  const mine = await must<{ donor_id: string; answer: string | null }[]>(db.from("alerts").select("donor_id,answer").eq("request_id", r.id));
  const fast = r.needed === "now" ? 360 : 900;
  // Enough people are coming. Check again soon in case someone has to drop out, but wake nobody else.
  if (mine.filter((a) => a.answer === "yes").length >= r.units) return { done: false, waitSeconds: fast, asked: 0 };

  const wave = Math.min(3, r.wave + 1) as 1 | 2 | 3, first = r.wave < wave;
  const b = box(r.lat, r.lon, WAVES[wave - 1]!.km);
  const near = await must<DonorRow[]>(db.from("donors").select(DONOR).eq("paused", false).in("blood_group", acceptableGroups(r.blood_group, r.component))
    .gte("lat", b.minLat).lte("lat", b.maxLat).gte("lon", b.minLon).lte("lon", b.maxLon).limit(1000));
  const skip = new Set([r.owner_id, ...mine.map((a) => a.donor_id)]);

  if (near.length) {
    // Nobody is asked more than a few times a day, or while they are already on the way to someone else.
    const recent = await must<{ donor_id: string; answer: string | null }[]>(db.from("alerts").select("donor_id,answer")
      .in("donor_id", near.map((d) => d.user_id)).gte("created_at", new Date(now - 864e5).toISOString()));
    const count = new Map<string, number>();
    for (const a of recent) {
      count.set(a.donor_id, (count.get(a.donor_id) ?? 0) + 1);
      if (a.answer === "yes" || count.get(a.donor_id)! >= MAX_ALERTS_A_DAY) skip.add(a.donor_id);
    }
  }
  const picks = pickDonors(r, near.map((d) => ({ ...d, lat: Number(d.lat), lon: Number(d.lon) })), wave, now, skip);
  let sent: Outgoing[] = [];
  if (picks.length) {
    const made = await must<{ id: string; donor_id: string; token: string }[]>(db.from("alerts").upsert(
      picks.map((p) => ({ request_id: r.id, donor_id: p.donor.user_id, token: newToken(), wave, distance_km: p.km })),
      { onConflict: "request_id,donor_id", ignoreDuplicates: true }).select("id,donor_id,token"));
    const by = new Map(picks.map((p) => [p.donor.user_id, p]));
    sent = made.map((m) => ({ alertId: m.id, token: m.token, km: by.get(m.donor_id)!.km, donor: by.get(m.donor_id)!.donor, request: r }));
  }
  const waitSeconds = wave === 3 ? 3600 : fast;
  await must(db.from("requests").update({ wave, next_wave_at: wave === 3 ? null : new Date(now + waitSeconds * 1000).toISOString() }).eq("id", r.id).eq("status", "open").select("id"));
  if (first || sent.length) await must(db.from("request_events").insert({ request_id: r.id, kind: "wave", detail: { km: WAVES[wave - 1]!.km, asked: sent.length } }).select("id"));
  if (sent.length) await deliver(sent, db);
  return { done: false, waitSeconds, asked: sent.length };
}
