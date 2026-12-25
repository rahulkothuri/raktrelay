import { gzipSync } from "node:zlib";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GROUPS, type Group } from "../../src/lib/blood";
import { stockInState, type Stock } from "../../src/lib/eraktkosh";
import { istParts } from "../../src/lib/matching";
import { freshnessOf } from "../../src/lib/search";
import { adminDb, must } from "../../src/lib/server/db";
import { STATES } from "../../src/lib/states";

const s3 = new S3Client({});

export function totals(day: string, state: number, stock: Stock[], now: number) {
  return GROUPS.map((group: Group) => {
    let units = 0, fresh = 0, centres = 0;
    for (const s of stock) {
      const n = s.units[group] ?? 0;
      if (!n) continue;
      units += n; centres++;
      if (freshnessOf(s, now) !== "old") fresh += n;
    }
    return { day, state_code: state, blood_group: group, units, fresh_units: fresh, centres };
  });
}

/** Once a day: keep the full list in S3 and the totals in the database. Two states at a time, to be gentle with the source. */
export async function handler() {
  const now = Date.now(), { day } = istParts(now), queue = [...STATES], failed: string[] = [];
  const full: Record<string, unknown> = {}, rows: ReturnType<typeof totals> = [];
  await Promise.all([0, 1].map(async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      try {
        const { data } = await stockInState(s[0], "red_cells");
        full[s[0]] = data.map((c) => ({ id: c.id, name: c.name, live: c.live, updatedAt: c.updatedAt, units: c.units }));
        rows.push(...totals(day, s[0], data, now));
      } catch { failed.push(s[1]); }
    }
  }));
  if (!rows.length) throw new Error("no state answered");
  await s3.send(new PutObjectCommand({ Bucket: process.env.BUCKET, Key: `red-cells/${day.slice(0, 4)}/${day}.json.gz`, Body: gzipSync(JSON.stringify({ day, takenAt: new Date(now).toISOString(), failed, states: full })), ContentType: "application/json", ContentEncoding: "gzip" }));
  await must(adminDb().from("stock_daily").upsert(rows, { onConflict: "day,state_code,blood_group" }).select("day"));
  const out = { msg: "snapshot", day, states: Object.keys(full).length, failed };
  console.log(JSON.stringify(out));
  return out;
}
