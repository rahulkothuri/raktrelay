import { z } from "zod";
import { istParts } from "@/lib/matching";
import { must, userDb } from "@/lib/server/db";
import { syncLast } from "@/lib/server/donations";
import { Refuse, body, limit, mustUser, route } from "@/lib/server/http";

export const POST = route(async (req) => {
  limit(req, "donation", 20);
  const me = await mustUser();
  const d = await body(req, z.object({ donated_on: z.iso.date("Please choose the date."), place: z.string().trim().min(1, "Please say where you gave.").max(120) }));
  if (d.donated_on > istParts(Date.now()).day) throw new Refuse(400, "That date is in the future.");
  if (d.donated_on < "1970-01-01") throw new Refuse(400, "Please check the date.");
  const db = userDb(me.jwt);
  const { error } = await db.from("donations").insert(d);
  if (error) throw error.code === "WRITE_CONFLICT" ? new Refuse(409, "You already added a donation on that day.") : new Error(`db ${error.code}`);
  await syncLast(db, me.id);
});
export const DELETE = route(async (req) => {
  const me = await mustUser();
  const { id } = await body(req, z.object({ id: z.number().int().positive() }));
  const db = userDb(me.jwt);
  await must(db.from("donations").delete().eq("id", id).select("id"));
  await syncLast(db, me.id);
});
