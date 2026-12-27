/**
 * A made-up solver doing a check-up: how fast the hands are and what seeing
 * costs is known, so whether the check-up names the right limit can be
 * counted. DEV ONLY: nothing in the app imports it.
 *
 * Knowing an F2L by heart comes bit by bit: of what seeing costs, `forgets` is
 * left at each repetition (0.45: a fiftieth at the sixth time). A guess, no
 * source has it. The hands turn as fast in solves as when everything is known;
 * should they be slower there, the check-up counts that as seeing.
 */

import type { CoachRow } from "../logic/coach/types";
import type { Level } from "../logic/insights/levels";
import { LEVEL_MOVES } from "../logic/insights/levels";
import { TURN_ALLOWANCE_MS } from "../logic/insights/types";
import { goalsFor } from "../logic/checkup/measure";
import { CROSSES, PER_KIND, REPS, SETS } from "../logic/checkup/tasks";
import type { Run, Skill, Trial } from "../logic/checkup/types";
import { rng } from "./syntheticHistory";

export interface Solver {
  /** ms a solve over what the goal leaves, by skill. */
  over: Record<Skill, number>;
  forgets?: number;
  /** Chance of losing the plan of a cross with closed eyes. */
  loses?: number;
}
const LEVEL: Level = 12;

export function madeUpCheckup(solver: Solver, seed: number, o: { solves?: number; sets?: number; reps?: number; crosses?: number } = {}): { run: Run; rows: CoachRow[] } {
  const { solves = 50, sets = SETS, reps = REPS, crosses = CROSSES } = o;
  const r = rng(seed);
  const g = goalsFor(LEVEL);
  const now = (s: Skill) => g[s] + solver.over[s];
  // how the turning is spread over the stages, as in the level tables
  const hands = now("hands");
  const [cross, f2l, oll, pll] = [0.146 * hands, 0.483 * hands, 0.166 * hands, 0.205 * hands];
  const day = 1 + r.normal() * 0.02;
  const trials: Trial[] = [];
  let at = 0;
  for (let i = 0; i < crosses; i++) {
    const lost = r.next() < (solver.loses ?? 0.15);
    const ms = r.spread(cross * day, 0.18) * (i ? 1 : 1.15) + (lost ? r.spread(3000, 0.4) : 0);
    trials.push({ task: "cross", at: (at += 27_000), ms, turns: 7, stopMs: lost ? 2000 : 300 });
  }
  for (let set = 0; set < sets; set++) {
    // good solutions have fewer turns than a solve's F2L, and the first turn starts the clock
    const turns = 28 + Math.floor(r.next() * 4);
    const mine = (r.spread((f2l - TURN_ALLOWANCE_MS) * day, 0.08) / (LEVEL_MOVES[LEVEL].f2l - 1)) * (turns - 1);
    let seeing = now("pairs");
    for (let k = 0; k < reps; k++) {
      // now and then one goes wrong
      const slip = r.next() < 0.1 ? r.spread(1500, 0.5) : 0;
      trials.push({ task: "f2l", at: (at += 21_000), set, ms: r.spread(mine, 0.06) + r.spread(seeing, 0.4) + slip, turns });
      seeing *= solver.forgets ?? 0.45;
    }
  }
  for (let c = 0; c < PER_KIND * 2; c++)
    for (const again of [false, true]) trials.push({ task: "ll", at: (at += 6000), case: c, again, ok: r.next() > 0.05, lookMs: r.spread(400, 0.2) + (again ? 0 : r.spread(now("last") / 2, 0.5)), ms: r.spread((c < PER_KIND ? oll : pll) * day, 0.12) });

  const rows = Array.from({ length: solves }, (_, n): CoachRow => {
    const form = 1 + r.normal() * 0.05;
    const wait = (ms: number, cv = 0.5) => r.spread(Math.max(1, ms) * form, cv);
    const firstLook = wait(now("plan") * 0.55, 0.7);
    const pairWait = wait(now("pairs") * 0.7, 0.4);
    const crossWait = wait(now("plan") * 0.45, 0.7);
    const parts = {
      cross: r.spread(cross * form, 0.18) + crossWait,
      f2l_wait: firstLook + pairWait,
      f2l_turn: r.spread(f2l * form, 0.1) + wait(now("pairs") * 0.3, 0.6),
      oll_recog: wait(now("last") * 0.35),
      oll_exec: r.spread(oll * form, 0.22),
      pll_recog: wait(now("last") * 0.45),
      pll_exec: r.spread(pll * form, 0.18),
      auf: wait(now("last") * 0.2, 0.8),
      mistakes: 0,
      stop: 0,
    };
    const pair = { slot: null, held: null, case: null, pause: 0, turn: 0, moves: 8, ok: true };
    return {
      id: `made-${seed}-${n}`, at: 1e12 - n * 50_000, ms: Object.values(parts).reduce((a, x) => a + x, 0), pop: "CFOP|0|cube", parts, face: "U",
      cross: { moves: 7, pause: crossWait, ok: true },
      pairs: [0, 1, 2, 3].map((k) => ({ ...pair, look: k ? pairWait / 3 : firstLook })),
      oll: { case: null, look: 0, exec: 0, ok: false }, pll: { case: null, look: 0, exec: 0, ok: false },
      wrong: { undo: 0, pair: 0, alg: 0, auf: 0 }, wrongIn: { cross: 0, f2l: 0, oll: 0, pll: 0 }, slips: [], lastAuf: 0, rotation: null, planMs: null,
    };
  });
  const ll = Array.from({ length: PER_KIND * 2 }, (_, i) => ({ kind: i < PER_KIND ? ("oll" as const) : ("pll" as const), name: String(i), state: "" }));
  return { run: { id: `made-${seed}`, startedAt: 0, bottom: "U", f2l: [], ll, trials }, rows };
}
