import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { nextSafeDay, notEligible, type DonorRow } from "@/lib/matching";
import { adminDb, must, userDb } from "@/lib/server/db";
import { currentUser, limit, mustUser, route } from "@/lib/server/http";

export const GET = route(async () => {
  const me = await currentUser();
  if (!me) return { user: null };
  const own = userDb(me.jwt);
  const [donors, donations, requests, alerts] = await Promise.all([
    must<DonorRow[]>(own.from("donors").select("*").eq("user_id", me.id)),
    must<{ id: number; donated_on: string; place: string }[]>(own.from("donations").select("id,donated_on,place").order("donated_on", { ascending: false }).limit(100)),
    must<object[]>(own.from("requests").select("share_token,blood_group,units,hospital,status,created_at").order("created_at", { ascending: false }).limit(5)),
    must<object[]>(adminDb().from("alerts").select("token,distance_km,answer,created_at,requests!inner(blood_group,hospital,needed,status)")
      .eq("donor_id", me.id).eq("requests.status", "open").order("created_at", { ascending: false }).limit(5)),
  ]);
  const d = donors[0] ?? null;
  return {
    user: { email: me.email }, donor: d, donations, requests, alerts,
    next: d ? nextSafeDay(d.last_donated, d.sex) : null, blocked: d ? notEligible(d, Date.now()) : null, outside: process.env.ALERTS_ON === "true", phone: process.env.PUSH_ON === "true",
  };
});

/** Removes the account. Every donor, donation, request and alert row goes with it. */
export const DELETE = route(async (req) => {
  limit(req, "delete", 3);
  const me = await mustUser();
  const admin = createServerAdmin({ baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth` });
  const { error } = await admin.deleteUser({ userId: me.id });
  if (error) throw new Error(`delete user ${error.code}`);
});
