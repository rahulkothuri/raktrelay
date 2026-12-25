import { afterEach, describe, expect, it, vi } from "vitest";
import { acceptableGroups, parseQuantities } from "@/lib/blood";
import { parseIst, parsePhones, toCentres, toStock } from "@/lib/eraktkosh";
import { distanceKm } from "@/lib/matching";
import { rank, type SearchInput } from "@/lib/search";
import { POST } from "@/app/api/search/route";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const raw = (id: string, qty: string, over = {}) => ({ hospitalCode: id, hospitalname: `C${id}`, hospitaladd: "x", hospitalcontact: "Phone: 9876543210 ,Fax: -", offline: "1", entrydate: "2026-12-24 16:00:00", components: { "Packed Red Blood Cells": { available_WithQty: qty } }, ...over });
const loc = (id: string, latitude: number, longitude: number) => ({ hospitalCode: id, name: `C${id}`, latitude, longitude, stateCode: 36, phone: "" });
const q: SearchInput = { group: "O+", component: "red_cells", unitsNeeded: 2, lat: 17.4, lon: 78.45, radiusKm: 40 };

describe("compatibility", () => {
  it("never offers Rh positive cells to an Rh negative patient", () => {
    for (const g of ["A-", "B-", "AB-", "O-", "Oh-"] as const) expect(acceptableGroups(g, "red_cells").every((x) => x.endsWith("-"))).toBe(true);
  });
  it("keeps Bombay patients to Bombay blood and never offers it to others", () => {
    expect(acceptableGroups("Oh+", "red_cells")).toEqual(["Oh+", "Oh-"]);
    expect(acceptableGroups("AB+", "red_cells").some((g) => g.startsWith("Oh"))).toBe(false);
  });
  it("offers only the same group for whole blood", () => expect(acceptableGroups("AB+", "whole_blood")).toEqual(["AB+"]));
});

describe("parsing", () => {
  it("reads quantities and drops zeros and unknown groups", () => expect(parseQuantities("A+Ve : 28, AB-Ve : 2, Oh+VE : 1, O-Ve : 0, ZZ : 4")).toEqual({ "A+": 28, "AB-": 2, "Oh+": 1 }));
  it("keeps real numbers and drops PIN codes", () => {
    expect(parsePhones("508001")).toEqual([]);
    expect(parsePhones("9706222999, 9177661313")).toEqual(["+919706222999", "+919177661313"]);
    expect(parsePhones("040-23773333,23772222")).toEqual(["+914023773333"]);
  });
  it("treats timestamps as India time", () => expect(parseIst("2026-12-24 17:30:00")).toBe("2026-12-24T12:00:00.000Z"));
  it("flags placeholder coordinates shared by several centres", () => {
    const c = toCentres([loc("1", 17.385, 78.4867), loc("2", 17.385, 78.4867), loc("3", 17.385, 78.4867), loc("4", 17.44, 78.39)]);
    expect(c.map((x) => x.locationReliable)).toEqual([false, false, false, true]);
  });
});

describe("ranking", () => {
  it("puts fresh nearby stock above an old listing next door", () => {
    const stock = toStock([raw("1", "O+Ve : 9", { entrydate: "2026-05-01 10:00:00" }), raw("2", "O+Ve : 5")], "red_cells");
    const r = rank(stock, toCentres([loc("1", 17.4, 78.451), loc("2", 17.45, 78.5)]), q, NOW);
    expect(r.map((m) => m.id)).toEqual(["2", "1"]);
    expect(r[1]!.freshness).toBe("old");
  });
  it("leaves out incompatible stock and centres beyond the radius", () => {
    const stock = toStock([raw("1", "A+Ve : 50"), raw("2", "O+Ve : 5")], "red_cells");
    expect(rank(stock, toCentres([loc("1", 17.4, 78.46), loc("2", 19, 78.5)]), q, NOW)).toEqual([]);
  });
  it("measures distance correctly", () => expect(distanceKm(17.385, 78.4867, 12.9716, 77.5946)).toBeCloseTo(500, -1));
});

describe("search API", () => {
  afterEach(() => vi.unstubAllGlobals());
  const post = (body: unknown) => POST(new Request("http://x/api/search", { method: "POST", body: JSON.stringify(body) }));
  it("rejects bad input", async () => {
    expect((await post({ group: "Q+", stateCode: 36 })).status).toBe(400);
    expect((await post({ group: "O+" })).status).toBe(400);
  });
  it("asks for a component's every variant and adds the units together", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const id = new URL(url).searchParams.get("componentId");
      const name = id === "14" ? "Single Donor Platelet" : id === "23" ? "Random Donor Platelets" : null;
      return Response.json(name ? [raw("7", "", { components: { [name]: { available_WithQty: "O+Ve : 2" } } })] : []);
    }));
    const body = await (await post({ group: "O+", component: "platelets", stateCode: 37 })).json();
    expect(body.matches[0].units).toEqual([{ group: "O+", count: 4, exact: true }]);
  });
  it("returns what it can when one nearby state is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const p = new URL(url).searchParams;
      if (p.get("latitude")) return Response.json([{ stateCode: 12 }, { stateCode: 13 }]);
      if (p.get("stateCode") === "13") return new Response("down", { status: 502 });
      if (url.includes("nearest")) return Response.json([loc("8", 27.1, 93.6)]);
      return Response.json(p.get("componentId") === "12" ? [raw("8", "O+Ve : 3")] : []);
    }));
    const body = await (await post({ group: "O+", lat: 27.1, lon: 93.61 })).json();
    expect(body.matches).toHaveLength(1);
    expect(body.missingStates).toEqual([13]);
  });
  it("reports an outage instead of inventing results", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 502 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post({ group: "O+", stateCode: 31 });
    expect(res.status).toBe(503);
    expect(await res.json()).not.toHaveProperty("matches");
  });
});
