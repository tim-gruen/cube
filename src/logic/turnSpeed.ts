/**
 * Which short sequences the user turns clearly slower than they turn
 * everything else: something to practise, or to look at.
 *
 * Every solve has a time per turn. The time from one turn to the next is
 * compared with what the general finger model (crossCoach/effort.ts) expects
 * of it, scaled to the user's own speed. What stays slow again and again is
 * returned. NOTHING here changes the model or which cross is recommended.
 *
 * A slow sequence has TWO possible causes: the user's fingertrick, or a gap
 * in the model. One person's data cannot tell them apart, so a finding claims
 * neither; `sequenceTimes` lists every sequence for reviewing the model by
 * hand (scripts/turn-speed.ts).
 *
 * What is counted, and what is not:
 * - Letters as held: only solves with recorded rotations, only stretches with
 *   the cross side down at their start. Solves that then seem to be full of B
 *   turns are held differently from what was recorded: left out.
 * - Turning, not thinking: F2L pairs and the algorithms of the last layer,
 *   one at a time. Never the cross (planned), the wait before a stretch, or
 *   the gap after its first turn (adjusting U, then looking again). A stop
 *   ends a run and is not counted.
 * - F2L still has looking in it. So the last layer alone, where nothing is
 *   left to decide, has to show the slowness too.
 * - Every stretch is measured against its own middle: fast and slow days,
 *   cubes, and algorithms known less well cancel out.
 * - Not one algorithm: a sequence must be slow among different turns before
 *   and after it.
 * - Half turns arrive as two quarters: joined, timed to the second. Opposite
 *   sides at once, slices and wide moves end a run. Turns that arrive in one
 *   Bluetooth packet have no times of their own: left out, and with many of
 *   them the whole solve.
 * - Some hundred sequences are looked at, so some look slow by chance: each
 *   must be far outside chance, and slow in the older and the newer half.
 *
 * PURE FUNCTIONS.
 */

import { IDENTITY_GRIP, rotateGrip } from "@wodzik/cubecore/bluetooth";
import type { MoveRecord } from "../types/session";
import type { RotationRecord, SolveRecord } from "../types/solve";
import type { TrainerAttempt } from "../types/trainer";
import { B, faceOf, isHalf, isOpposite, parseTokens, tokensOf } from "./crossCoach/crossModel";
import { addedTurning } from "./crossCoach/effort";
import { heldTokens } from "./solveRotations";

/** Newest first; older turning says little about today's. */
const MAX_RECORDS = 1000;
/** A stop: this many times the stretch's middle, and at least this long. */
const STOP = 3;
const STOP_MS = 350;
/** Two turns of sides that are not opposite cannot follow faster than this: they came in one packet. */
const PACKET_MS = 15;
const MAX_PACKETS = 0.15;
const MAX_B = 0.25;
/** A stretch needs this many times of its own to have a middle. */
const MIN_TIMES = 4;

/** What a finding needs. */
const MIN_RECORDS = 25;
const MIN_LAST_LAYER = 12;
const MIN_PLACES = 3;
const MIN_SLOWER = 0.2;
const MIN_SLOWER_HALF = 0.12;
/** Standard errors from "as expected": about one in 100 000 by chance, and there are some hundred sequences. */
const MIN_Z = 4.5;
/** Less than this in a whole solve is not worth anyone's practice. */
const MIN_COST_MS = 15;

export interface Evidence {
  /** The solve or attempt. */
  id: string;
  /** Raw moves (record.moves) from the sequence's first turn to its last. */
  from: number;
  to: number;
  ms: number;
}
export interface SequenceTime {
  /** As held: ["F", "D"]. R is a turn of the side at the right hand. */
  sequence: string[];
  /** Times it was turned, and in how many solves or attempts. */
  samples: number;
  records: number;
  /** Of the samples, those in OLL and PLL. */
  lastLayer: number;
  /** From the end of its first turn to the end of its last, typical; and what the model expects at the user's own speed. */
  measuredMs: number;
  expectedMs: number;
  /** measured / expected − 1. */
  slower: number;
  /** Standard errors away from 0. */
  z: number;
}
export interface SlowSequence extends SequenceTime {
  /** Rough: extra time × how often it comes up in a solve (last layer and pairs). */
  costPerSolveMs: number;
  /** The newest clear examples. */
  evidence: Evidence[];
  /** One person's times cannot say which of the two it is. */
  causes: readonly ["fingertrick", "model"];
}
export interface TurnSpeed {
  /** Most costly first. Empty: nothing is clear. */
  slow: SlowSequence[];
  /** Solves and attempts that could be used, of those given. */
  used: number;
  given: number;
}

