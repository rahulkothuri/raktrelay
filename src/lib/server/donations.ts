import { must, type Db } from "./db";

/** The newest donation decides when the donor may next be asked, so it is always worked out from the list. */
export async function syncLast(db: Db, userId: string) {
  const [last] = await must<{ donated_on: string }[]>(db.from("donations").select("donated_on").order("donated_on", { ascending: false }).limit(1));
  await must(db.from("donors").update({ last_donated: last?.donated_on ?? null }).eq("user_id", userId).select("user_id"));
}
