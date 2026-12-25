import { describe, expect, it } from "vitest";
import { circleSize, coveredUntil, mailDue, planTurns, span, upcoming, type CircleRule, type Member, type TurnAnswer } from "@/lib/circle";
import { addDays, nextSafeDay, type DonorRow } from "@/lib/matching";

const TODAY = "2026-12-25";
const member = (id: string, x: Partial<DonorRow> = {}): Member => ({ id, donor: { user_id: id, first_name: id, blood_group: "O+", sex: "female", birth_year: 1995, weight_ok: true, area: "x", lat: 17, lon: 78, travel_km: 40, last_donated: null, quiet_from: 22, quiet_to: 7, wake_if_urgent: false, by_email: true, by_push: false, paused: false, ...x } });
const rule = (x: Partial<CircleRule> = {}): CircleRule => ({ blood_group: "O+", units: 1, every_days: 21, next_day: "2027-01-05", ...x });
const many = (n: number, x: Partial<DonorRow> = {}) => Array.from({ length: n }, (_, i) => member(`m${i}`, x));
const who = (t: { people: { id: string | null }[] }[]) => t.map((x) => x.people.map((p) => p.id).join("+"));
const YEAR = 18;

describe("taking turns in a circle", () => {
  it("covers a whole year with the size it suggests, for every rhythm, even if all donors are women", () => {
    for (const every_days of [14, 21, 28, 35]) for (const units of [1, 2, 3]) {
      const t = planTurns(rule({ every_days, units }), many(circleSize(units, every_days) - 2), [], TODAY, Math.ceil(365 / every_days));
      expect(t.every((x) => x.short === 0), `${every_days}/${units}`).toBe(true);
    }
    expect([circleSize(1, 21), circleSize(1, 14), circleSize(2, 21)]).toEqual([8, 11, 14]);
  });
  it("never plans anyone inside their safe gap", () => {
    for (const sex of ["male", "female"] as const) {
      const seen = new Map<string, string>([["m0", "2026-11-01"]]);
      const ms = many(4, { sex }); ms[0]!.donor.last_donated = "2026-11-01";
      for (const t of planTurns(rule(), ms, [], TODAY, YEAR)) for (const p of t.people) { const l = seen.get(p.id!); if (l) expect(nextSafeDay(l, sex)! <= t.by, `${p.id} ${l} ${t.by}`).toBe(true); seen.set(p.id!, t.by); }
    }
  });
  it("shares the turns fairly and shows how long the circle is covered", () => {
    const t = planTurns(rule(), many(3), [], TODAY, YEAR);
    expect(who(t).slice(0, 7)).toEqual(["m0", "m1", "m2", "", "", "", "m0"]);
    expect(coveredUntil(t)).toBe("2027-02-16");
    expect(coveredUntil(planTurns(rule(), [], [], TODAY, YEAR))).toBeNull();
    expect(coveredUntil(planTurns(rule(), many(6), [], TODAY, YEAR))).toBe(addDays("2027-01-05", 21 * 17));
  });
  it("moves on when someone says no, and keeps a yes", () => {
    const a = (donor_id: string, answer: TurnAnswer["answer"], day = "2027-01-05"): TurnAnswer => ({ donor_id, day, answer });
    expect(who(planTurns(rule(), many(3), [a("m0", "no")], TODAY, 2))).toEqual(["m1", "m0"]);
    expect(planTurns(rule(), many(3), [a("m2", "yes")], TODAY, 1)[0]!.people).toEqual([{ id: "m2", state: "yes" }]);
    // m0 promised the third turn, so the first turn must not use up their safe gap.
    expect(who(planTurns(rule(), many(2), [a("m0", "yes", "2027-02-16")], TODAY, 3))).toEqual(["m1", "", "m0"]);
  });
  it("replaces someone who gave blood elsewhere after saying yes, and counts a gift once made", () => {
    const ms = many(2); ms[0]!.donor.last_donated = "2026-12-24";
    expect(who(planTurns(rule(), ms, [{ donor_id: "m0", day: "2027-01-05", answer: "yes" }], TODAY, 1))).toEqual(["m1"]);
    expect(planTurns(rule(), ms, [{ donor_id: "m0", day: "2027-01-05", answer: "gave" }], TODAY, 1)[0]).toMatchObject({ short: 0, people: [{ id: "m0", state: "gave" }] });
    expect(planTurns(rule(), ms, [{ donor_id: null, day: "2027-01-05", answer: "gave" }], TODAY, 1)[0]!.short).toBe(0);
  });
  it("uses only safe groups, the child's own group first, and nobody who paused", () => {
    expect(who(planTurns(rule(), [member("neg", { blood_group: "O-" }), member("bad", { blood_group: "A+" }), member("off", { paused: true }), member("pos")], [], TODAY, 3))).toEqual(["pos", "neg", ""]);
    expect(who(planTurns(rule({ blood_group: "Oh+" }), [member("o")], [], TODAY, 1))).toEqual([""]);
  });
  it("asks for blood in the week before, and nobody new once it is too late to test it", () => {
    expect(planTurns(rule(), many(1), [], TODAY, 1)[0]).toMatchObject({ day: "2027-01-05", from: "2026-12-29", by: "2027-01-03" });
    expect(planTurns(rule(), many(1), [], "2027-01-01", 1)[0]!.from).toBe("2027-01-01");
    expect(planTurns(rule(), many(1), [], "2027-01-04", 1)[0]!.short).toBe(1);
  });
  it("rolls the date forward by itself", () => {
    expect(upcoming(rule(), "2027-01-05")).toBe("2027-01-05"); expect(upcoming(rule(), "2027-01-06")).toBe("2027-01-26"); expect(upcoming(rule(), "2027-03-01")).toBe("2027-03-09");
  });
});

