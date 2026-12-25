import type { Component, Group } from "@/lib/blood";
import type { Needed } from "@/lib/matching";
import type { Spot } from "./place-input";

/** What the family is looking for. Kept in this browser tab only, so a reload or sign-in does not lose it. */
export interface Need { group: Group; component: Component; units: number; spot: Spot | null; stateCode: number | null; needed: Needed }
export const EMPTY: Need = { group: "O+", component: "red_cells", units: 1, spot: null, stateCode: null, needed: "now" };
const KEY = "rr-need";
export function loadNeed(): Need { try { return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(KEY) ?? "{}") }; } catch { return EMPTY; } }
export function saveNeed(n: Need) { try { sessionStorage.setItem(KEY, JSON.stringify(n)); } catch { /* private mode */ } }
export const NEEDED: Record<Needed, string> = { now: "Right now", today: "Today", tomorrow: "Tomorrow", later: "Later" };
export const PART: Record<Component, string> = { red_cells: "red cells", whole_blood: "whole blood", platelets: "platelets", plasma: "plasma" };
export const units = (n: number) => `${n} ${n === 1 ? "unit" : "units"}`;
