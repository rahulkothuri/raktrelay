/**
 * One-time repair of blood centre positions with Amazon Location. Costs about $4 per 1,000 lookups, so answers are kept in a file and never bought twice.
 * Run: npx esbuild scripts/positions.ts --bundle --platform=node --format=esm --packages=external --outfile=.next/positions.mjs
 *      AWS_PROFILE=... AWS_REGION=ap-south-1 node .next/positions.mjs <answers.json> <max lookups> [backend url to fill]
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { GeoPlacesClient, SearchTextCommand } from "@aws-sdk/client-geo-places";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { centresInState, stockInState } from "../src/lib/eraktkosh";
import { judge, type Found, type Place } from "../src/lib/positions";
import { STATES } from "../src/lib/states";

const [file, max, backend] = [process.argv[2]!, Number(process.argv[3]), process.argv[4]];
const saved: { answers: Record<string, Found>; places: Record<string, Place & { state: number }> } = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { answers: {}, places: {} };
const geo = new GeoPlacesClient({ maxAttempts: 5 });
let bought = 0;
async function ask(q: string): Promise<Found | undefined> {
  if (saved.answers[q]) return saved.answers[q];
  if (bought >= max) return undefined;
  bought++;
  const r = (await geo.send(new SearchTextCommand({ QueryText: q, MaxResults: 1, Language: "en", IntendedUse: "Storage", Filter: { IncludeCountries: ["IND"] }, BiasPosition: [78.96, 22.59] }))).ResultItems?.[0];
  return (saved.answers[q] = { type: r?.PlaceType, title: r?.Title, region: r?.Address?.Region?.Name, near: `${r?.Address?.Label ?? ""} ${r?.Address?.SubRegion?.Name ?? ""}`, lon: r?.Position?.[0], lat: r?.Position?.[1] });
}
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) { const it = items.values(); await Promise.all(Array.from({ length: n }, async () => { for (const x of it) await fn(x); })); }

const jobs: { id: string; state: number; stateName: string; name: string; town: string }[] = [];
await pool(STATES, 5, async ([code, stateName]) => {
  const [centres, a, b] = await Promise.all([centresInState(code), stockInState(code, "red_cells"), stockInState(code, "whole_blood")]);
  const known = new Map(centres.data.map((c) => [c.id, c]));
  for (const s of new Map([...a.data, ...b.data].filter((s) => Object.values(s.units).some((n) => n! > 0)).map((s) => [s.id, s])).values())
    if (!known.get(s.id)?.locationReliable) {
      const parts = s.address.split(",").map((p) => p.trim()).filter(Boolean);
      jobs.push({ id: s.id, state: code, stateName, name: (known.get(s.id)?.name || s.name).replace(/^m\/?s\.?\s+/i, ""), town: [...new Set(parts.slice(-3, -1))].join(", ") });
    }
});
const todo = jobs.filter((j) => !saved.places[j.id]), towns = new Set<string>();
const place = (j: (typeof jobs)[number], p: Place | null) => { if (p) saved.places[j.id] = { ...p, state: j.state }; };
try {
  // Small public health centres carry their town's name, so the town is asked once and shared.
  await pool(todo, 12, async (j) => { if (!/\b(chc|phc|fru|bsu|ah|sdh)\b/i.test(j.name)) place(j, judge(j.name, j.town, j.stateName, await ask(`${j.name}, ${j.town}, ${j.stateName}`.slice(0, 190)))); });
  for (const j of todo) if (!saved.places[j.id] && j.town) towns.add(`${j.town}, ${j.stateName}`);
  await pool([...towns], 12, async (q) => { await ask(q); });
  for (const j of todo) if (!saved.places[j.id] && j.town) { const p = judge(j.name, j.town, j.stateName, saved.answers[`${j.town}, ${j.stateName}`]); place(j, p && { ...p, exact: false }); }
} finally { writeFileSync(file, JSON.stringify(saved)); }
const got = Object.values(saved.places);
console.log({ needed: jobs.length, bought, exact: got.filter((p) => p.exact).length, townOnly: got.filter((p) => !p.exact).length, stillMissing: jobs.filter((j) => !saved.places[j.id]).length });
if (backend) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createClient<any>(backend, { awsCredentialsProvider: fromNodeProviderChain() });
  const rows = Object.entries(saved.places).map(([centre_id, p]) => ({ centre_id, state_code: p.state, lat: p.lat, lon: p.lon, exact: p.exact }));
  for (let i = 0; i < rows.length; i += 200) { const { error } = await db.from("centre_places").upsert(rows.slice(i, i + 200), { onConflict: "centre_id" }).select("centre_id"); if (error) throw new Error(error.message); }
  console.log("filled", rows.length);
}
