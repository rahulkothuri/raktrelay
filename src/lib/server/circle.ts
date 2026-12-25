import { acceptableGroups } from "../blood";
import { circleSize, coveredUntil, planTurns, upcoming, type CircleRule, type Member, type TurnAnswer } from "../circle";
import { GAP_DAYS, addDays, istParts, nextSafeDay, notEligible, type DonorRow } from "../matching";
import { adminDb, must, type Db } from "./db";
import { Refuse } from "./http";
import { TOKEN } from "./view";

export interface CircleRow extends CircleRule { id: string; owner_id: string; share_token: string; name: string; hospital: string; lat: number; lon: number; open: boolean; ended: boolean }
interface MemberRow { id: number; donor_id: string; phone: string | null; donors: DonorRow }
export const today = () => istParts(Date.now()).day;
const YEAR = 365;
const mailed = (d: DonorRow) => d.by_email && !d.email_problem;

export async function circleByToken(token: string, db: Db = adminDb()): Promise<CircleRow> {
  if (!TOKEN.test(token)) throw new Refuse(404, "We could not find this circle.");
  const c = (await must<CircleRow[]>(db.from("circles").select("*").eq("share_token", token)))[0];
  if (!c) throw new Refuse(404, "We could not find this circle.");
  return c;
}

export async function loadCircle(c: CircleRow, db: Db = adminDb(), on = today()) {
  const [rows, answers] = await Promise.all([
    must<MemberRow[]>(db.from("circle_members").select("id,donor_id,phone,donors(*)").eq("circle_id", c.id).order("id")),
    must<TurnAnswer[]>(db.from("circle_turns").select("donor_id,day,answer,at").eq("circle_id", c.id).order("id")),
  ]);
  const members: Member[] = rows.map((r) => ({ id: r.donor_id, donor: r.donors }));
  const turns = c.ended ? [] : planTurns(c, members, answers, on, Math.ceil(YEAR / c.every_days));
  return { rows, answers, turns };
}

/** Anyone with the link sees what a donor needs to decide. Dates are for the circle, and names are for the family only. */
export async function circleView(c: CircleRow, viewer: string | null, db: Db = adminDb()) {
  const { rows, answers, turns } = await loadCircle(c, db), now = Date.now();
  const owner = viewer === c.owner_id, me = viewer ? rows.find((r) => r.donor_id === viewer) : undefined, inside = owner || !!me;
  const donor = viewer && !inside ? (await must<DonorRow[]>(db.from("donors").select("blood_group").eq("user_id", viewer)))[0] : undefined;
  const elsewhere = donor ? (await must<object[]>(db.from("circle_members").select("id").eq("donor_id", viewer))).length > 0 : false;
  const seat = new Map(rows.map((r) => [r.donor_id, r])), mine = me ? turns.find((t) => t.people.some((p) => p.id === viewer)) : undefined;
  const covered = coveredUntil(turns);
  return {
    /** Whether reminders go out by email. */
    mails: process.env.ALERTS_ON === "true",
    owner, name: c.name, group: c.blood_group, units: c.units, every: c.every_days, hospital: c.hospital, lat: c.lat, lon: c.lon, open: c.open, ended: c.ended,
    have: rows.length, want: circleSize(c.units, c.every_days), given: answers.filter((a) => a.answer === "gave").length, groups: acceptableGroups(c.blood_group, "red_cells"),
    join: inside || c.ended ? null : !viewer ? "signin" as const : !donor ? "nodonor" as const : !acceptableGroups(c.blood_group, "red_cells").includes(donor.blood_group) ? "group" as const : elsewhere ? "elsewhere" as const : "ok" as const,
    me: me ? { phone: me.phone, mails: mailed(me.donors), turn: mine ? { day: mine.day, from: mine.from, by: mine.by, state: mine.people.find((p) => p.id === viewer)!.state } : null, rest: nextSafeDay(me.donors.last_donated, me.donors.sex), blocked: notEligible(me.donors, now) } : null,
    covered: inside ? covered : null, coveredAll: inside && turns.length > 0 && turns.every((t) => !t.short), next: inside && !c.ended ? upcoming(c, today()) : null,
    turns: inside ? turns.slice(0, 6).map((t) => ({ day: t.day, from: t.from, by: t.by, short: t.short, mine: t.people.some((p) => p.id === viewer), people: t.people.map((p) => ({ state: p.state, ...(owner ? { member: seat.get(p.id ?? "")?.id ?? null, name: seat.get(p.id ?? "")?.donors.first_name ?? "A donor" } : {}) })) })) : null,
    members: owner ? rows.map((r) => ({ id: r.id, name: r.donors.first_name, group: r.donors.blood_group, phone: r.phone, mails: mailed(r.donors), rest: nextSafeDay(r.donors.last_donated, r.donors.sex), blocked: notEligible(r.donors, now) })) : null,
  };
}
export type CircleView = Awaited<ReturnType<typeof circleView>>;

/** The day of this donor's circle turn, when giving blood today would make them miss it. */
export async function turnAtRisk(donorId: string, db: Db = adminDb()): Promise<string | null> {
  const [m] = await must<{ circles: CircleRow; donors: DonorRow }[]>(db.from("circle_members").select("circles(*),donors(*)").eq("donor_id", donorId));
  if (!m || m.circles.ended) return null;
  const { turns } = await loadCircle(m.circles, db), t = turns.find((x) => x.people.some((p) => p.id === donorId && p.state !== "gave"));
  return t && t.by < addDays(today(), GAP_DAYS[m.donors.sex]) ? t.day : null;
}
