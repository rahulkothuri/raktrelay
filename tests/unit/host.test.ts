import { describe, expect, it } from "vitest";
import { calendar, hourText, mayHoldCamp, plan } from "@/lib/host";
import { isOver, slotSize } from "@/lib/server/host";

describe("planning a blood camp", () => {
  it("matches the pace in the Drugs Rules: 120 donors in 5 hours is one team, 121 is two", () => {
    expect(plan(120, 9, 14)).toMatchObject({ hours: 5, teams: 1, perHour: 24, beds: [6, 8] });
    expect(plan(121, 9, 14).teams).toBe(2);
    expect(plan(70, 9, 12).teams).toBe(1);
    expect(plan(100, 9, 14).people).toEqual(["1 doctor", "2 nurses", "2 counsellors", "3 technicians", "2 attendants"]);
  });
  it("offers only the kinds of blood centre that may hold a camp", () => {
    const ok = (type: string, name = "City Blood Centre") => mayHoldCamp({ type, name });
    expect(["Govt.", "Red Cross", "Charitable/Vol"].map((t) => ok(t))).toEqual([true, true, true]);
    expect([ok("Private"), ok(""), ok("Govt.", "CHC Blood Storage Unit"), ok("Govt.", "BSU Kota")]).toEqual([false, false, false, false]);
  });
  it("closes at the last hour, India time, and never makes too few places", () => {
    const c = { day: "2027-01-10", from_hour: 9, to_hour: 14, expected: 100 };
    expect(isOver(c, Date.parse("2027-01-10T08:29:00Z"))).toBe(false); expect(isOver(c, Date.parse("2027-01-10T08:30:00Z"))).toBe(true);
    expect(slotSize(c)).toBe(20); expect(slotSize({ ...c, to_hour: 16 }) * 7).toBeGreaterThanOrEqual(100);
    expect([0, 9, 12, 14].map(hourText)).toEqual(["12 am", "9 am", "12 pm", "2 pm"]);
  });
  it("writes a calendar entry in the right time zone, with safe text", () => {
    const ics = calendar({ id: "x", title: "Rose; Park, A\nATTENDEE:evil", venue: "रक्तदान शिविर ".repeat(12), day: "2027-01-10", from: 9, to: 14, status: "planning" }, "https://e.in/c/t", 0);
    expect(ics).toContain("DTSTART:20270110T033000Z"); expect(ics).toContain("DTEND:20270110T083000Z"); expect(ics).toContain("STATUS:TENTATIVE");
    expect(ics).toContain("Rose\\; Park\\, A\\nATTENDEE:evil"); expect(ics).not.toMatch(/^ATTENDEE/m);
    for (const l of ics.split("\r\n")) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
  });
});
