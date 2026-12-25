import type { Component, Group } from "./blood";
import type { Camp } from "./camps";
import type { Match } from "./search";

/** What the caller sees on screen while the helper talks. */
export type Card =
  | { kind: "blood"; group: Group; component: Component; units: number; spot: { name: string; lat: number; lon: number }; matches: Pick<Match, "id" | "name" | "distanceKm" | "phones" | "freshness" | "units">[] }
  | { kind: "camps"; state: string; camps: Pick<Camp, "id" | "day" | "time" | "name" | "venue" | "district">[] };
