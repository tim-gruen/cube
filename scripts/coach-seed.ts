/**
 * A made-up history as the localStorage keys the app reads, to look at the
 * Coach page: `bun scripts/coach-seed.ts <out.json> [solves] [neutral|planted|<weakness>]`
 * (a weakness: one of those in WEAK, and today's plan should be about it).
 * `f2l`: the back left pair is seen late, in the solves and in 120 tries of the
 * lookahead drill. `f2l-cases`: two F2L cases are done the long way in 120 tries.
 * `f2l-late`, `f2l-wasted`: F2L 4 is done in a good way, but seen late, or with turns taken back.
 * `human`: a solver as uneven as real ones (src/testing/human) instead of the smooth one, 15 solves a day.
 * `fingers`: with rotations recorded, U2 is done as two turns and D' comes late.
 * DEV ONLY, never run by the build. Load it into a FRESH browser profile:
 * it replaces the solve history of whatever it is loaded into.
 */
import "../src/testSetup";
import { writeFileSync } from "node:fs";
import { casesOf } from "../src/logic/coach/cases";
import { type F2lPlants, syntheticF2ls } from "../src/testing/syntheticF2l";
import { humanAt, humanHistory, humanSession, person } from "../src/testing/human";
import { rng } from "../src/testing/madeSolve";
import { type Plants, syntheticHistory } from "../src/testing/syntheticHistory";
import { withHabits } from "../src/testing/turningHabits";

const late = Object.fromEntries((["oll", "pll"] as const).flatMap((k) => casesOf(k).map((c) => [`${k}:${c.name}`, { ms: 700, see: true }])));
const WEAK: Record<string, Plants> = {
  planted: { firstPairMs: 900, cases: { "oll:OLL 33": { ms: 1300 }, "pll:Ga": { ms: 1400, see: true } }, warmupMs: 1500 },
  "first-pair": { firstPairMs: 1200 },
  pauses: { pairWaitMs: 450 },
  "last-layer": { cases: late },
  // four OLLs seen late, the rest in time; every PLL, every OLL seen late
  "some-olls": { cases: Object.fromEntries(["OLL 33", "OLL 45", "OLL 27", "OLL 21"].map((n) => [`oll:${n}`, { ms: 1800, see: true }])) },
  "pll-late": { cases: Object.fromEntries(Object.entries(late).filter(([k]) => k.startsWith("pll:")).map(([k, v]) => [k, { ...v, ms: 1400 }])) },
  "oll-late": { cases: Object.fromEntries(Object.entries(late).filter(([k]) => k.startsWith("oll:")).map(([k, v]) => [k, { ...v, ms: 2600 }])) },
  // nobody knows all of them: every OLL with its edges wrong and three PLLs take two algorithms
  "two-steps": { twoSteps: { ms: 700, cases: [...["Ga", "Gc", "V"].map((n) => `pll:${n}`), ...casesOf("oll").flatMap((c) => (Number(c.name.slice(4)) >= 5 && Number(c.name.slice(4)) <= 18 ? [`oll:${c.name}`] : []))] } },
  cross: { crossPauseMs: 900 },
  "back-slots": { slots: { BL: 700, BR: 700 } },
  mistakes: { mistakeShare: 0.6, mistakeMs: 2600 },
  "undone-inside": { mistakeShare: 0.6, mistakeMs: 2600, mistakeIn: { step: "pair", at: 5 } },
  fingers: {},
  "f2l-cases": {},
  "f2l-late": {},
  "f2l-wasted": {},
  f2l: { slots: { BL: 900 } },
  "alg-wrong": { mistakeShare: 0.6, mistakeMs: 2600, mistakeIn: { step: "pll", at: 6 } },
  // sub-15 as the goal: the plan is a drill of it
  "one-case": { cases: { "pll:T": { ms: 5000 } } },
};

const [out, solves = "400", kind = "planted"] = process.argv.slice(2);
if (!out) throw new Error("where to? bun scripts/coach-seed.ts <out.json> [solves] [neutral|human|planted|<weakness>]");
if (kind !== "neutral" && kind !== "human" && !WEAK[kind]) throw new Error(`one of: neutral, human, ${Object.keys(WEAK).join(", ")}`);
const endAt = Date.now() - 3 * 3_600_000;
const h =
  kind === "human"
    ? { solves: humanHistory({ skills: person(humanAt(15_000), rng(3), 0.3), solves: Number(solves), seed: 3, endAt }), session: humanSession("human") }
    : syntheticHistory({ solves: Number(solves), seed: 3, days: Math.max(1, Math.round(Number(solves) / 10)), endAt, plants: WEAK[kind] });
const solvesOut = kind === "fingers" ? withHabits(h.solves, { model: true, own: 0.05, second: { U2: 260 }, slowTurn: { "D'": 1.9 } }).solves : h.solves;
const F2L: Record<string, F2lPlants> = {
  f2l: { slots: { BL: 0.45 } },
  "f2l-cases": { longCases: ["F2L 1", "F2L 4"] },
  "f2l-late": { cases: { "F2L 4": { more: 0.6, way: "stop" } } },
  "f2l-wasted": { cases: { "F2L 4": { more: 0.6, way: "undone" } } },
};
const drill = kind.startsWith("f2l") ? { nact_trainer_attempts: JSON.stringify(syntheticF2ls({ tries: 120, seed: kind === "f2l-late" || kind === "f2l-wasted" ? 9 : 8, endAt: Date.now() - 26 * 3_600_000, plants: F2L[kind] }).map((m) => m.attempt)) } : {};
writeFileSync(out, JSON.stringify({ nact_solves: JSON.stringify(solvesOut.map(({ reducedMoves: _r, scrambleMoves: _s, moves, ...rest }) => ({ ...rest, moves: moves.map(({ move, relativeMs }) => ({ move, relativeMs })) }))), nact_sessions: JSON.stringify([h.session]), ...drill }));
console.log(`${h.solves.length} solves written`);
