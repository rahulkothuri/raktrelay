/** Fixed medical rules. Never delegated to an AI model. The blood centre's crossmatch is always final. */
export const GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Oh+", "Oh-"] as const;
export type Group = (typeof GROUPS)[number];

/** `source` maps e-RaktKosh component ids to the names it uses in replies. */
export const COMPONENTS = {
  red_cells: { label: "Red cells", source: { 12: "Packed Red Blood Cells", 28: "Sagm Packed Red Blood Cells", 30: "Leukoreduced Rbc", 29: "Irradiated RBC" } },
  whole_blood: { label: "Whole blood", source: { 11: "Whole Blood" } },
  platelets: { label: "Platelets", source: { 14: "Single Donor Platelet", 23: "Random Donor Platelets", 20: "Platelet Concentrate", 16: "Platelet Rich Plasma" } },
  plasma: { label: "Plasma", source: { 13: "Fresh Frozen Plasma" } },
} as const;
export type Component = keyof typeof COMPONENTS;

const RED_CELLS: Record<Group, Group[]> = {
  "O-": ["O-"],
  "O+": ["O+", "O-"],
  "A-": ["A-", "O-"],
  "A+": ["A+", "A-", "O+", "O-"],
  "B-": ["B-", "O-"],
  "B+": ["B+", "B-", "O+", "O-"],
  "AB-": ["AB-", "A-", "B-", "O-"],
  "AB+": ["AB+", "AB-", "A+", "A-", "B+", "B-", "O+", "O-"],
  // Bombay phenotype can only receive Bombay blood, never ordinary O.
  "Oh-": ["Oh-"],
  "Oh+": ["Oh+", "Oh-"],
};

/** Groups a patient may be offered, same group first. Whole blood and platelets stay same-group only. */
export function acceptableGroups(patient: Group, component: Component): Group[] {
  return component === "red_cells" ? RED_CELLS[patient] : [patient];
}

/** "O+Ve" / "Oh-VE" -> "O+" / "Oh-" */
export function parseGroup(raw: string): Group | null {
  const m = /^(AB|Oh|A|B|O)\s*([+-])\s*ve$/i.exec(raw.trim());
  if (!m) return null;
  const abo = m[1]!.toLowerCase() === "oh" ? "Oh" : m[1]!.toUpperCase();
  return `${abo}${m[2]}` as Group;
}

/** "A+Ve : 28, O-Ve : 6" -> { "A+": 28, "O-": 6 } */
export function parseQuantities(raw: string | null | undefined): Partial<Record<Group, number>> {
  const out: Partial<Record<Group, number>> = {};
  for (const part of (raw ?? "").split(",")) {
    const i = part.lastIndexOf(":");
    if (i < 0) continue;
    const group = parseGroup(part.slice(0, i));
    const units = Number.parseInt(part.slice(i + 1), 10);
    if (group && units > 0) out[group] = (out[group] ?? 0) + units;
  }
  return out;
}
