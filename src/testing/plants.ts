/**
 * Solvers with one weakness of a known size, and what the coach should call
 * it. For measuring whether a weakness gets its right name
 * (scripts/coach-check.ts). DEV ONLY.
 */

import { F2L_CASES } from "@wodzik/cubecore/cfop";
import type { Subject } from "../logic/coach/plan";
import { type HumanSkills, weightOf } from "./human";
import { SLOTS } from "./madeSolve";

/** What a subject of the coach is about, in the words of the table. */
export const NAMES = ["cross", "first pair", "before pairs", "one slot", "in pairs", "turns for nothing", "too many turns", "F2L turning", "seeing OLL/PLL", "one OLL/PLL", "last turn", "mistakes", "nothing"] as const;
export type Name = (typeof NAMES)[number];

/** `nothing`: the default, not said to be a weakness. */
export function nameOf(s: Pick<Subject, "skill" | "part" | "why" | "how" | "proven"> | undefined): Name {
  // named, but trained as looking until a check-up says that it is the hands
  if (s && /You turn slowly in F2L/.test(s.why)) return "F2L turning";
  if (!s?.proven) return "nothing";
  const { skill } = s;
  const how = s.how?.id ?? "";
  if (/^pair-(stop|end)$/.test(how)) return "in pairs";
  if (/turns for nothing/.test(s.why)) return "turns for nothing";
  if (s.part === "mistakes" || skill === "clean" || skill.startsWith("fix:") || skill.startsWith("alike:")) return "mistakes";
  if (skill === "cross") return "cross";
  if (skill === "first-pair") return "first pair";
  if (/^(slot-unseen|slot-slow|hidden-piece)$/.test(how)) return "one slot";
  if (/^(recog:|ll-flow)/.test(skill)) return "seeing OLL/PLL";
  if (/^drill:[op]ll/.test(skill)) return "one OLL/PLL";
  if (skill === "last-turn") return "last turn";
  if (how === "f2l-speed" || skill === "slots:all") return "F2L turning";
  if (s.part === "f2l_wait" || skill === "lookahead" || skill === "two-pairs") return "before pairs";
  return "too many turns";
}

export interface Plant {
  /** The skills that carry it, in equal parts. */
  skills: string[];
  right: Name[];
  /** The exercise that fits, where the name alone does not tell. */
  drill?: (s: Subject) => boolean;
}
/** The cases that stop the solver whose pairs stop in some cases only. */
export const HARD_PAIRS = F2L_CASES.filter((_, i) => i % 8 === 3).map((c) => c.id);
const HARD_PLLS = ["F", "Na", "V", "Y", "Gc", "Ra"];

export const PLANTS: Record<string, Plant> = {
  "stop in the cross": { skills: ["cross-stop"], right: ["cross"] },
  "wait, first pair": { skills: ["first-pair"], right: ["first pair"] },
  "waits before pairs": { skills: SLOTS.map((s) => `look:${s}`), right: ["before pairs"] },
  "one slot late": { skills: ["look:BL"], right: ["one slot"] },
  "stops in pairs, anywhere": { skills: ["inside"], right: ["in pairs"] },
  "stops in pairs, early": { skills: ["inside:early"], right: ["in pairs"], drill: (s) => s.how?.id === "pair-stop" },
  "stops in pairs, late": { skills: ["inside:late"], right: ["in pairs"], drill: (s) => s.how?.id === "pair-end" },
  "stops in five cases": { skills: HARD_PAIRS.map((c) => `stop:${c}`), right: ["in pairs"], drill: (s) => HARD_PAIRS.some((c) => s.skill === `drill:f2l:${c}`) },
  "slow F2L turning": { skills: ["turn:f2l"], right: ["F2L turning"] },
  "late OLL": { skills: ["see:oll"], right: ["seeing OLL/PLL"] },
  "late PLL": { skills: ["see:pll"], right: ["seeing OLL/PLL"] },
  "late OLL and PLL": { skills: ["see:oll", "see:pll"], right: ["seeing OLL/PLL"] },
  "six slow PLLs": { skills: HARD_PLLS.map((c) => `pll:${c}`), right: ["one OLL/PLL"], drill: (s) => HARD_PLLS.some((c) => s.skill === `drill:pll:${c}`) },
  "last U turn": { skills: ["last-u"], right: ["last turn"] },
  "turns taken back": { skills: ["slips"], right: ["mistakes", "turns for nothing"] },
};

/** `ms` a solve more, over its skills in equal parts. */
export function plant(s: HumanSkills, p: Pick<Plant, "skills">, ms: number): HumanSkills {
  const out = { ...s };
  for (const k of p.skills) out[k] = (out[k] ?? 0) + ms / p.skills.length / weightOf(k, s);
  return out;
}