type Kind = "pair" | "last-layer";
interface Stretch {
  kind: Kind;
  from: number;
  to: number;
}
interface Source {
  id: string;
  endedAt: number;
  moves: MoveRecord[];
  startRotation?: string;
  rotations?: RotationRecord[];
  bottom: string | undefined;
  stretches: Stretch[];
  solve: boolean;
}
/** One turn as held: half turns joined. */
interface Turn {
  move: number;
  /** When it was finished. */
  t: number;
  from: number;
  to: number;
}
/** The time from the turn before to this one. */
interface Gap {
  before: number | undefined;
  last: Turn;
  turn: Turn;
  ms: number;
  /** ms / the stretch's middle. */
  ratio: number;
}
interface Run {
  source: Source;
  newer: boolean;
  kind: Kind;
  middle: number;
  gaps: Gap[];
}

function solveSource(s: SolveRecord): Source | null {
  if (s.isDNF || s.excluded || s.method !== "CFOP" || s.startRotation === undefined) return null;
  const cross = s.cfop.find((b) => b.stage === "cross");
  const stretches: Stretch[] = [];
  let from = (cross?.moveIndex ?? NaN) + 1;
  for (const b of s.cfop) {
    if (b.stage === "cross" || b.stage === "auf") continue;
    if (b.moveIndex >= from) stretches.push({ kind: b.stage.startsWith("f2l") ? "pair" : "last-layer", from, to: b.moveIndex });
    from = Math.max(from, b.moveIndex + 1);
  }
  return { ...s, bottom: cross?.detail, stretches, solve: true };
}
function attemptSource(a: TrainerAttempt): Source | null {
  if ((a.type !== "oll" && a.type !== "pll") || a.startRotation === undefined) return null;
  return { ...a, bottom: a.face, stretches: [{ kind: "last-layer", from: 0, to: a.moves.length - 1 }], solve: false };
}

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function grouped<T, K>(xs: readonly T[], keyOf: (x: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const x of xs) {
    const k = keyOf(x);
    const list = out.get(k);
    if (list) list.push(x);
    else out.set(k, [x]);
  }
  return out;
}

