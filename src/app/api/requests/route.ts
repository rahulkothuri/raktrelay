import { z } from "zod";
import { COMPONENTS, GROUPS, type Component } from "@/lib/blood";
import { plainName } from "@/lib/plain-name";
import { adminDb, must } from "@/lib/server/db";
import { engine, engineOn } from "@/lib/server/engine";
import { Refuse, body, limit, mustUser, route } from "@/lib/server/http";
import { newToken, runStep } from "@/lib/server/waves";

const Need = z.object({
  group: z.enum(GROUPS), component: z.enum(Object.keys(COMPONENTS) as [Component, ...Component[]]),
  units: z.number().int().min(1).max(20), hospital: z.string().trim().min(2, "Please add the hospital.").max(160),
  lat: z.number("Please choose the hospital from the list.").min(6).max(38), lon: z.number("Please choose the hospital from the list.").min(68).max(98),
  needed: z.enum(["now", "today", "tomorrow", "later"]),
});

export const POST = route(async (req) => {
  limit(req, "request", 6);
  const me = await mustUser();
  const n = await body(req, Need), hospital = plainName(n.hospital);
  if (!hospital || hospital.length < 2) throw new Refuse(400, "Please add only the hospital's name, without links or phone numbers.");
  const db = adminDb();
  const mine = await must<{ status: string }[]>(db.from("requests").select("status").eq("owner_id", me.id).gte("created_at", new Date(Date.now() - 864e5).toISOString()));
  if (mine.filter((r) => r.status === "open").length >= 2) throw new Refuse(409, "You already have two open requests. Close one first, so donors are not asked twice.");
  if (mine.length >= 5) throw new Refuse(429, "That is five requests today. Please call a blood centre directly.");
  const [row] = await must<{ id: string; share_token: string }[]>(db.from("requests").insert({
    owner_id: me.id, share_token: newToken(), blood_group: n.group, component: n.component, units: n.units,
    hospital, lat: n.lat, lon: n.lon, needed: n.needed,
  }).select("id,share_token"));
  await must(db.from("request_events").insert({ request_id: row!.id, kind: "created" }).select("id"));
  try {
    if (engineOn()) await engine("start", { requestId: row!.id });
    else await runStep(db, row!.id, async () => {}); // on a developer's machine there is no AWS engine, so run the first ring here
  } catch (err) {
    console.error("start failed", err instanceof Error ? err.message : err);
    await must(db.from("requests").delete().eq("id", row!.id).select("id"));
    throw new Refuse(503, "We could not start asking donors. Nothing was sent. Please try again.");
  }
  return { token: row!.share_token };
});
