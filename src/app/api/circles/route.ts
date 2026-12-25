import { z } from "zod";
import { GROUPS, acceptableGroups } from "@/lib/blood";
import { EVERY, circleSize } from "@/lib/circle";
import { addDays, box, distanceKm, type DonorRow } from "@/lib/matching";
import { plainName } from "@/lib/plain-name";
import { loadCircle, today, type CircleRow } from "@/lib/server/circle";
import { adminDb, must } from "@/lib/server/db";
import { Refuse, body, currentUser, limit, mustUser, route } from "@/lib/server/http";
import { newToken } from "@/lib/server/waves";

const New = z.object({
  name: z.string().trim().min(2, "Please give the circle a name.").max(60), group: z.enum(GROUPS, "Please choose the child's blood group."), units: z.number().int().min(1).max(3),
  every: z.number().refine((n) => (EVERY as readonly number[]).includes(n), "Please choose how often."), next: z.iso.date("Please choose the next date."),
  hospital: z.string("Please choose the hospital from the list.").trim().min(2, "Please choose the hospital from the list.").max(160),
  lat: z.number("Please choose the hospital from the list.").min(6).max(38), lon: z.number("Please choose the hospital from the list.").min(68).max(98),
  open: z.boolean(), guardian: z.literal(true, "Please confirm that you look after this child, or that the family asked you."),
});
const card = (c: CircleRow) => ({ token: c.share_token, name: c.name, group: c.blood_group, units: c.units, every: c.every_days, hospital: c.hospital });
type Card = ReturnType<typeof card>;
export interface MyCircles { mine: Card[]; member: (Card & { turn: { day: string; from: string; by: string; state: string } | null }) | null; near: (Card & { km: number; have: number; want: number })[] }

/** Circles this person runs, the one they give in, and open circles nearby that their blood group can help. */
export const GET = route(async (req): Promise<MyCircles> => {
  limit(req, "circles", 60);
  const me = await currentUser();
  if (!me) return { mine: [], member: null, near: [] };
  const db = adminDb();
  const [mine, joined, donors] = await Promise.all([
    must<CircleRow[]>(db.from("circles").select("*").eq("owner_id", me.id).eq("ended", false).order("created_at").limit(10)),
    must<{ circles: CircleRow }[]>(db.from("circle_members").select("circles(*)").eq("donor_id", me.id)),
    must<DonorRow[]>(db.from("donors").select("*").eq("user_id", me.id)),
  ]);
  const c = joined[0]?.circles, d = donors[0];
  if (c && !c.ended) {
    const t = (await loadCircle(c, db)).turns.find((x) => x.people.some((p) => p.id === me.id));
    return { mine: mine.map(card), member: { ...card(c), turn: t ? { day: t.day, from: t.from, by: t.by, state: t.people.find((p) => p.id === me.id)!.state } : null }, near: [] };
  }
  if (!d || d.paused || c) return { mine: mine.map(card), member: null, near: [] };
  const lat = Number(d.lat), lon = Number(d.lon), b = box(lat, lon, d.travel_km);
  const open = await must<(CircleRow & { circle_members: { count: number }[] })[]>(db.from("circles").select("*,circle_members(count)").eq("open", true).eq("ended", false).neq("owner_id", me.id)
    .gte("lat", b.minLat).lte("lat", b.maxLat).gte("lon", b.minLon).lte("lon", b.maxLon).limit(100));
  const near = open.map((x) => ({ ...card(x), km: Math.round(distanceKm(lat, lon, x.lat, x.lon) * 10) / 10, have: x.circle_members[0]?.count ?? 0, want: circleSize(x.units, x.every_days) }))
    .filter((x) => x.km <= d.travel_km && x.have < x.want && acceptableGroups(x.group, "red_cells").includes(d.blood_group))
    .sort((x, y) => Number(x.group !== d.blood_group) - Number(y.group !== d.blood_group) || x.km - y.km).slice(0, 3);
  return { mine: mine.map(card), member: null, near };
});

export const POST = route(async (req) => {
  limit(req, "circle", 6);
  const me = await mustUser(), c = await body(req, New), name = plainName(c.name), hospital = plainName(c.hospital), now = today();
  if (!name || name.length < 2 || !hospital || hospital.length < 2) throw new Refuse(400, "Please use only names, without links or phone numbers.");
  if (c.next < now || c.next > addDays(now, 60)) throw new Refuse(400, "Please choose the next transfusion, in the coming two months.");
  const db = adminDb(), mine = await must<object[]>(db.from("circles").select("id").eq("owner_id", me.id).eq("ended", false));
  if (mine.length >= 3) throw new Refuse(409, "You already look after three circles. End one before you start another.");
  const [row] = await must<{ share_token: string }[]>(db.from("circles").insert({ owner_id: me.id, share_token: newToken(), name, blood_group: c.group, units: c.units, every_days: c.every, next_day: c.next, hospital, lat: c.lat, lon: c.lon, open: c.open }).select("share_token"));
  return { token: row!.share_token };
});
