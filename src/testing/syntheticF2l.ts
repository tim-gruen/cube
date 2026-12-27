/**
 * Made-up F2Ls, turned forward from a random start by a solver whose habits
 * are known: for the tests of logic/f2lPatterns and for looking at the
 * patterns page. DEV ONLY: nothing in the app imports it.
 *
 * The solver takes the nearest pair or another one, solves it in a good way
 * (or by another algorithm of the app's sets), holds the cube white down and
 * turns it now and then, and keeps the beat with a hand's own noise. How
 * often a pair is not seen in time is one chance for every pair (NEUTRAL: no
 * weak slot, no weak case); `plants` raise it, or make a case long. Not
 * seeing it, the solver stops, or turns something: `lostWay`.
 */

import { type Frame, type State, applyMoves, checks, encodeState, invert, parseAlg, unreframe, formatAlg } from "@wodzik/cubecore/core";
import { SCRAMBLE_PRESETS, randomState } from "@wodzik/cubecore/solve";
import { physicalLetter } from "../logic/insights/held";
import { goodSolution } from "../logic/f2lPatterns/good";
import { slotContents } from "../logic/insights/pairMistakes";
import { frameForBottom } from "../logic/trainerCatalog";
import type { TrainerAttempt } from "../types/trainer";
import { rng } from "./syntheticHistory";

type Slot = checks.Slot;
export type LostWay = "stop" | "to-and-fro" | "undone" | "detour";
export interface F2lPlants {
  /** Chance more of not seeing a pair in this slot (as held: it is never turned as a whole here unless `rotate`). */
  slots?: Partial<Record<Slot, number>>;
  /** … with a piece in the back left slot. */
  hidden?: number;
  /** … for the pair with this number, 2 … 4. */
  order?: Partial<Record<number, number>>;
  /** … after a pair that took this many turns or more. */
  afterLong?: { turns: number; more: number };
  /** … when the beat is above this. */
  abovePace?: { pace: number; more: number };
  /** Chance more of not seeing it in time in one case, and what is done then. */
  cases?: Record<string, { more: number; way: LostWay }>;
  /** Cases done with a detour in front, every time. */
  longCases?: readonly string[];
}
export interface F2lOptions {
  tries?: number;
  seed?: number;
  pace?: number | ((n: number) => number);
  /** Chance that a pair is not seen in time. */
  miss?: number;
  /** Weights of what is done then. */
  lostWay?: Partial<Record<LostWay, number>>;
  /** Chance of turning the whole cube before a pair. */
  rotate?: number;
  /** false: no gyroscope. */
  gyro?: boolean;
  endAt?: number;
  plants?: F2lPlants;
  /** Another way to solve a pair than the good one (letters with the cross down); null: the good one. */
  way?: (v: State, slot: Slot, next: () => number) => string[] | null;
  /** Which open pair is next (nearest first); default: the nearest, or any of them. */
  choose?: (v: State, open: readonly Slot[], next: () => number) => Slot;
}

const DETOUR: Record<Slot, string[]> = { FR: ["R", "U", "R'"], FL: ["L'", "U'", "L"], BR: ["R'", "U'", "R"], BL: ["L", "U", "L'"] };
const inverse = (tokens: readonly string[]) => formatAlg(invert(parseAlg(tokens.join(" ")))).split(" ");

export interface MadeF2l {
  attempt: TrainerAttempt;
  /** What was done on purpose: the pair's place in the order, and how. */
  missed: { pair: number; slot: Slot; way: LostWay }[];
}

