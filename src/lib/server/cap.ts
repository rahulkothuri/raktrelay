import { adminDb, must } from "./db";
import { Refuse } from "./http";

/** Calls a day for the whole site. At these numbers the worst day costs about a dollar. */
const MAX = { places: 1500, map: 400, email: 300, turns: 200, voice: 30 } as const;
export const takeDaily = (kind: keyof typeof MAX) => must<boolean>(adminDb().rpc("take_daily", { p_kind: kind, p_max: MAX[kind] }));
export async function underDailyCap(kind: "places" | "map") {
  if (!(await takeDaily(kind))) throw new Refuse(429, kind === "places" ? "Place search has reached today's limit. Please search by state, or try again tomorrow." : "Maps are very busy today.");
}
