/**
 * A made-up history as the localStorage keys the app reads, to look at the
 * Coach page: `bun scripts/coach-seed.ts <out.json> [solves] [neutral|planted]`.
 * DEV ONLY, never run by the build. Load it into a FRESH browser profile:
 * it replaces the solve history of whatever it is loaded into.
 */
import "../src/testSetup";
import { writeFileSync } from "node:fs";
import { syntheticHistory } from "../src/testing/syntheticHistory";

const [out, solves = "400", kind = "planted"] = process.argv.slice(2);
if (!out) throw new Error("where to? bun scripts/coach-seed.ts <out.json> [solves] [neutral|planted]");
const h = syntheticHistory({
  solves: Number(solves),
  seed: 3,
  days: Math.max(1, Math.round(Number(solves) / 10)),
  endAt: Date.now() - 3 * 3_600_000,
  ...(kind === "planted" ? { plants: { firstPairMs: 900, cases: { "oll:OLL 33": { ms: 1300 }, "pll:Ga": { ms: 1400, see: true } }, warmupMs: 1500 } } : {}),
});
writeFileSync(out, JSON.stringify({ nact_solves: JSON.stringify(h.solves.map(({ reducedMoves: _r, scrambleMoves: _s, moves, ...rest }) => ({ ...rest, moves: moves.map(({ move, relativeMs }) => ({ move, relativeMs })) }))), nact_sessions: JSON.stringify([h.session]) }));
console.log(`${h.solves.length} solves written`);
