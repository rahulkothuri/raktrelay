import { z } from "zod";
import { engine } from "@/lib/server/engine";
import { underDailyCap } from "@/lib/server/cap";
import { body, limit, route } from "@/lib/server/http";

export interface Place { title: string; label: string; lat: number; lon: number }
/** POST, so what someone is searching for never lands in a web address or an access log. */
export const POST = route(async (req) => {
  limit(req, "places", 60);
  const q = await body(req, z.object({ q: z.string().trim().min(3).max(100), lat: z.number().min(6).max(38).optional(), lon: z.number().min(68).max(98).optional() }));
  await underDailyCap("places");
  return engine<{ places: Place[] }>("places", q);
});
