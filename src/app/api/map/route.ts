import sharp from "sharp";
import { z } from "zod";
import { underDailyCap } from "@/lib/server/cap";
import { engine } from "@/lib/server/engine";
import { limit, route } from "@/lib/server/http";

const Q = z.object({ lat: z.coerce.number().min(6).max(38), lon: z.coerce.number().min(68).max(98), z: z.coerce.number().int().min(9).max(14) });
/** Plain picture of an area, rounded to about 1 km and cached, so it is cheap and says nothing exact about anyone. */
export const GET = route(async (req) => {
  limit(req, "map", 30);
  const p = new URL(req.url).searchParams;
  const q = Q.parse({ lat: p.get("lat"), lon: p.get("lon"), z: p.get("z") });
  await underDailyCap("map");
  const { image } = await engine<{ image: string }>("map", { lat: Math.round(q.lat * 100) / 100, lon: Math.round(q.lon * 100) / 100, zoom: q.z });
  // The original is over 1 MB. This is about a tenth of that, for phones on mobile data.
  const small = await sharp(Buffer.from(image, "base64")).resize(1080).webp({ quality: 60 }).toBuffer();
  return new Response(new Uint8Array(small), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=604800, s-maxage=2592000, immutable" } });
});
