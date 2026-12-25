import { z } from "zod";
import { EXPECTED, MAX_DAYS_AHEAD } from "@/lib/host";
import { addDays, istParts } from "@/lib/matching";
import { plainName } from "@/lib/plain-name";
import { adminDb, must } from "@/lib/server/db";
import { isOver, type HostedCamp } from "@/lib/server/host";
import { Refuse, body, currentUser, limit, mustUser, route } from "@/lib/server/http";
import { newToken } from "@/lib/server/waves";

const Camp = z.object({
  title: z.string().trim().min(2, "Please say who is hosting.").max(80), venue: z.string("Please choose the place from the list.").trim().min(2, "Please choose the place from the list.").max(300), short: z.string().trim().max(160).optional(),
  lat: z.number("Please choose the place from the list.").min(6).max(38), lon: z.number("Please choose the place from the list.").min(68).max(98),
  day: z.iso.date("Please choose the day."), from: z.number().int().min(6).max(19), to: z.number().int().min(7).max(20),
  expected: z.number().refine((n) => (EXPECTED as readonly number[]).includes(n), "Please choose how many people."),
});
const card = (c: HostedCamp) => ({ token: c.share_token, title: c.title, venue: c.venue, day: c.day, from: c.from_hour, to: c.to_hour, status: c.status });
export type CampCard = ReturnType<typeof card>;

/** Camps this person hosts or has signed up for. */
export const GET = route(async (req) => {
  limit(req, "hostlist", 60);
  const me = await currentUser();
  if (!me) return { hosting: [], joined: [] };
  const db = adminDb(), today = istParts(Date.now()).day;
  const [mine, joins] = await Promise.all([
    must<HostedCamp[]>(db.from("hosted_camps").select("*").eq("owner_id", me.id).gte("day", addDays(today, -30)).order("day").limit(20)),
    must<{ hour: number; hosted_camps: HostedCamp }[]>(db.from("camp_joins").select("hour,hosted_camps!inner(*)").eq("user_id", me.id).gte("hosted_camps.day", today).limit(20)),
  ]);
  return { hosting: mine.filter((c) => c.status !== "cancelled").map(card), joined: joins.filter((j) => j.hosted_camps.owner_id !== me.id && !isOver(j.hosted_camps)).map((j) => ({ ...card(j.hosted_camps), hour: j.hour })) };
});

export const POST = route(async (req) => {
  limit(req, "host", 6);
  const me = await mustUser();
  const c = await body(req, Camp), title = plainName(c.title), venue = plainName(c.venue) ?? plainName(c.short ?? ""), today = istParts(Date.now()).day;
  if (!title || title.length < 2 || !venue || venue.length < 2) throw new Refuse(400, "Please use only names, without links or phone numbers.");
  if (c.day <= today) throw new Refuse(400, "Please choose a day after today, so a blood centre has time to agree.");
  if (c.day > addDays(today, MAX_DAYS_AHEAD)) throw new Refuse(400, "Please choose a day in the next six months.");
  if (c.to - c.from < 2 || c.to - c.from > 10) throw new Refuse(400, "A camp should last between 2 and 10 hours.");
  const db = adminDb();
  const open = await must<object[]>(db.from("hosted_camps").select("id").eq("owner_id", me.id).neq("status", "cancelled").gte("day", today));
  if (open.length >= 3) throw new Refuse(409, "You already have three camps planned. Cancel one first, or wait until one is over.");
  const lately = await must<object[]>(db.from("hosted_camps").select("id").eq("owner_id", me.id).gte("created_at", new Date(Date.now() - 864e5).toISOString()));
  if (lately.length >= 6) throw new Refuse(429, "That is a lot of camps for one day. Please try again tomorrow.");
  const [row] = await must<{ share_token: string }[]>(db.from("hosted_camps").insert({
    owner_id: me.id, share_token: newToken(), title, venue: venue.slice(0, 160), lat: c.lat, lon: c.lon, day: c.day, from_hour: c.from, to_hour: c.to, expected: c.expected,
  }).select("share_token"));
  return { token: row!.share_token };
});
