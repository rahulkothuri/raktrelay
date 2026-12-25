import type { PlacesInState } from "../search";
import { adminDb, must } from "./db";

export const placesInState: PlacesInState = async (state) => {
  const rows = await must<{ centre_id: string; lat: number; lon: number; exact: boolean }[]>(adminDb().from("centre_places").select("centre_id,lat,lon,exact").eq("state_code", state).limit(1000));
  return new Map(rows.map((r) => [r.centre_id, { lat: r.lat, lon: r.lon, exact: r.exact }]));
};
