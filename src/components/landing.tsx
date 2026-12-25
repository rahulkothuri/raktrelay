"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GROUPS, acceptableGroups, type Group } from "@/lib/blood";
import { abo, nice } from "./art";
import { EMPTY, saveNeed } from "./need";
import { PlaceInput, type Spot } from "./place-input";

const COMMON = GROUPS.filter((g) => !g.startsWith("Oh"));

export function QuickSearch() {
  const router = useRouter();
  const [group, setGroup] = useState<Group>("O+"), [units, setUnits] = useState(1), [spot, setSpot] = useState<Spot | null>(null);
  return (
    <form className="quick" onSubmit={(e) => { e.preventDefault(); saveNeed({ ...EMPTY, group, units, spot }); router.push(spot ? "/find?go=1" : "/find"); }}>
      <label>Blood group<select value={group} onChange={(e) => setGroup(e.target.value as Group)}>{GROUPS.map((g) => <option key={g} value={g}>{nice(g)}</option>)}</select></label>
      <label>Units<select value={units} onChange={(e) => setUnits(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n}>{n}</option>)}</select></label>
      <PlaceInput label="Hospital or area" value={spot} onChange={setSpot} placeholder="Start typing" />
      <button className="btn main">Find blood</button>
    </form>
  );
}

export function WhoCanGive() {
  const [mine, setMine] = useState<Group>("B+");
  const ok = acceptableGroups(mine, "red_cells");
  return (
    <div className="stack" style={{ "--g": "30px" } as React.CSSProperties}>
      <div className="two" style={{ alignItems: "end", gap: "22px 60px" }}>
        <div className="stack" style={{ "--g": "10px" } as React.CSSProperties}>
          <h2>Who can give to you?</h2>
          <p className="lead" aria-live="polite">Pick the patient&rsquo;s blood group. For red cells, {ok.length === 1 ? "only 1 group" : `${ok.length} groups`} can give to {nice(mine)}.</p>
        </div>
        <fieldset className="pills"><legend className="skip">Patient&rsquo;s blood group</legend>
          {COMMON.map((g) => <label key={g}><input type="radio" name="patient" checked={mine === g} onChange={() => setMine(g)} /><span>{nice(g)}</span></label>)}
        </fieldset>
      </div>
      <div className="givers">{COMMON.map((g) => <div key={g} className={`giver ${abo(g)} ${ok.includes(g) ? "yes" : ""}`}><i /><b>{nice(g)}</b>{ok.includes(g) ? "can give" : "cannot"}</div>)}</div>
      <p className="muted small">The hospital always cross-matches the blood before a transfusion.</p>
    </div>
  );
}