/** The turns that follow one another without a rotation, slice, wide move or lost time between them. */
function turnsOf(source: Source): { pieces: Turn[][]; stretch: Stretch }[] {
  const tokens = heldTokens(source) ?? [];
  let packets = 0;
  let backs = 0;
  let count = 0;
  const out = source.stretches.map((stretch) => {
    const pieces: Turn[][] = [[]];
    const cut = () => pieces.at(-1)!.length && pieces.push([]);
    let grip = rotateGrip(IDENTITY_GRIP, source.startRotation!);
    for (const r of source.rotations ?? []) if (r.after <= stretch.from) grip = rotateGrip(grip, r.move);
    if (grip.face.D !== source.bottom) return { pieces: [], stretch };
    for (const token of tokens) {
      if (token.kind === "rotation") {
        if (token.after > stretch.from && token.after <= stretch.to) cut();
        continue;
      }
      if (token.index < stretch.from || token.index > stretch.to) continue;
      const move = token.lastIndex === undefined && /^[URFDLB]['2]?$/.test(token.move) ? parseTokens([token.move])[0] : undefined;
      if (move === undefined) {
        cut();
        continue;
      }
      const piece = pieces.at(-1)!;
      const last = piece.at(-1);
      count++;
      if (faceOf(move) === B) backs++;
      const turn: Turn = { move, t: token.t, from: token.index, to: token.index };
      if (last?.move === move && !isHalf(move) && token.t - last.t < STOP_MS) piece[piece.length - 1] = { move: faceOf(move) * 3 + 1, t: token.t, from: last.from, to: token.index };
      else if (last && !isOpposite(last.move, move) && token.t - last.t < PACKET_MS) {
        packets++;
        piece.pop(); // neither has a time of its own
        cut();
      } else {
        if (last && (isOpposite(last.move, move) || faceOf(last.move) === faceOf(move))) cut();
        pieces.at(-1)!.push(turn);
      }
    }
    return { pieces, stretch };
  });
  return packets > count * MAX_PACKETS || backs > count * MAX_B ? [] : out;
}

/** Fluent runs of turns, with the time of each against the middle of its stretch. */
function runsOf(source: Source, newer: boolean): Run[] {
  const runs: Run[] = [];
  for (const { pieces, stretch } of turnsOf(source)) {
    const gaps = pieces.map((piece) =>
      piece.slice(1).map((turn, i): Gap => ({ before: piece[i - 1]?.move, last: piece[i], turn, ms: turn.t - piece[i].t, ratio: 0 }))
        // the gap after the stretch's first turn: U is adjusted, then looked at again
        .filter((g) => g.last.from > stretch.from)
    );
    const all = gaps.flat().map((g) => g.ms);
    if (all.length < MIN_TIMES) continue;
    const middle = median(all);
    const stop = Math.max(STOP * middle, STOP_MS);
    for (const list of gaps) {
      let run: Gap[] = [];
      const end = () => {
        if (run.length) runs.push({ source, newer, kind: stretch.kind, middle, gaps: run });
        run = [];
      };
      for (const g of list) g.ms > stop ? end() : run.push({ ...g, ratio: g.ms / middle });
      end();
    }
  }
  return runs;
}

/** What the model expects of a gap, in middles of its stretch: a + b·(half turn) + c·(cost in the model), for this user's times. */
function fit(gaps: readonly Gap[]): (g: Gap) => number {
  const cost = (g: Gap) => addedTurning(g.before, g.last.move, g.turn.move);
  let expected = (_: Gap) => 1;
  let kept = gaps;
  for (let round = 0; round < 3; round++) {
    const quarters = kept.filter((g) => !isHalf(g.turn.move));
    const halves = kept.filter((g) => isHalf(g.turn.move));
    const groups = [quarters, halves].filter((g) => g.length);
    // One slope for both, each with a level of its own.
    let xy = 0;
    let xx = 0;
    const levels = groups.map((g) => ({ x: mean(g.map(cost)), y: mean(g.map((k) => k.ratio)) }));
    groups.forEach((group, i) => {
      for (const g of group) {
        xy += (cost(g) - levels[i].x) * (g.ratio - levels[i].y);
        xx += (cost(g) - levels[i].x) ** 2;
      }
    });
    const slope = Math.max(0, xy / (xx || 1));
    const level = new Map(groups.map((g, i) => [g === halves, levels[i].y - slope * levels[i].x]));
    expected = (g) => Math.max(0.3, (level.get(isHalf(g.turn.move)) ?? 1) + slope * cost(g));
    const now = expected;
    // Without the odd ones, whatever made them so.
    kept = gaps.filter((g) => Math.abs(Math.log(Math.max(g.ratio, 0.05) / now(g))) < 0.6);
  }
  return expected;
}

interface Sample {
  run: Run;
  /** log(measured / expected). */
  off: number;
  ms: number;
  from: number;
  to: number;
  /** The turns around it: a stand-in for which algorithm it was in. */
  place: string;
}

/** Every sequence of two and of three turns, with its times. */
function collect(solves: readonly SolveRecord[], attempts: readonly TrainerAttempt[]): { samples: Map<string, Sample[]>; used: number; solves: number } {
  const sources = [...solves.map(solveSource), ...attempts.map(attemptSource)]
    .filter((s) => s !== null)
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, MAX_RECORDS);
  const runs = sources.flatMap((s, i) => runsOf(s, i < sources.length / 2));
  const samples = new Map<string, Sample[]>();
  const byKind = (["pair", "last-layer"] as const).map((kind) => runs.filter((r) => r.kind === kind));
  for (const list of byKind) {
    const expected = fit(list.flatMap((r) => r.gaps));
    for (const run of list) {
      const { gaps } = run;
      gaps.forEach((g, i) => {
        for (const n of [2, 3]) {
          const first = gaps[i - n + 2];
          if (!first) continue;
          const part = gaps.slice(i - n + 2, i + 1);
          const ms = part.reduce((a, p) => a + p.ms, 0);
          const wanted = part.reduce((a, p) => a + expected(p), 0) * run.middle;
          const key = [first.last, ...part.map((p) => p.turn)].map((t) => t.move).join(" ");
          // A single wild time must not make a finding.
          const off = Math.max(-0.8, Math.min(0.8, Math.log(Math.max(ms, 1) / wanted)));
          const sample = { run, off, ms, from: first.last.from, to: g.turn.to, place: `${run.kind} ${first.before} ${gaps[i + 1]?.turn.move}` };
          samples.get(key)?.push(sample) ?? samples.set(key, [sample]);
        }
      });
    }
  }
  const used = new Set(runs.map((r) => r.source));
  return { samples, used: used.size, solves: [...used].filter((s) => s.solve).length };
}

