import { z } from "zod";
import { adminDb, must } from "@/lib/server/db";
import { Refuse, body, currentUser, limit, mustUser, route } from "@/lib/server/http";
import { publicView, requestByToken } from "@/lib/server/view";

type Ctx = { params: Promise<{ token: string }> };
export const GET = route<Ctx>(async (req, { params }) => {
  limit(req, "view", 60);
  const [r, me] = await Promise.all([requestByToken((await params).token), currentUser().catch(() => null)]);
  return publicView(r, me?.id ?? null);
});
export const POST = route<Ctx>(async (req, { params }) => {
  const [r, me] = await Promise.all([requestByToken((await params).token), mustUser()]);
  if (r.owner_id !== me.id) throw new Refuse(403, "Only the person who made this request can change it.");
  const { action } = await body(req, z.object({ action: z.enum(["arranged", "cancelled"]) }));
  const db = adminDb();
  const changed = await must<object[]>(db.from("requests").update({ status: action, closed_at: new Date().toISOString(), next_wave_at: null }).eq("id", r.id).eq("status", "open").select("id"));
  if (changed.length) await must(db.from("request_events").insert({ request_id: r.id, kind: action }).select("id"));
  return publicView({ ...r, status: changed.length ? action : r.status }, me.id);
});
