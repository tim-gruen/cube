/** What the algorithm page practises: which group, and which way. */

import type { AlgCategory } from "../../types/algorithm";
import { listGroups } from "../../services/algGroupRegistry";
import { SELECT } from "../crossTraining/ui";

/** An exercise about a whole last-layer group instead of one algorithm. */
export interface LastLayerRequest {
  kind: "oll" | "pll";
  exercise: "see" | "alike" | "last-turn" | "flow";
  /** alike: these cases. */
  cases?: string[];
  /** The coach's block it was opened for. */
  block?: string;
}

const CATEGORIES: AlgCategory[] = ["CFOP", "Roux", "Other", "Blind"];

export function GroupSelect({ group, onPick }: { group: string; onPick: (group: string) => void }) {
  const groups = listGroups();
  return (
    <select aria-label="Group" className={SELECT} value={group} onChange={(e) => onPick(e.target.value)}>
      {CATEGORIES.map((c) => {
        const mine = groups.filter((g) => (g.category ?? "Other") === c);
        return (
          mine.length > 0 && (
            <optgroup key={c} label={c}>
              {mine.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </optgroup>
          )
        );
      })}
    </select>
  );
}

export function ExerciseSelect({ kind, exercise, onPick }: { kind: "oll" | "pll"; exercise: "algorithm" | LastLayerRequest["exercise"]; onPick: (e: LastLayerRequest | null) => void }) {
  return (
    <select
      aria-label="Exercise"
      className={SELECT}
      value={exercise}
      onChange={(e) => onPick(e.target.value === "algorithm" ? null : { kind, exercise: e.target.value as LastLayerRequest["exercise"] })}
    >
      <option value="algorithm">Turn the algorithm</option>
      <option value="see">See it from two sides</option>
      <option value="alike">Tell similar cases apart</option>
      {kind === "pll" && <option value="last-turn">Say the last turn</option>}
      <option value="flow">{kind === "oll" ? "From the last pair into the OLL" : "From the OLL into the PLL"}</option>
    </select>
  );
}
