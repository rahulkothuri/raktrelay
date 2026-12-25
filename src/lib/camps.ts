/** Upcoming blood donation camps from the public e-RaktKosh list. */
import { cached, getRows, parsePhones, text } from "./eraktkosh";
import { addDays, istParts } from "./matching";

export interface Camp {
  id: string; day: string; time: string; name: string; venue: string; district: string;
  centre: string; phones: string[];
}
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "24-Dec-2026" -> "2026-12-24" */
export function parseCampDay(raw: unknown): string | null {
  const m = /^(\d{1,2})-([a-z]{3})[a-z]*-(\d{4})$/i.exec(text(raw));
  const month = m ? MONTHS.indexOf(m[2]!.toLowerCase()) + 1 : 0;
  return m && month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : null;
}

/** Portal fields repeat themselves ("X, Hyderabad, Rangareddy, Rangareddy") and use "-" for empty. */
export function tidy(raw: unknown): string {
  const seen = new Set<string>();
  return text(raw).split(",").map((p) => p.trim()).filter((p) => { const k = p.toLowerCase(); return /[a-z0-9\u0900-\u0d7f]/i.test(p) && !seen.has(k) && !!seen.add(k); }).join(", ");
}

/** The organiser's personal name is in the source but is dropped here: visitors only need the blood centre. */
export function toCamps(rows: Record<string, unknown>[], from: string): Camp[] {
  const seen = new Set<string>(), out: Camp[] = [];
  for (const r of rows) {
    const day = parseCampDay(r.campDate), name = text(r.campName);
    const district = tidy(r.districtName), venue = tidy(r.campVenue).split(", ").filter((p) => p.toLowerCase() !== district.toLowerCase()).join(", ");
    if (!day || day < from || !name) continue;
    const id = text(r.campReqNo) || `${day}|${name}|${venue}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, day, time: text(r.campTime), name, venue, district, centre: tidy(r.hospName), phones: parsePhones(r.contact) });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name));
}

export async function campsInState(state: number, days = 30, now = Date.now()) {
  const from = istParts(now).day;
  const hit = await cached(`camps:${state}:${from}:${days}`, 3 * 36e5, 24 * 36e5, async () =>
    toCamps(await getRows("camps/details", { stateCode: String(state), districtCode: "-1", startDate: from, endDate: addDays(from, days) }), from));
  return hit;
}
