import { z } from "zod";
import { EVERY, MAX_MEMBERS, upcoming } from "@/lib/circle";
import { parsePhones } from "@/lib/eraktkosh";
import { addDays } from "@/lib/matching";
import { circleByToken, circleView, loadCircle, today } from "@/lib/server/circle";
import { adminDb, must, userDb } from "@/lib/server/db";
import { syncLast } from "@/lib/server/donations";
import { Refuse, body, currentUser, limit, mustUser, route } from "@/lib/server/http";

type Ctx = { params: Promise<{ token: string }> };
const Act = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join"), phone: z.string().max(20).optional(), not_family: z.literal(true, "Parents, brothers and sisters should not give to the child. Please confirm that you are not one of them.") }),
  z.object({ action: z.literal("leave") }),
  z.object({ action: z.literal("answer"), day: z.iso.date(), answer: z.enum(["yes", "no"]) }),
  z.object({ action: z.literal("gave"), day: z.iso.date(), on: z.iso.date("Please choose the day you gave.") }),
  z.object({ action: z.literal("skip"), day: z.iso.date(), member: z.number().int().positive() }),
  z.object({ action: z.literal("remove"), member: z.number().int().positive() }),
  z.object({ action: z.literal("change"), next: z.iso.date("Please choose the next date."), every: z.number().refine((n) => (EVERY as readonly number[]).includes(n)), units: z.number().int().min(1).max(3), open: z.boolean() }),
  z.object({ action: z.literal("end") }),
]);

export const GET = route<Ctx>(async (req, { params }) => {
  limit(req, "circleview", 60);
  const [c, me] = await Promise.all([circleByToken((await params).token), currentUser().catch(() => null)]);
  return circleView(c, me?.id ?? null);
});

export const POST = route<Ctx>(async (req, { params }) => {
  limit(req, "circleact", 40);
  const [c, me] = await Promise.all([circleByToken((await params).token), mustUser()]);
  const a = await body(req, Act), db = adminDb(), now = today(), owner = c.owner_id === me.id;
  if (c.ended && a.action !== "leave") throw new Refuse(409, "This circle has ended. Thank you for helping.");
  const forget = (donor: string) => must(db.from("circle_turns").delete().eq("circle_id", c.id).eq("donor_id", donor).neq("answer", "gave").select("id"));
  const answer = (donor: string, day: string, value: string) => must(db.from("circle_turns").upsert({ circle_id: c.id, donor_id: donor, day, answer: value, at: new Date().toISOString() }, { onConflict: "circle_id,donor_id,day" }).select("id"));

  if (a.action === "join") {
    const view = await circleView(c, me.id);
    if (owner) throw new Refuse(409, "You look after this circle, so you cannot join it as a donor.");
    if (view.me) return view;
    if (view.join === "nodonor") throw new Refuse(409, "Please add your donor details first.");
    if (view.join === "group") throw new Refuse(409, "Your blood group cannot be given to this child. Thank you for wanting to help.");
    if (view.join === "elsewhere") throw new Refuse(409, "You already belong to a circle. One is enough, so you can rest between turns.");
    if (view.have >= MAX_MEMBERS) throw new Refuse(409, "This circle is full. Thank you for wanting to help.");
    const phone = a.phone?.trim() ? parsePhones(a.phone).find((p) => /^\+91[6-9]/.test(p)) ?? null : null;
    if (a.phone?.trim() && !phone) throw new Refuse(400, "Please check the mobile number, or leave it empty.");
    await must(db.from("circle_members").upsert({ circle_id: c.id, donor_id: me.id, phone }, { onConflict: "donor_id", ignoreDuplicates: true }).select("id"));
  } else if (a.action === "leave") {
    await must(db.from("circle_members").delete().eq("circle_id", c.id).eq("donor_id", me.id).select("id"));
    await forget(me.id);
  } else if (a.action === "answer" || a.action === "gave") {
    const { rows, turns } = await loadCircle(c, db);
    if (!rows.some((r) => r.donor_id === me.id)) throw new Refuse(403, "Only donors in this circle can answer.");
    const t = turns.find((x) => x.day === a.day && x.people.some((p) => p.id === me.id));
    if (!t) throw new Refuse(409, "This turn has already gone to someone else. Thank you for offering.");
    if (t.people.find((p) => p.id === me.id)!.state === "gave") throw new Refuse(409, "You already gave blood for this turn. Thank you.");
    if (a.action === "answer") await answer(me.id, a.day, a.answer);
    else {
      if (a.on > now || a.on < addDays(a.day, -21)) throw new Refuse(400, "Please check the day you gave blood.");
      const own = userDb(me.jwt), { error } = await own.from("donations").insert({ donated_on: a.on, place: `${c.hospital}, for ${c.name}`.slice(0, 120) });
      if (error && error.code !== "WRITE_CONFLICT") throw new Error(`db ${error.code}`); // they may have added it to their list already
      await syncLast(own, me.id);
      await answer(me.id, a.day, "gave");
    }
  } else {
    if (!owner) throw new Refuse(403, "Only the person who looks after this circle can change it.");
    if (a.action === "end") await must(db.from("circles").update({ ended: true, open: false }).eq("id", c.id).select("id")).then(() => must(db.from("circle_members").delete().eq("circle_id", c.id).select("id"))); // donors are free to join another
    else if (a.action === "change") {
      if (a.next < now || a.next > addDays(now, 60)) throw new Refuse(400, "Please choose the next transfusion, in the coming two months.");
      const moved = a.next !== upcoming(c, now) || a.every !== c.every_days;
      await must(db.from("circles").update({ next_day: a.next, every_days: a.every, units: a.units, open: a.open }).eq("id", c.id).select("id"));
      // New dates mean a new question, so earlier answers for days to come no longer count.
      if (moved) await must(db.from("circle_turns").delete().eq("circle_id", c.id).gte("day", now).neq("answer", "gave").select("id"));
    } else {
      const [m] = await must<{ donor_id: string }[]>(db.from("circle_members").select("donor_id").eq("circle_id", c.id).eq("id", a.member));
      if (!m) throw new Refuse(404, "This donor is no longer in the circle.");
      if (a.action === "skip") {
        const t = (await loadCircle(c, db)).turns.find((x) => x.day === a.day)?.people.find((p) => p.id === m.donor_id);
        if (t && t.state !== "gave") await answer(m.donor_id, a.day, "no");
      }
      else { await must(db.from("circle_members").delete().eq("circle_id", c.id).eq("id", a.member).select("id")); await forget(m.donor_id); }
    }
  }
  return circleView(await circleByToken(c.share_token, db), me.id);
});
