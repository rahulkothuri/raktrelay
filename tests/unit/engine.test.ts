import { describe, expect, it, vi } from "vitest";
import { parseCampDay, tidy, toCamps } from "@/lib/camps";
import { toCentres } from "@/lib/eraktkosh";
import { plainName } from "@/lib/plain-name";
import { rank } from "@/lib/search";
import { judge } from "@/lib/positions";
import { compose, deliverer, mayEmail } from "@/lib/server/deliver";
import { turnLetter } from "@/lib/server/remind";
import { sign, verify } from "@/lib/server/sign";
import type { Outgoing } from "@/lib/server/waves";

const out = { alertId: "a1", token: "t".repeat(24), km: 3.2, donor: { user_id: "u1", first_name: "<b>Ravi</b>", stop_token: "5".repeat(32), by_email: true, by_push: true }, request: { blood_group: "O+", component: "red_cells", hospital: "NIMS & Co", needed: "now", id: "r1" } } as unknown as Outgoing;

describe("sending", () => {
  it("sends nothing and touches nothing while alerts are switched off", async () => {
    const email = vi.fn(), from = vi.fn();
    await deliverer({ on: false, site: "https://x", email, addressOf: async () => "a@b.c", vapid: { publicKey: "p", privateKey: "q", subject: "mailto:a@b.c" } })([out], { from } as never);
    expect(email).not.toHaveBeenCalled(); expect(from).not.toHaveBeenCalled();
  });
  it("emails once when switched on, and records it", async () => {
    const email = vi.fn(async () => {}), eq = vi.fn(async () => ({ data: null })), update = vi.fn(() => ({ eq }));
    await deliverer({ on: true, site: "https://x", email, addressOf: async () => "a@b.c" })([out], { from: () => ({ update }) } as never);
    expect(email).toHaveBeenCalledTimes(1); expect(update).toHaveBeenCalledWith({ delivery: "sent" });
  });
  it("can only reach the AWS simulator in test mode, and nobody when off", () => {
    expect(mayEmail("test", "bounce+a1@simulator.amazonses.com")).toBe(true);
    for (const to of ["a@gmail.com", "x@simulator.amazonses.com.evil.in", "a@gmail.com,b@simulator.amazonses.com", "<a@gmail.com> b@simulator.amazonses.com"]) expect(mayEmail("test", to), to).toBe(false);
    for (const mode of ["false", "", undefined]) expect(mayEmail(mode, "success@simulator.amazonses.com")).toBe(false);
  });
  it("does not email an address that bounced", async () => {
    const email = vi.fn(async () => {});
    await deliverer({ on: true, site: "https://x", email, addressOf: async () => "a@b.c" })([{ ...out, donor: { ...out.donor, by_push: false, email_problem: "bounced" } }], {} as never);
    expect(email).not.toHaveBeenCalled();
  });
  it("escapes names in the email and links to the private answer page", () => {
    const m = compose(out, "https://x");
    expect(m.html).not.toContain("<b>Ravi"); expect(m.html).toContain("NIMS &#38; Co"); expect(m.text).toContain(`https://x/a/${"t".repeat(24)}`); expect(m.text).toContain(`https://x/stop/${"5".repeat(32)}`);
  });
});
describe("a circle reminder", () => {
  const c = { name: "Little <Star>", hospital: "NIMS & Co", share_token: "c".repeat(24) }, t = { day: "2027-01-15", from: "2027-01-08", by: "2027-01-13" }, d = { first_name: "Asha", stop_token: "5".repeat(32) };
  it("says when, where, how to answer and how to stop", () => {
    const m = turnLetter(c, t, "asked", "ask", d, "https://x");
    expect(m.title).toBe("Can you give blood between 8 and 13 January?");
    for (const s of ["15 January", "NIMS & Co", `https://x/g/${"c".repeat(24)}`, `https://x/stop/${"5".repeat(32)}`]) expect(m.text).toContain(s);
    expect(m.html).not.toContain("<Star>"); expect(m.oneClick).toBe(`https://x/api/stop/${"5".repeat(32)}`);
    expect(turnLetter(c, t, "asked", "remind", d, "https://x").text).toContain("We do not have your answer yet"); expect(turnLetter(c, t, "yes", "remind", d, "https://x").title).toBe("Please give blood between 8 and 13 January");
  });
});
describe("the hospital name a stranger types", () => {
  it("keeps real names", () => {
    for (const n of ["NIMS Hospital, Punjagutta, Hyderabad 500082", "K.E.M. Hospital, Mumbai", "St. John's Medical College", "एम्स अस्पताल, नई दिल्ली", "108 Hospital (Block 2/3)"]) expect(plainName(n), n).toBe(n);
    expect(plainName("Dr.Reddy  Hospital")).toBe("Dr. Reddy Hospital");
  });
  it("refuses links, addresses and phone numbers, and breaks bare domains", () => {
    for (const n of ["http://evil.in", "Go to //evil.in", "WWW.evil.in", "ｗｗｗ.evil.in", "a@b.in", "Call 98765 43210", "Call +91-98765-43210", "<b>x</b>"]) expect(plainName(n), n).toBeNull();
    expect(plainName("Win at evil.com")).toBe("Win at evil. com"); expect(plainName("NIMS\r\nBcc: x")).toBe("NIMS Bcc: x");
  });
});
describe("calls between the site and the engine", () => {
  const key = "k".repeat(40), now = Date.parse("2026-12-24T10:00:00Z");
  it("accepts a fresh signature and refuses a changed, old or empty one", () => {
    const time = String(now), signature = sign(key, "hello", time);
    expect(verify(key, "hello", time, signature, now)).toBe(true);
    expect(verify(key, "hellO", time, signature, now)).toBe(false);
    expect(verify(key, "hello", time, signature, now + 6 * 60_000)).toBe(false);
    expect(verify("", "hello", time, signature, now)).toBe(false);
    expect(verify(key, "hello", undefined, undefined, now)).toBe(false);
  });
});
describe("camps", () => {
  it("cleans dashes and repeats, skips past days, and drops organiser names", () => {
    expect(tidy("-")).toBe(""); expect(tidy("Town Hall,Town Hall, Hyderabad")).toBe("Town Hall, Hyderabad"); expect(parseCampDay("4-Jan-2027")).toBe("2027-01-04"); expect(parseCampDay("soon")).toBeNull();
    const row = { campDate: "26-Dec-2026", campName: "Camp", campVenue: "Hall, Guntur", districtName: "Guntur", hospName: "-", organizer: "Some Person", contact: "9876543210" };
    const list = toCamps([row, { ...row, campDate: "20-Dec-2026", campName: "Past" }], "2026-12-24");
    expect(list).toHaveLength(1); expect(list[0]).toMatchObject({ venue: "Hall", district: "Guntur", centre: "" }); expect(JSON.stringify(list)).not.toContain("Some Person");
  });
});
describe("positions", () => {
  const at = { region: "Gujarat", lat: 22, lon: 71 };
  it("refuses lookalikes, other states and other towns", () => {
    expect(judge("Anmol Blood Bank", "Jasdan, Rajkot", "Gujarat", { ...at, type: "PointOfInterest", title: "Anmol Bakery", near: "Jasdan Rajkot" })).toBeNull();
    expect(judge("Anmol Blood Bank", "Jasdan, Rajkot", "Gujarat", { ...at, type: "PointOfInterest", title: "Anmol Blood Bank", near: "Surat" })).toBeNull();
    expect(judge("Anmol Blood Bank", "Jasdan, Rajkot", "Bihar", { ...at, type: "PointOfInterest", title: "Anmol Blood Bank", near: "Jasdan Rajkot" })).toBeNull();
    expect(judge("Anmol Blood Bank", "Jasdan, Rajkot", "Gujarat", { ...at, type: "PointOfInterest", title: "Anmol Blood Bank", near: "Jasdan Rajkot" })).toMatchObject({ exact: true });
    expect(judge("Anmol Blood Bank", "Jasdan, Rajkot", "Gujarat", { ...at, type: "Locality", title: "Jasdan" })).toMatchObject({ exact: false });
  });
  it("drops positions far outside the state and uses the corrected one", () => {
    const row = (id: string, latitude: number, longitude: number) => ({ hospitalCode: id, name: id, latitude, longitude, stateCode: 28 });
    const cs = toCentres([row("a", 16.1, 80.1), row("b", 16.2, 80.2), row("c", 16.3, 80.3), row("d", 16.4, 80.4), row("x", 28.6, 77.2)]);
    expect(cs.find((c) => c.id === "x")).toMatchObject({ lat: null, locationReliable: false });
    const stock = [{ id: "x", name: "X", address: "", type: "", phones: [], live: true, updatedAt: null, units: { "O+": 3 } }];
    const q = { group: "O+", component: "red_cells", unitsNeeded: 1, lat: 16.2, lon: 80.2, radiusKm: 40 } as const;
    expect(rank(stock, cs, q)).toEqual([]);
    expect(rank(stock, cs, q, Date.now(), new Map([["x", { lat: 16.25, lon: 80.2, exact: false }]]))[0]).toMatchObject({ distanceReliable: false, distanceKm: 5.6 });
  });
});
