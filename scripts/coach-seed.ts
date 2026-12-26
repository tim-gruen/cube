/**
 * A made-up history as the localStorage keys the app reads, to look at the
 * Coach page: `bun scripts/coach-seed.ts <out.json> [solves] [neutral|planted|<weakness>]`
 * (a weakness: one of those in WEAK, and today's plan should be about it).
 * DEV ONLY, never run by the build. Load it into a FRESH browser profile:
 * it replaces the solve history of whatever it is loaded into.
 */
import "../src/testSetup";
import { writeFileSync } from "node:fs";
import { casesOf } from "../src/logic/coach/cases";
import { type Plants, syntheticHistory } from "../src/testing/syntheticHistory";

const late = Object.fromEntries((["oll", "pll"] as const).flatMap((k) => casesOf(k).map((c) => [`${k}:${c.name}`, { ms: 700, see: true }])));
const WEAK: Record<string, Plants> = {
  planted: { firstPairMs: 900, cases: { "oll:OLL 33": { ms: 1300 }, "pll:Ga": { ms: 1400, see: true } }, warmupMs: 1500 },
  "first-pair": { firstPairMs: 1200 },
  pauses: { pairWaitMs: 450 },
  "last-layer": { cases: late },
  cross: { crossPauseMs: 900 },
  "back-slots": { slots: { BL: 700, BR: 700 } },
  mistakes: { mistakeShare: 0.6, mistakeMs: 2600 },
  "undone-inside": { mistakeShare: 0.6, mistakeMs: 2600, mistakeIn: { step: "pair", at: 5 } },
  "alg-wrong": { mistakeShare: 0.6, mistakeMs: 2600, mistakeIn: { step: "pll", at: 6 } },
  // sub-15 as the goal: the plan is a drill of it
  "one-case": { cases: { "pll:T": { ms: 5000 } } },
};

const [out, solves = "400", kind = "planted"] = process.argv.slice(2);
if (!out) throw new Error("where to? bun scripts/coach-seed.ts <out.json> [solves] [neutral|planted|<weakness>]");
if (kind !== "neutral" && !WEAK[kind]) throw new Error(`one of: neutral, ${Object.keys(WEAK).join(", ")}`);
const h = syntheticHistory({
  solves: Number(solves),
  seed: 3,
  days: Math.max(1, Math.round(Number(solves) / 10)),
  endAt: Date.now() - 3 * 3_600_000,
  plants: WEAK[kind],
});
writeFileSync(out, JSON.stringify({ nact_solves: JSON.stringify(h.solves.map(({ reducedMoves: _r, scrambleMoves: _s, moves, ...rest }) => ({ ...rest, moves: moves.map(({ move, relativeMs }) => ({ move, relativeMs })) }))), nact_sessions: JSON.stringify([h.session]) }));
console.log(`${h.solves.length} solves written`);
