import type { Component } from "@/lib/blood";
import { byMachine } from "@/lib/matching";

/** Common reasons to wait, from the health ministry's Guidelines for Voluntary Blood Donation (criteria of December 2024). The centre checks the rest in private. */
export function WaitList({ component }: { component: Component }) {
  const list = [
    "You feel unwell, or took antibiotics in the last 2 weeks",
    "You are pregnant or were in the last 12 months, or have your period now",
    "You had a major operation, a blood transfusion, a tattoo or a piercing in the last 12 months, or a minor operation in the last 6",
    "You had malaria in the last 3 months, dengue in the last 6, or typhoid or jaundice in the last 12",
    "You take insulin, blood thinners, or medicine for your heart",
    ...(byMachine(component) ? ["You weigh less than 50 kg, or took aspirin or a painkiller in the last 3 days"] : []),
  ];
  return <><ul className="waits">{list.map((x) => <li key={x}>{x}</li>)}</ul><p className="muted small">Not sure, or is it something else? Call the blood centre before you travel. They decide.</p></>;
}
