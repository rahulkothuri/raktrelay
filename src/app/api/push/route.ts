import { z } from "zod";
import { adminDb, must, userDb } from "@/lib/server/db";
import { body, limit, mustUser, route } from "@/lib/server/http";

/** Only the big browsers' own push services, so a made-up address cannot make our server call somewhere else. */
const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const Sub = z.object({
  endpoint: z.url().max(999).refine((u) => u.startsWith("https://") && HOSTS.test(new URL(u).hostname), "This browser is not supported yet."),
  keys: z.object({ p256dh: z.string().min(20).max(199), auth: z.string().min(8).max(99) }),
});
export const GET = route(async () => ({ key: process.env.PUSH_ON === "true" ? process.env.VAPID_PUBLIC_KEY ?? null : null }));
export const POST = route(async (req) => {
  limit(req, "push", 10);
  const me = await mustUser();
  const s = await body(req, Sub);
  await must(adminDb().from("push_subs").upsert({ user_id: me.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth }, { onConflict: "endpoint" }).select("id"));
  await must(userDb(me.jwt).from("donors").update({ by_push: true }).eq("user_id", me.id).select("user_id"));
});
