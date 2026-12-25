import { adminDb, must } from "@/lib/server/db";
import { limit, route, Refuse } from "@/lib/server/http";

/** Turns donor emails off. Mail apps call this themselves from their Unsubscribe button, so it needs only the private link, not a sign-in. */
export const POST = route<{ params: Promise<{ token: string }> }>(async (req, { params }) => {
  limit(req, "stop", 20);
  const { token } = await params;
  const hit = /^[0-9a-f]{32}$/.test(token) ? await must<object[]>(adminDb().from("donors").update({ by_email: false }).eq("stop_token", token).select("user_id")) : [];
  if (!hit.length) throw new Refuse(404, "This link does not work any more.");
}, { anyOrigin: true });
