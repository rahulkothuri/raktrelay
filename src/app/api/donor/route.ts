import { z } from "zod";
import { GROUPS } from "@/lib/blood";
import { istParts } from "@/lib/matching";
import { must, userDb } from "@/lib/server/db";
import { body, limit, mustUser, route } from "@/lib/server/http";

const hour = z.number().int().min(0).max(23);
const Donor = z.object({
  first_name: z.string().trim().min(1, "Please add your first name.").max(40),
  blood_group: z.enum(GROUPS, "Please choose your blood group."),
  sex: z.enum(["male", "female"], "Please choose male or female. It decides the safe gap between donations."),
  birth_year: z.number("Please add your year of birth.").int().min(1940, "Please check your year of birth.").max(2015, "Please check your year of birth."),
  weight_ok: z.boolean(),
  area: z.string().trim().min(1, "Please choose your area.").max(160),
  lat: z.number("Please choose your area from the list.").min(6).max(38), lon: z.number("Please choose your area from the list.").min(68).max(98),
  travel_km: z.number().int().min(2).max(40),
  quiet_from: hour, quiet_to: hour, wake_if_urgent: z.boolean(), by_email: z.boolean(), by_push: z.boolean(), paused: z.boolean(),
  consent: z.literal(true, "Please agree before we can alert you."),
  last_donated: z.iso.date().nullable().optional(),
});

export const PUT = route(async (req) => {
  limit(req, "donor", 20);
  const me = await mustUser();
  const { consent: _agreed, last_donated, ...d } = await body(req, Donor);
  const db = userDb(me.jwt);
  // About 1 km, so we never store where someone lives.
  const row = { ...d, user_id: me.id, lat: Math.round(d.lat * 100) / 100, lon: Math.round(d.lon * 100) / 100 };
  const seen = await must<{ by_email: boolean }[]>(db.from("donors").select("by_email").eq("user_id", me.id));
  if (seen.length) await must(db.from("donors").update({ ...row, ...(row.by_email && !seen[0]!.by_email ? { email_problem: null } : {}) }).eq("user_id", me.id).select("user_id"));
  else {
    const last = last_donated && last_donated <= istParts(Date.now()).day ? last_donated : null;
    await must(db.from("donors").insert({ ...row, last_donated: last }).select("user_id"));
    if (last) await must(db.from("donations").upsert({ donated_on: last, place: "Before joining RaktRelay" }, { onConflict: "user_id,donated_on", ignoreDuplicates: true }).select("id"));
  }
});