/** One number a solve or attempt: its samples are not independent. */
function perRecord(samples: readonly Sample[]): number[] {
  const by = grouped(samples, (s) => s.run.source);
  return [...by.values()].map((list) => mean(list.map((s) => s.off)));
}

function describe(key: string, samples: readonly Sample[]): SequenceTime {
  const offs = perRecord(samples);
  const m = mean(offs);
  const sd = Math.sqrt(offs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, offs.length - 1));
  // The typical one, not the mean: what a few stumbles add is not the sequence's speed.
  const slower = Math.exp(median(samples.map((s) => s.off))) - 1;
  const measuredMs = median(samples.map((s) => s.ms));
  return {
    sequence: tokensOf(key.split(" ").map(Number)),
    samples: samples.length,
    records: offs.length,
    lastLayer: samples.filter((s) => s.run.kind === "last-layer").length,
    measuredMs: Math.round(measuredMs),
    expectedMs: Math.round(measuredMs / (1 + slower)),
    slower,
    z: m / (Math.max(sd, 0.05) / Math.sqrt(offs.length)),
  };
}

function isClear(s: SequenceTime, samples: readonly Sample[]): boolean {
  if (s.records < MIN_RECORDS || s.lastLayer < MIN_LAST_LAYER || s.slower < MIN_SLOWER || s.z < MIN_Z) return false;
  const holds = (part: readonly Sample[]) => part.length >= MIN_LAST_LAYER && Math.exp(median(part.map((x) => x.off))) - 1 >= MIN_SLOWER_HALF;
  if (!holds(samples.filter((x) => x.run.newer)) || !holds(samples.filter((x) => !x.run.newer)) || !holds(samples.filter((x) => x.run.kind === "last-layer"))) return false;
  // Slow wherever it comes up, not in one algorithm.
  const places = [...grouped(samples, (x) => x.place).values()].filter((p) => p.length >= 3).map((p) => median(p.map((x) => x.off)));
  const slowPlaces = places.filter((off) => Math.exp(off) - 1 >= MIN_SLOWER_HALF).length;
  return slowPlaces >= MIN_PLACES && slowPlaces >= places.length * 0.75;
}

/** Sequences the user turns clearly and repeatedly slower than the model expects at their own speed. Not for the path of a running solve. */
export function turnSpeed(solves: readonly SolveRecord[], attempts: readonly TrainerAttempt[] = []): TurnSpeed {
  const { samples, used, solves: usedSolves } = collect(solves, attempts);
  const clear = [...samples].map(([key, list]) => ({ key, list, time: describe(key, list) })).filter(({ list, time }) => isClear(time, list));
  const pairs = new Set(clear.filter((c) => c.time.sequence.length === 2).map((c) => c.key));
  const slow = clear
    // Three turns only when it is not simply one of its pairs.
    .filter(({ key, time }) => time.sequence.length === 2 || !(pairs.has(key.split(" ").slice(0, 2).join(" ")) || pairs.has(key.split(" ").slice(1).join(" "))))
    .map(({ list, time }): SlowSequence => {
      const inSolves = list.filter((s) => s.run.source.solve).length;
      return {
        ...time,
        costPerSolveMs: usedSolves ? Math.round(((time.measuredMs - time.expectedMs) * inSolves) / usedSolves) : 0,
        evidence: list
          .filter((s) => Math.exp(s.off) - 1 >= MIN_SLOWER)
          .sort((a, b) => b.run.source.endedAt - a.run.source.endedAt)
          .filter((s, i, all) => all.findIndex((x) => x.run.source === s.run.source) === i)
          .slice(0, 5)
          .map((s) => ({ id: s.run.source.id, from: s.from, to: s.to, ms: s.ms })),
        causes: ["fingertrick", "model"],
      };
    })
    .filter((s) => s.costPerSolveMs >= MIN_COST_MS)
    .sort((a, b) => b.costPerSolveMs - a.costPerSolveMs);
  return { slow, used, given: solves.length + attempts.length };
}

/** DEVELOPERS: every sequence with enough times, the furthest from the model first, fast or slow; no claim that any of it is more than chance. */
export function sequenceTimes(solves: readonly SolveRecord[], attempts: readonly TrainerAttempt[] = [], minRecords = 15): SequenceTime[] {
  return [...collect(solves, attempts).samples]
    .map(([key, list]) => describe(key, list))
    .filter((s) => s.records >= minRecords)
    .sort((a, b) => Math.abs(Math.log1p(b.slower)) - Math.abs(Math.log1p(a.slower)));
}
