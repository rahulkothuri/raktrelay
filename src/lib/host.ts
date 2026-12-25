/**
 * Planning a blood camp.
 * Who may hold one, the team and the pace come from the Drugs Rules, Schedule F, Part XII-B, "Blood donation camps":
 * one team takes blood from 50 to 70 donors in about 3 hours, or 100 to 120 in 5 hours, at 6 to 8 donor tables.
 * The organiser's jobs come from the health ministry's "Guidelines for Voluntary Blood Donation", chapter 9.
 */
export const PER_TEAM_HOUR = 24;
export const TEAM: [number, string, string][] = [[1, "doctor", "doctors"], [2, "nurse", "nurses"], [2, "counsellor", "counsellors"], [3, "technician", "technicians"], [2, "attendant", "attendants"]];
export const EXPECTED = [30, 50, 75, 100, 150, 200, 300, 500] as const;
export const MAX_DAYS_AHEAD = 180;

export function plan(expected: number, from: number, to: number) {
  const hours = Math.max(1, to - from), teams = Math.max(1, Math.ceil(expected / (hours * PER_TEAM_HOUR)));
  return { hours, teams, perHour: Math.ceil(expected / hours), beds: [6 * teams, 8 * teams] as const, people: TEAM.map(([n, one, many]) => `${n * teams} ${n * teams === 1 ? one : many}`) };
}

export const JOBS = [
  ["visit", "The blood centre has seen the place"],
  ["council", "The centre has told the State Blood Transfusion Council"],
  ["power", "Steady electricity, good light and fresh air"],
  ["wash", "Somewhere for staff to wash their hands"],
  ["room", "Beds, chairs and tables, and room to rest afterwards"],
  ["food", "Drinking water, a drink and a snack for every donor"],
  ["waste", "Agreed who takes the medical waste away"],
] as const;
export const JOB_IDS = JOBS.map(([id]) => id);

/** Only these may hold a camp. Private hospital blood centres and storage units may not. */
export const mayHoldCamp = (c: { type: string; name: string }) => /^(govt|red cross|charitable)/i.test(c.type.trim()) && !/storage|\bbsu\b/i.test(c.name);
export const kindOf = (type: string) => (/^govt/i.test(type) ? "Government" : /^red/i.test(type) ? "Red Cross" : "Charitable");

export const hourText = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
export const GOV_FORM = "https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/onlineCampRequestNewBB.cnt";

/** A calendar file, so the day lands in the phone's own calendar. Text is escaped and long lines are folded, as the format asks. */
export function calendar(c: { id: string; title: string; venue: string; day: string; from: number; to: number; status: "planning" | "confirmed" | "cancelled" }, url: string, now = Date.now()) {
  const esc = (s: string) => s.replace(/[\\;,]/g, (x) => `\\${x}`).replace(/\r?\n/g, "\\n");
  const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const at = (h: number) => utc(Date.parse(`${c.day}T00:00:00+05:30`) + h * 36e5);
  const size = (s: string) => new TextEncoder().encode(s).length;
  const fold = (line: string) => { const out: string[] = []; let part = ""; for (const ch of line) { if (size(part + ch) > 73) { out.push(part); part = ch; } else part += ch; } return [...out, part].join("\r\n "); };
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//RaktRelay//Blood camp//EN", "METHOD:PUBLISH", "BEGIN:VEVENT", `UID:${c.id}@raktrelay`, `DTSTAMP:${utc(now)}`, `DTSTART:${at(c.from)}`, `DTEND:${at(c.to)}`,
    `SUMMARY:${esc(`Blood camp: ${c.title}`)}`, `LOCATION:${esc(c.venue)}`, `DESCRIPTION:${esc(`Check this page before you leave: ${url}\nEat something, drink water, and bring a photo ID.`)}`, `URL:${url}`, `STATUS:${{ planning: "TENTATIVE", confirmed: "CONFIRMED", cancelled: "CANCELLED" }[c.status]}`, "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
}
