import { acceptableGroups, type Group } from "./blood";
import { GAP_DAYS, addDays, notEligible, type DonorRow } from "./matching";

/**
 * Whose turn it is in a thalassemia circle. Fixed and tested, never decided by an AI model. The hospital always has the final say.
 * Sources: Thalassaemia International Federation, "Guidelines for the Management of Transfusion Dependent Thalassaemia", 4th edition (2021), chapter 2:
 * a transfusion every 2 to 5 weeks; red cells no older than one week (CPD-A bags) or two weeks (additive solution); no blood from first-degree relatives.
 * India's "Prevention and Control of Hemoglobinopathies" guidelines (National Health Mission, 2016): every 2 to 4 weeks, 1 to 2 units or more.
 */
export const EVERY = [14, 21, 28, 35] as const;
export const GIVE_FROM = 7, GIVE_BY = 2;   // days before the transfusion: fresh enough, with time left for the centre's tests
export const MAX_MEMBERS = 30;

export interface CircleRule { blood_group: Group; units: number; every_days: number; next_day: string }
export interface Member { id: string; donor: DonorRow }
export interface TurnAnswer { donor_id: string | null; day: string; answer: "yes" | "no" | "gave"; at?: string }
export type TurnState = "gave" | "yes" | "asked";
export interface Turn { day: string; from: string; by: string; people: { id: string | null; state: TurnState }[]; short: number }

/** Enough people for everyone to rest for the longest safe gap, plus two in case someone is unwell. */
export const circleSize = (units: number, every: number) => Math.ceil(GAP_DAYS.female / every) * units + 2;

/** The next transfusion day on or after today. The dates keep rolling, so the family sets them only once. */
export function upcoming(c: Pick<CircleRule, "next_day" | "every_days">, today: string) {
  const late = Math.round((Date.parse(today) - Date.parse(c.next_day)) / 864e5);
  return late <= 0 ? c.next_day : addDays(c.next_day, Math.ceil(late / c.every_days) * c.every_days);
}

const noon = (day: string) => Date.parse(`${day}T12:00:00+05:30`);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Works out the next `count` turns. People who said yes keep their turn while it is safe; the rest goes to whoever has rested longest. */
export function planTurns(c: CircleRule, members: Member[], answers: TurnAnswer[], today: string, count: number): Turn[] {
  const groups = new Set(acceptableGroups(c.blood_group, "red_cells"));
  const last = new Map(members.map((m) => [m.id, m.donor.last_donated]));
  const safe = (m: Member, on: string) => groups.has(m.donor.blood_group) && notEligible({ ...m.donor, last_donated: last.get(m.id) ?? null }, noon(on)) === null;
  const promised = (id: string, after: string) => answers.filter((a) => a.donor_id === id && a.answer === "yes" && a.day > after).map((a) => addDays(a.day, -GIVE_BY));
  const out: Turn[] = [];
  let day = upcoming(c, today);
  for (let i = 0; i < count; i++, day = addDays(day, c.every_days)) {
    const by = addDays(day, -GIVE_BY), from = [addDays(day, -GIVE_FROM), today].sort()[1]!, said = answers.filter((a) => a.day === day);
    const people: Turn["people"] = said.filter((a) => a.answer === "gave").map((a) => ({ id: a.donor_id, state: "gave" }));
    const busy = new Set(said.map((a) => a.donor_id));
    if (today <= by) {
      for (const a of said) {
        const m = a.answer === "yes" ? members.find((x) => x.id === a.donor_id) : undefined;
        if (m && people.length < c.units && safe(m, by)) { people.push({ id: m.id, state: "yes" }); last.set(m.id, by); }
      }
      const free = members.filter((m) => !busy.has(m.id) && safe(m, by) && !promised(m.id, day).some((later) => days(by, later) < GAP_DAYS[m.donor.sex]));
      // Same group first, so scarce O- donors are kept for the children who can take nothing else.
      const other = (m: Member) => (m.donor.blood_group === c.blood_group ? 0 : 1);
      free.sort((a, b) => other(a) - other(b) || (last.get(a.id) ?? "").localeCompare(last.get(b.id) ?? ""));
      for (const m of free.slice(0, Math.max(0, c.units - people.length))) { people.push({ id: m.id, state: "asked" }); last.set(m.id, by); }
    }
    out.push({ day, from, by, people, short: Math.max(0, c.units - people.length) });
  }
  return out;
}

/** "25 December" */
export const words = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "long" });
/** "between 25 and 29 December", or with both months when they differ. */
export const span = (from: string, by: string) => (from >= by ? `on ${words(by)}` : `between ${from.slice(0, 7) === by.slice(0, 7) ? Number(from.slice(8)) : words(from)} and ${words(by)}`);

/**
 * Which email a donor should get today about a turn, if any. At most two: a question a week before they can give, and one more when it is time.
 * `asked`, `reminded` and `answered` are the days those things happened, or null.
 */
export function mailDue(t: Pick<Turn, "day" | "by">, state: "asked" | "yes", today: string, was: { asked: string | null; reminded: string | null; answered: string | null }): "ask" | "remind" | null {
  const opens = addDays(t.day, -GIVE_FROM);
  if (today > t.by || today < addDays(opens, -7)) return null;
  if (state === "asked" && !was.asked) return "ask";
  if (was.reminded || today < opens) return null;
  // Someone who was asked or said yes only just now does not need another email yet.
  const since = state === "yes" ? was.answered : was.asked;
  return !since || days(since, today) >= (state === "yes" ? 1 : 2) ? "remind" : null;
}

/** The last transfusion with enough donors before the first gap, looking one year ahead. Null when even the next one is short. */
export function coveredUntil(turns: Turn[]): string | null {
  const gap = turns.findIndex((t) => t.short > 0);
  return gap === 0 || !turns.length ? null : turns[(gap < 0 ? turns.length : gap) - 1]!.day;
}