describe("emails about a turn", () => {
  const t = { day: "2027-01-15", by: "2027-01-13" }, none = { asked: null, reminded: null, answered: null }; // may give from 8 January
  it("asks once, a week before the donor can give", () => {
    expect(mailDue(t, "asked", "2026-12-31", none)).toBeNull();
    expect(mailDue(t, "asked", "2027-01-01", none)).toBe("ask");
    for (const d of ["2027-01-02", "2027-01-07"]) expect(mailDue(t, "asked", d, { ...none, asked: "2027-01-01" })).toBeNull();
  });
  it("reminds once when it is time, with or without an answer", () => {
    expect(mailDue(t, "asked", "2027-01-08", { ...none, asked: "2027-01-01" })).toBe("remind");
    expect(mailDue(t, "yes", "2027-01-07", { ...none, answered: "2027-01-02" })).toBeNull();
    expect(mailDue(t, "yes", "2027-01-08", { ...none, answered: "2027-01-02" })).toBe("remind");
    expect(mailDue(t, "yes", "2027-01-09", { ...none, answered: "2027-01-02", reminded: "2027-01-08" })).toBeNull();
  });
  it("does not chase someone who was asked or said yes today, and stops when it is too late", () => {
    expect(mailDue(t, "asked", "2027-01-10", none)).toBe("ask");
    expect(mailDue(t, "asked", "2027-01-10", { ...none, asked: "2027-01-10" })).toBeNull();
    expect(mailDue(t, "yes", "2027-01-10", { ...none, answered: "2027-01-10" })).toBeNull();
    expect(mailDue(t, "asked", "2027-01-14", none)).toBeNull();
  });
  it("writes dates the short way", () => { expect(span("2026-12-25", "2026-12-29")).toBe("between 25 and 29 December"); expect(span("2027-02-25", "2027-03-02")).toBe("between 25 February and 2 March"); expect(span("2027-01-03", "2027-01-03")).toBe("on 3 January"); });
});
