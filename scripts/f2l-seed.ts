/**
 * Made-up tries of the lookahead drill (and timed solves) as the localStorage
 * keys the app reads, to look at "Your F2L patterns":
 * `bun scripts/f2l-seed.ts <out.json> [tries] [neutral|planted] [solves]`.
 * Planted: the back left slot, a beat from 130 on, two cases done the long way.
 * DEV ONLY, never run by the build. Load it into a FRESH browser profile:
 * it replaces the history of whatever it is loaded into.
 */
import "../src/testSetup";
import { writeFileSync } from "node:fs";
import { syntheticF2ls } from "../src/testing/syntheticF2l";
import { syntheticHistory } from "../src/testing/syntheticHistory";

const [out, tries = "60", kind = "planted", solves = "0"] = process.argv.slice(2);
if (!out) throw new Error("where to? bun scripts/f2l-seed.ts <out.json> [tries] [neutral|planted] [solves]");
const planted = kind === "planted";
const endAt = Date.now() - 3_600_000;
const made = syntheticF2ls({
  tries: Number(tries),
  seed: 4,
  endAt,
  miss: 0.12,
  pace: (n) => 100 + 10 * (Math.floor(n / 3) % 5),
  plants: planted ? { slots: { BL: 0.35 }, abovePace: { pace: 120, more: 0.35 }, longCases: ["F2L 1", "F2L 4"] } : {},
});
const keys: Record<string, string> = { nact_trainer_attempts: JSON.stringify(made.map((m) => m.attempt)) };
if (Number(solves)) {
  const h = syntheticHistory({ solves: Number(solves), seed: 3, days: Math.max(1, Math.round(Number(solves) / 10)), endAt: endAt - 3_600_000, plants: planted ? { slots: { BL: 700 } } : {} });
  keys.nact_solves = JSON.stringify(h.solves.map(({ reducedMoves: _r, scrambleMoves: _s, moves, ...rest }) => ({ ...rest, moves: moves.map(({ move, relativeMs }) => ({ move, relativeMs })) })));
  keys.nact_sessions = JSON.stringify([h.session]);
}
writeFileSync(out, JSON.stringify(keys));
console.log(`${made.length} tries, ${solves} solves written`);
