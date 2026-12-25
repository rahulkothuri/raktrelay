import { z } from "zod";
import { GROUPS } from "@/lib/blood";
import { JOB_IDS } from "@/lib/host";
import { notEligible, nextSafeDay, type DonorRow } from "@/lib/matching";
import { plainName } from "@/lib/plain-name";
import { adminDb, must } from "@/lib/server/db";
import { campByToken, campView, centresNear, isOver, slotSize } from "@/lib/server/host";
import { Refuse, body, currentUser, limit, mustUser, route } from "@/lib/server/http";

type Ctx = { params: Promise<{ token: string }> };
export const maxDuration = 60;
const Act = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join"), first_name: z.string().trim().min(1, "Please add your first name.").max(40), blood_group: z.enum(GROUPS).nullable(), hour: z.number("Please choose a time.").int(), fit: z.literal(true, "Please confirm that you can give blood.") }),
  z.object({ action: z.literal("leave") }),
  z.object({ action: z.literal("centres") }),
  z.object({ action: z.literal("confirm"), centre_id: z.string().min(1).max(40) }),
  z.object({ action: z.literal("unconfirm") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("done"), done: z.array(z.enum(JOB_IDS)).max(JOB_IDS.length) }),
]);
const long = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

export const GET = route<Ctx>(async (req, { params }) => {
  limit(req, "campview", 60);
  const [c, me] = await Promise.all([campByToken((await params).token), currentUser().catch(() => null)]);
  return campView(c, me?.id ?? null);
});

export const POST = route<Ctx>(async (req, { params }) => {
  limit(req, "campact", 30);
  const [c, me] = await Promise.all([campByToken((await params).token), mustUser()]);
  const a = await body(req, Act), db = adminDb();
  if (a.action === "leave") { await must(db.from("camp_joins").delete().eq("camp_id", c.id).eq("user_id", me.id).select("id")); return campView(c, me.id); }
  if (isOver(c)) throw new Refuse(409, "This camp is over.");
  if (c.status === "cancelled") throw new Refuse(409, "This camp was cancelled.");

  if (a.action === "join") {
    const name = plainName(a.first_name);
    if (!name) throw new Refuse(400, "Please add only your first name.");
    if (a.hour < c.from_hour || a.hour >= c.to_hour) throw new Refuse(400, "Please choose a time from the list.");
    // Someone who is already a donor here gets the same safety rules, worked out for the day of the camp.
    const [d] = await must<DonorRow[]>(db.from("donors").select("*").eq("user_id", me.id));
    const why = d ? notEligible({ ...d, paused: false }, Date.parse(`${c.day}T12:00:00+05:30`)) : null;
    if (why === "too_soon") throw new Refuse(409, `You can safely give again on ${long(nextSafeDay(d!.last_donated, d!.sex)!)}, which is after this camp.`);
    if (why) throw new Refuse(409, "Your donor details say you cannot give blood right now. You can check them on your page.");
    const taken = await must<object[]>(db.from("camp_joins").select("id").eq("camp_id", c.id).eq("hour", a.hour).neq("user_id", me.id));
    if (taken.length >= slotSize(c)) throw new Refuse(409, "That time is full. Please choose another.");
    await must(db.from("camp_joins").upsert({ camp_id: c.id, user_id: me.id, first_name: name.slice(0, 40), blood_group: a.blood_group, hour: a.hour }, { onConflict: "camp_id,user_id" }).select("id"));
    return campView(c, me.id);
  }

  if (c.owner_id !== me.id) throw new Refuse(403, "Only the person who made this camp can change it.");
  if (a.action === "centres") return { centres: await centresNear(c.lat, c.lon) };
  const change = async (row: object) => campView((await must<(typeof c)[]>(db.from("hosted_camps").update(row).eq("id", c.id).neq("status", "cancelled").select("*")))[0] ?? c, me.id);
  if (a.action === "done") return change({ done: [...new Set(a.done)] });
  if (a.action === "cancel") return change({ status: "cancelled" });
  if (a.action === "unconfirm") return change({ status: "planning", centre_id: null, centre_name: null, centre_phones: [] });
  const centre = (await centresNear(c.lat, c.lon)).find((x) => x.id === a.centre_id);
  if (!centre) throw new Refuse(400, "Please choose a blood centre from the list.");
  return change({ status: "confirmed", centre_id: centre.id, centre_name: centre.name.slice(0, 200), centre_phones: centre.phones.slice(0, 3) });
});
