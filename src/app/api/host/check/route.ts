import { z } from "zod";
import { body, limit, route } from "@/lib/server/http";
import { sameDay } from "@/lib/server/host";

/** Before a camp is made: is another camp already listed nearby on that day? */
export const POST = route(async (req) => {
  limit(req, "hostcheck", 30);
  const q = await body(req, z.object({ lat: z.number().min(6).max(38), lon: z.number().min(68).max(98), near: z.string().max(300), day: z.iso.date() }));
  return { others: await sameDay(q.lat, q.lon, q.near, q.day).catch(() => null) };
});
export const maxDuration = 60;
