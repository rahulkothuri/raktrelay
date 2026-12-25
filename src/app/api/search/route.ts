import { z } from "zod";
import { COMPONENTS, GROUPS, type Component } from "@/lib/blood";
import { SourceError } from "@/lib/eraktkosh";
import { search } from "@/lib/search";
import { placesInState } from "@/lib/server/places";
import { STATES } from "@/lib/states";

export const maxDuration = 60;

const Body = z.object({
  group: z.enum(GROUPS),
  component: z.enum(Object.keys(COMPONENTS) as [Component, ...Component[]]).default("red_cells"),
  unitsNeeded: z.number().int().min(1).max(20).default(1),
  stateCode: z.number().refine((n) => STATES.some(([c]) => c === n), "Unknown state").optional(),
  lat: z.number().min(6).max(38).optional(),
  lon: z.number().min(68).max(98).optional(),
  radiusKm: z.number().int().min(5).max(150).default(40),
}).refine((b) => (b.lat !== undefined && b.lon !== undefined) || b.stateCode !== undefined, "Share a location or choose a state");

/** POST, not GET, so a patient's blood group and location never land in URLs or access logs. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  try {
    return Response.json(await search(parsed.data, placesInState), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    console.error("search failed", err instanceof Error ? err.message : err);
    return err instanceof SourceError
      ? Response.json({ error: "The government blood stock service is not responding. Try again in a minute, or phone your hospital blood centre directly." }, { status: 503 })
      : Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