export function syntheticF2ls(o: F2lOptions = {}): MadeF2l[] {
  const { tries = 60, seed = 1, miss = 0.2, rotate = 0, gyro = true, endAt = Date.UTC(2026, 11, 26, 11), plants = {} } = o;
  const r = rng(seed);
  const frame: Frame = frameForBottom("U");
  const ways = Object.entries(o.lostWay ?? { stop: 0.6, "to-and-fro": 0.2, undone: 0.1, detour: 0.1 }) as [LostWay, number][];
  const pickWay = () => {
    let x = r.next() * ways.reduce((a, [, w]) => a + w, 0);
    for (const [w, n] of ways) if ((x -= n) <= 0) return w;
    return "stop" as LostWay;
  };
  const out: MadeF2l[] = [];
  for (let n = 0; n < tries; n++) {
    const pace = typeof o.pace === "function" ? o.pace(n) : (o.pace ?? 120);
    const beat = 60_000 / pace;
    let v = randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random: r.next });
    if (checks.solvedPairs(v).length) v = applyMoves(v, "R U R' L' U' L");
    if (!checks.crossSolved(v) || checks.solvedPairs(v).length) {
      n--;
      continue;
    }
    const start = unreframe(v, frame);
    const moves: { move: string; relativeMs: number }[] = [];
    const rotations: { after: number; t: number; move: string }[] = [];
    const missed: MadeF2l["missed"] = [];
    let t = 0;
    let turned = 0;
    const turn = (m: string) => {
      if (moves.length) t += Math.max(60, beat + r.normal() * beat * 0.08);
      const f = physicalLetter(frame, m);
      if (m.endsWith("2")) {
        moves.push({ move: f[0], relativeMs: Math.round(t) }, { move: f[0], relativeMs: Math.round(t + 90) });
        t += 90;
      } else moves.push({ move: f, relativeMs: Math.round(t) });
      v = applyMoves(v, m);
      turned++;
    };
    let before = 0;
    for (let k = 1; k <= 4 && !checks.f2lSolved(v); k++) {
      const open = checks.SLOTS.filter((s) => !checks.pairSolved(v, s)).sort((a, b) => goodSolution(v, a)!.turns - goodSolution(v, b)!.turns);
      const slot = o.choose?.(v, open, r.next) ?? open[r.next() < 0.6 ? 0 : Math.floor(r.next() * open.length)];
      let p = miss + (plants.slots?.[slot] ?? 0) + (plants.order?.[k] ?? 0);
      const planted = plants.cases?.[goodSolution(v, slot)?.caseId ?? ""];
      p += planted?.more ?? 0;
      const c = slotContents(v).BL;
      if (plants.hidden && (c.corner === slot || c.edge === slot)) p += plants.hidden;
      if (plants.afterLong && before >= plants.afterLong.turns) p += plants.afterLong.more;
      if (plants.abovePace && pace > plants.abovePace.pace) p += plants.abovePace.more;
      if (k > 1 && r.next() < rotate) {
        t += 350;
        rotations.push({ after: moves.length, t: Math.round(t), move: r.next() < 0.5 ? "y" : "y'" });
      }
      const from = turned;
      if (k > 1 && r.next() < p) {
        const way = planted?.way ?? pickWay();
        missed.push({ pair: k, slot, way });
        if (way === "stop") t += beat * (1 + r.next() * 2);
        else if (way === "to-and-fro") ["U", "U'"].forEach(turn);
        else {
          const d = DETOUR[slot];
          d.forEach(turn);
          if (way === "undone") inverse(d).forEach(turn);
          else {
            // a guess, and another one at the next open slot
            turn("U");
            DETOUR[open[(open.indexOf(slot) + 1) % open.length]].forEach(turn);
          }
        }
      }
      let good = goodSolution(v, slot);
      if (good?.caseId && plants.longCases?.includes(good.caseId)) {
        ["U", ...DETOUR[slot]].forEach(turn);
        good = goodSolution(v, slot);
      }
      if (!good) continue;
      (o.way?.(v, slot, r.next) ?? good.tokens).forEach(turn);
      before = turned - from;
    }
    const last = moves.length ? moves[moves.length - 1].relativeMs : 0;
    const endedAt = endAt - (tries - 1 - n) * 45_000;
    out.push({
      missed,
      attempt: {
        id: `f2l-${seed}-${n}`,
        endedAt,
        type: "lookahead",
        face: "U",
        slots: ["FR", "FL", "BR", "BL"],
        targetLength: 0,
        scramble: formatAlg(invert(parseAlg(moves.map((m) => m.move).join(" ")))),
        timeMs: last,
        moves: moves.map((m) => ({ ...m, timestamp: endedAt - last + m.relativeMs, phase: "active" as const })),
        ...(gyro ? { startRotation: "z2", rotations } : {}),
        moveCount: turned,
        optimalLength: 0,
        overhead: 0,
        caseState: encodeState(start) ?? undefined,
        frameId: frame.id,
        passed: missed.length === 0,
        pace,
        isDNF: false,
      },
    });
  }
  return out;
}
