import { engine, engineOn } from "@/lib/server/engine";
import { Refuse, limit, route } from "@/lib/server/http";

/** Gives this visitor a private address for one conversation. It stops working after a minute. */
export const POST = route(async (req) => {
  limit(req, "voice", 4);
  const off = new Refuse(503, "The voice helper is not available right now. You can search by typing instead.");
  if (!engineOn()) throw off;
  try { return await engine<{ url: string }>("voice", {}); }
  catch (err) { console.error("voice link", err instanceof Error ? err.message : "unknown"); throw off; }
});
