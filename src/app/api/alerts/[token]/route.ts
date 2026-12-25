import { z } from "zod";
import { parsePhones } from "@/lib/eraktkosh";
import { turnAtRisk } from "@/lib/server/circle";
import { adminDb, must } from "@/lib/server/db";
import { Refuse, body, limit, route } from "@/lib/server/http";
import { TOKEN, codeOf } from "@/lib/server/view";
import type { RequestRow } from "@/lib/server/waves";

type Ctx = { params: Promise<{ token: string }> };
interface Row { id: string; donor_id: string; answer: "yes" | "no" | null; distance_km: number; shared_phone: string | null; donors: { first_name: string }; requests: RequestRow }

async function load(token: string) {
  if (!TOKEN.test(token)) throw new Refuse(404, "This link does not work any more.");
  const [a] = await must<Row[]>(adminDb().from("alerts").select("id,donor_id,answer,distance_km,shared_phone,donors(first_name),requests(*)").eq("token", token));
  if (!a) throw new Refuse(404, "This link does not work any more.");
  return a;
}
/** Another two people may say yes as backups. After that we thank donors and let them rest. */
async function coming(requestId: string) {
  return (await must<object[]>(adminDb().from("alerts").select("id").eq("request_id", requestId).eq("answer", "yes"))).length;
}
const show = (a: Row, yes: number, turn: string | null = null) => ({
  /** Set when giving now would make this donor miss a turn in their thalassemia circle. */
  circleTurn: turn,
  name: a.donors.first_name, group: a.requests.blood_group, component: a.requests.component, hospital: a.requests.hospital, needed: a.requests.needed,
  km: Number(a.distance_km), answer: a.answer, open: a.requests.status === "open", full: a.answer !== "yes" && yes >= a.requests.units + 2,
  code: a.answer === "yes" ? codeOf(a.requests.id) : null, sharedPhone: !!a.shared_phone,
  // The exact hospital position is public; the donor needs it for directions.
  lat: a.requests.lat, lon: a.requests.lon,
});
export type AlertView = ReturnType<typeof show>;

export const GET = route<Ctx>(async (req, { params }) => {
  limit(req, "alert", 40);
  const a = await load((await params).token);
  const [yes, turn] = await Promise.all([coming(a.requests.id), a.answer ? null : turnAtRisk(a.donor_id).catch(() => null)]);
  return show(a, yes, turn);
});
export const POST = route<Ctx>(async (req, { params }) => {
  limit(req, "answer", 20);
  const a = await load((await params).token);
  const b = await body(req, z.object({ answer: z.enum(["yes", "no"]), phone: z.string().max(20).optional() }));
  if (a.requests.status !== "open") throw new Refuse(409, "This request is already closed. Thank you for offering.");
  if (b.answer === "yes" && a.answer !== "yes" && (await coming(a.requests.id)) >= a.requests.units + 2) throw new Refuse(409, "Enough donors are already coming. Thank you for offering.");
  const phone = b.answer === "yes" && b.phone ? parsePhones(b.phone).find((p) => /^\+91[6-9]/.test(p)) ?? null : null;
  if (b.answer === "yes" && b.phone && !phone) throw new Refuse(400, "Please check the mobile number, or leave it empty.");
  const db = adminDb();
  await must(db.from("alerts").update({ answer: b.answer, answered_at: new Date().toISOString(), shared_phone: b.answer === "yes" ? phone ?? a.shared_phone : null }).eq("id", a.id).select("id"));
  if (b.answer !== a.answer && (b.answer === "yes" || a.answer === "yes"))
    await must(db.from("request_events").insert({ request_id: a.requests.id, kind: b.answer === "yes" ? "yes" : "withdrew", detail: { alert: a.id, km: Number(a.distance_km) } }).select("id"));
  return show({ ...a, answer: b.answer, shared_phone: b.answer === "yes" ? phone ?? a.shared_phone : null }, 0);
});
