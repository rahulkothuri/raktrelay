import { adminDb, must, type Db } from "./db";
import { Refuse } from "./http";
import type { RequestRow } from "./waves";

export const TOKEN = /^[\w-]{22,40}$/;
export async function requestByToken(token: string, db: Db = adminDb()): Promise<RequestRow> {
  if (!TOKEN.test(token)) throw new Refuse(404, "We could not find this request.");
  const r = (await must<RequestRow[]>(db.from("requests").select("*").eq("share_token", token)))[0];
  if (!r) throw new Refuse(404, "We could not find this request.");
  return r;
}

interface AlertRow { id: string; answer: string | null; distance_km: number; shared_phone: string | null; answered_at: string | null; donors: { first_name: string; blood_group: string } | null }

/** What the shared family page may show. Phone numbers appear only for the person who made the request. */
export async function publicView(r: RequestRow, viewerId: string | null, db: Db = adminDb()) {
  const [alerts, events] = await Promise.all([
    must<AlertRow[]>(db.from("alerts").select("id,answer,distance_km,shared_phone,answered_at,donors(first_name,blood_group)").eq("request_id", r.id)),
    must<{ kind: string; detail: Record<string, unknown>; at: string }[]>(db.from("request_events").select("kind,detail,at").eq("request_id", r.id).order("id", { ascending: false }).limit(20)),
  ]);
  const owner = viewerId === r.owner_id;
  const coming = alerts.filter((a) => a.answer === "yes").sort((a, b) => (a.answered_at ?? "").localeCompare(b.answered_at ?? ""));
  return {
    owner, code: codeOf(r.id), group: r.blood_group, component: r.component, units: r.units, hospital: r.hospital, needed: r.needed,
    lat: r.lat, lon: r.lon, status: r.status, wave: r.wave, nextWaveAt: r.next_wave_at, createdAt: r.created_at,
    asked: alerts.length,
    coming: coming.map((a) => ({ name: a.donors?.first_name ?? "A donor", group: a.donors?.blood_group ?? r.blood_group, km: Number(a.distance_km), phone: owner && r.status === "open" ? a.shared_phone : null })),
    // Names are looked up, never stored in the history, so they vanish when a donor changes their mind or deletes their account.
    events: events.map(({ kind, at, detail: { alert, ...detail } }) => ({ kind, at, detail: alert ? { ...detail, name: coming.find((a) => a.id === alert)?.donors?.first_name ?? "A donor" } : detail })),
    outside: process.env.ALERTS_ON === "true",
  };
}
export type RequestView = Awaited<ReturnType<typeof publicView>>;

/** Short code the donor shows at the blood centre, so the donation is linked to this patient. */
export const codeOf = (id: string) => `RR ${id.replace(/-/g, "").slice(0, 5).toUpperCase()}`;
