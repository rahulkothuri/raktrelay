import { describe, expect, it } from "vitest";
import { inQuietHours, istParts, nextSafeDay, notEligible, pickDonors, type DonorRow, type NeedRow } from "@/lib/matching";
import { parseCampDay, toCamps } from "@/lib/camps";

const NOON = Date.parse("2026-12-24T12:00:00+05:30"), NIGHT = Date.parse("2026-12-24T23:30:00+05:30");
const donor = (x: Partial<DonorRow> = {}): DonorRow => ({
  user_id: "d", first_name: "Ravi", blood_group: "O+", sex: "male", birth_year: 1995, weight_ok: true, area: "x",
  lat: 17.42, lon: 78.45, travel_km: 40, last_donated: null, quiet_from: 22, quiet_to: 7, wake_if_urgent: false,
  by_email: true, by_push: false, paused: false, ...x,
});
const need = (x: Partial<NeedRow> = {}): NeedRow => ({ blood_group: "O+", component: "red_cells", lat: 17.42, lon: 78.45, needed: "now", ...x });
const ids = (...a: Parameters<typeof pickDonors>) => pickDonors(...a).map((p) => p.donor.user_id);

describe("who may be asked", () => {
  it("waits 90 days for men and 120 for women", () => {
    expect(nextSafeDay("2026-09-25", "male")).toBe("2026-12-24");
    expect(notEligible(donor({ last_donated: "2026-09-25" }), NOON)).toBeNull();
    expect(notEligible(donor({ last_donated: "2026-09-26" }), NOON)).toBe("too_soon");
    expect(notEligible(donor({ last_donated: "2026-09-25", sex: "female" }), NOON)).toBe("too_soon");
  });
  it("uses the India date, not UTC", () => {
    expect(istParts(Date.parse("2026-12-24T19:00:00Z"))).toEqual({ day: "2026-12-25", hour: 0, year: 2026 });
  });
  it("refuses anyone who could be under 18 or over 65", () => {
    expect(notEligible(donor({ birth_year: 2008 }), NOON)).toBe("age");
    expect(notEligible(donor({ birth_year: 2007 }), NOON)).toBeNull();
    expect(notEligible(donor({ birth_year: 1961, last_donated: "2020-01-01" }), NOON)).toBeNull();
    expect(notEligible(donor({ birth_year: 1960, last_donated: "2020-01-01" }), NOON)).toBe("age");
  });
  it("refuses a first donation after 60", () => {
    expect(notEligible(donor({ birth_year: 1966 }), NOON)).toBeNull();
    expect(notEligible(donor({ birth_year: 1965 }), NOON)).toBe("first_time");
    expect(notEligible(donor({ birth_year: 1965, last_donated: "2020-01-01" }), NOON)).toBeNull();
  });
  it("never asks anyone over 60 for platelets or plasma", () => {
    const older = donor({ birth_year: 1965, last_donated: "2020-01-01" });
    for (const component of ["platelets", "plasma"] as const) { expect(ids(need({ component }), [older], 1, NOON)).toEqual([]); expect(ids(need({ component }), [donor({ birth_year: 1966 })], 1, NOON)).toEqual(["d"]); }
    for (const component of ["red_cells", "whole_blood"] as const) expect(ids(need({ component }), [older], 1, NOON)).toEqual(["d"]);
  });
  it("respects paused and weight", () => {
    expect(notEligible(donor({ paused: true }), NOON)).toBe("paused");
    expect(notEligible(donor({ weight_ok: false }), NOON)).toBe("weight");
  });
});

describe("waves", () => {
  it("never asks an incompatible group", () => {
    expect(ids(need(), [donor({ blood_group: "A+" }), donor({ blood_group: "AB+" })], 3, NOON)).toEqual([]);
    expect(ids(need({ blood_group: "Oh+" }), [donor(), donor({ blood_group: "O-" })], 3, NOON)).toEqual([]);
    expect(ids(need({ component: "platelets" }), [donor({ blood_group: "O-" })], 3, NOON)).toEqual([]);
  });
  it("widens by distance and also respects how far the donor travels", () => {
    const far = donor({ user_id: "far", lat: 17.52 }); // about 11 km
    expect(ids(need(), [far], 1, NOON)).toEqual([]);
    expect(ids(need(), [far], 2, NOON)).toEqual(["far"]);
    expect(ids(need(), [{ ...far, travel_km: 5 }], 3, NOON)).toEqual([]);
  });
  it("lets people sleep unless they chose to be woken for urgent needs", () => {
    expect(inQuietHours(23, 22, 7)).toBe(true);
    expect(inQuietHours(7, 22, 7)).toBe(false);
    expect(inQuietHours(14, 13, 15)).toBe(true);
    expect(ids(need(), [donor()], 1, NIGHT)).toEqual([]);
    expect(ids(need(), [donor({ wake_if_urgent: true })], 1, NIGHT)).toEqual(["d"]);
    expect(ids(need({ needed: "tomorrow" }), [donor({ wake_if_urgent: true })], 1, NIGHT)).toEqual([]);
  });
  it("asks the same group first, skips those already asked, and stops at the limit", () => {
    const list = [donor({ user_id: "neg", blood_group: "O-" }), donor({ user_id: "same", lat: 17.45 }), donor({ user_id: "asked" })];
    expect(ids(need(), list, 1, NOON, new Set(["asked"]))).toEqual(["same", "neg"]);
    expect(pickDonors(need(), Array.from({ length: 60 }, (_, i) => donor({ user_id: String(i) })), 1, NOON)).toHaveLength(15);
  });
});

describe("camps", () => {
  it("reads the source's dates and drops past, duplicate and personal data", () => {
    expect(parseCampDay("24-Dec-2026")).toBe("2026-12-24");
    expect(parseCampDay("soon")).toBeNull();
    const row = { campDate: "27-Dec-2026", campTime: "10:00", campName: "Camp", campVenue: "Hall", conductedBy: "A Person", contact: "9876543210", hospName: "Centre", campReqNo: 5, districtName: "X" };
    const camps = toCamps([row, row, { ...row, campReqNo: 6, campDate: "01-Dec-2026" }], "2026-12-24");
    expect(camps).toHaveLength(1);
    expect(JSON.stringify(camps)).not.toContain("A Person");
    expect(camps[0]!.phones).toEqual(["+919876543210"]);
  });
});
