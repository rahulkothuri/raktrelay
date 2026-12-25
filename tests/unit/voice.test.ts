import { describe, expect, it } from "vitest";
import { TOOLS, digits, runTool, stateIn, stillOpen, type Deps } from "../../engine/src/voice/tools";
import type { Card } from "../../src/lib/voice-card";
import { fresh, talkLink } from "../../engine/src/voice/link";
import type { Match, SearchInput } from "../../src/lib/search";

const match = (x: Partial<Match> = {}): Match => ({ id: "1", name: "Centre One", address: "", type: "", phones: ["+914023456789"], distanceKm: 2.1, distanceReliable: true, lat: 17, lon: 78, freshness: "today", updatedAt: null, units: [{ group: "O+", count: 14, exact: true }], enough: true, reasons: [], ...x });
function deps(o: { matches?: Match[]; label?: string | null } = {}) {
  const asked: SearchInput[] = [], cards: Card[] = [];
  const d: Deps = {
    spots: async (q) => (o.label === null ? [] : [{ title: q, label: o.label ?? "NIMS, Punjagutta, Hyderabad, Telangana, India", lat: 17.42, lon: 78.45 }]),
    blood: async (q) => { asked.push(q); return { matches: o.matches ?? [match()], totalMatches: (o.matches ?? [1]).length, centresChecked: 9, staleSource: false, missingStates: [], fetchedAt: null }; },
    camps: async (s) => [{ id: "c", day: "2099-12-26", time: "10:00", name: "Camp", venue: "Town hall", district: s === 36 ? "Hyderabad" : "Pune", centre: "Red Cross", phones: [] }],
    show: (c) => { cards.push(c); },
  };
  return { d, asked, cards };
}

describe("voice helper", () => {
  it("reads numbers the way people dial them in India", () => {
    expect(digits("+914023456789")).toBe("0 4 0 2 3 4 5 6 7 8 9");
    expect(digits("+919876543210")).toBe("9 8 7 6 5 4 3 2 1 0");
  });
  it("finds the state in an address", () => {
    expect(stateIn("NIMS, Hyderabad, Telangana, India")?.[0]).toBe(36);
    expect(stateIn("telangana")?.[0]).toBe(36);
    expect(stateIn("Somewhere")).toBeNull();
  });
  it("answers from the search and shows the same centres on screen", async () => {
    const { d, asked, cards } = deps();
    const out = JSON.stringify(await runTool("find_blood", { blood_group: "O+", place: "NIMS Hyderabad" }, d));
    expect(asked).toEqual([{ group: "O+", component: "red_cells", unitsNeeded: 1, lat: 17.42, lon: 78.45, radiusKm: 40 }]);
    expect(out).toContain("Centre One"); expect(out).toContain("O+ (same group)");
    expect(cards[0]).toMatchObject({ kind: "blood", group: "O+", matches: [{ name: "Centre One" }] });
  });
  it("marks a compatible group as the hospital's decision", async () => {
    const { d } = deps({ matches: [match({ units: [{ group: "O-", count: 2, exact: false }] })] });
    expect(JSON.stringify(await runTool("find_blood", { blood_group: "O+", place: "NIMS Hyderabad" }, d))).toContain("O- (compatible, hospital decides)");
  });
  it("looks further when nothing is near, and never invents a centre", async () => {
    const { d, asked } = deps({ matches: [] });
    expect(await runTool("find_blood", { blood_group: "AB-", place: "NIMS Hyderabad" }, d)).toMatchObject({ nearest: [] });
    expect(asked.map((a) => a.radiusKm)).toEqual([40, 100]);
  });
  it("asks again instead of guessing a group or a place", async () => {
    const { d, asked } = deps({ label: null });
    expect(await runTool("find_blood", { blood_group: "O", place: "NIMS" }, d)).toHaveProperty("error");
    expect(await runTool("find_blood", { blood_group: "O+", place: "Nowhere at all" }, d)).toHaveProperty("error");
    expect(await runTool("ask_donors", {}, d)).toHaveProperty("error");
    expect(asked).toEqual([]);
  });
  it("finds camps by city or by state", async () => {
    const a = deps(), b = deps();
    expect(await runTool("find_camps", { place: "Hyderabad" }, a.d)).toMatchObject({ state: "Telangana", camps_found: 1 });
    expect(await runTool("find_camps", { place: "Maharashtra" }, b.d)).toMatchObject({ state: "Maharashtra" });
    expect(a.cards[0]).toMatchObject({ kind: "camps", camps: [{ district: "Hyderabad" }] });
  });
  it("leaves out camps that have finished", () => {
    const at = Date.parse("2026-12-24T21:00:00+05:30");
    expect(stillOpen({ day: "2026-12-24", time: "09:00-17:00" }, at)).toBe(false);
    expect(stillOpen({ day: "2026-12-24", time: "01:00-23:59" }, at)).toBe(true);
    expect(stillOpen({ day: "2026-12-25", time: "9:00-13:00" }, at)).toBe(true);
    expect(stillOpen({ day: "2026-12-24", time: "" }, at)).toBe(true);
  });
  it("cannot contact donors", () => expect(TOOLS.map((t) => t.name)).toEqual(["find_blood", "find_camps", "end_call"]));
  it("refuses a link that is old, missing its time, or from the future", () => {
    const h = (at: unknown) => ({ "x-amzn-bedrock-agentcore-runtime-custom-issued": String(at) }), now = 1_800_000_000_000;
    expect(fresh(h(now - 5000), now)).toBe(true);
    expect(fresh(h(now - 61_000), now)).toBe(false);
    expect(fresh(h(now + 60_000), now)).toBe(false);
    expect(fresh(h("soon"), now)).toBe(false); expect(fresh({}, now)).toBe(false);
  });
  it("makes a new short-lived address for each call", async () => {
    const arn = "arn:aws:bedrock-agentcore:ap-south-1:123456789012:runtime/raktrelay_preview-abcdefghij", keys = { accessKeyId: "AKIDEXAMPLE", secretAccessKey: "not-a-real-key" };
    const [a, b] = await Promise.all([talkLink(arn, keys), talkLink(arn, keys)]).then((x) => x.map((u) => new URL(u)));
    expect(a!.protocol).toBe("wss:"); expect(a!.host).toBe("bedrock-agentcore.ap-south-1.amazonaws.com");
    expect(a!.pathname).toBe(`/runtimes/${encodeURIComponent(arn)}/ws`);
    expect(a!.searchParams.get("X-Amz-Expires")).toBe("60");
    const id = "X-Amzn-Bedrock-AgentCore-Runtime-Session-Id";
    expect(a!.searchParams.get(id)!.length).toBeGreaterThanOrEqual(33); expect(a!.searchParams.get(id)).not.toBe(b!.searchParams.get(id));
    expect(a!.href).not.toContain("not-a-real-key");
  });
});
