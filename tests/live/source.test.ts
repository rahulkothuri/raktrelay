import { describe, expect, it } from "vitest";
import { search } from "@/lib/search";

const cities = { Hyderabad: [17.385, 78.4867], Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777], Delhi: [28.6139, 77.209], Lucknow: [26.8467, 80.9462], Guwahati: [26.1445, 91.7362] } as const;
describe("live e-RaktKosh", () => {
  it.each(Object.entries(cities))("finds O+ red cells near %s", async (name, [lat, lon]) => {
    const t = Date.now();
    const r = await search({ group: "O+", component: "red_cells", unitsNeeded: 2, lat, lon, radiusKm: 40 });
    const fresh = r.matches.filter((m) => m.freshness === "live" || m.freshness === "today").length;
    console.log(`${name}: ${r.totalMatches} matches of ${r.centresChecked}, ${fresh}/${r.matches.length} shown fresh, ${r.matches.filter((m) => !m.distanceReliable).length} unsure location, ${r.matches.filter((m) => m.phones.length).length} with phone, ${Date.now() - t} ms; top: ${r.matches[0]?.name} ${r.matches[0]?.distanceKm} km`);
    expect(r.staleSource).toBe(false);
    expect(r.missingStates).toEqual([]);
    expect(r.matches.length).toBeGreaterThan(0);
  });
});
