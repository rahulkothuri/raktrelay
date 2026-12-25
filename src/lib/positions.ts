export interface Place { lat: number; lon: number; exact: boolean }
export interface Found { type?: string; title?: string; region?: string; near?: string; lat?: number; lon?: number }

const PLAIN = new Set("blood bank centre center storage unit bsu ms m s the of and a pvt ltd private limited dist district trust society charitable foundation hospital hospitals medical college institute government govt general multispeciality multispeciallity speciality super voluntary care health healthcare research sciences science component components".split(" "));
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const state = (s: string) => words(s).filter((w) => w !== "and" && w !== "nct" && w !== "of").join(" ");

/** Trust a match only when the state and town are right and the hospital's own words are in the title. "Anmol Bakery" is not Anmol Blood Bank. */
export function judge(name: string, town: string, stateName: string, f: Found | undefined): Place | null {
  if (f?.lat === undefined || f.lon === undefined || !f.region) return null;
  const a = state(stateName), b = state(f.region);
  if (!(a === b || a.includes(b) || b.includes(a))) return null;
  if (f.type === "Locality" || f.type === "District" || f.type === "SubDistrict") return { lat: f.lat, lon: f.lon, exact: false };
  if (f.type !== "PointOfInterest") return null;
  const local = new Set(words(town)), title = new Set(words(f.title ?? ""));
  const own = words(name).filter((w) => !PLAIN.has(w) && !local.has(w) && w.length > 1);
  // Common names repeat across a state, so the address must also mention the same town or district.
  const near = new Set(words(f.near ?? ""));
  if (![...local].some((w) => w.length > 3 && near.has(w))) return null;
  const health = /hospital|blood|medical|clinic|institute|health|cancer|nursing|red cross/i.test(f.title ?? "");
  return health && own.length > 0 && own.filter((w) => title.has(w)).length / own.length >= 0.75 ? { lat: f.lat, lon: f.lon, exact: true } : null;
}
