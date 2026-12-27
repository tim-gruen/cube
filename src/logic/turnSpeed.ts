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
 * Three kinds of weakness, the smallest that explains it is named:
 * - "sequence": two to five turns in a row. The longer one only when no part of
 *   it is slow by itself.
 * - "turn": one turn that comes late whatever is before it (a ring finger's D').
 * - "double": the two quarters of a half turn. One sweep of two fingers makes
 *   the second quarter no longer than any other turn of theirs; one finger
 *   that goes back in between does not. The model is not asked here.
 *
 * Solves without recorded rotations can say something too: where a last layer
 * was done with an algorithm of the app, its letters say how the cube was held
 * (`known`, found by services/turning).
 *
 * PURE FUNCTIONS.
 */

import { IDENTITY_GRIP, rotateGrip } from "@wodzik/cubecore/bluetooth";
import { FRAMES } from "@wodzik/cubecore/core";
import type { MoveRecord } from "../types/session";
import type { RotationRecord, SolveRecord } from "../types/solve";
import type { TrainerAttempt } from "../types/trainer";
import { B, faceOf, isHalf, isOpposite, parseTokens, tokensOf } from "./crossCoach/crossModel";
import { addedTurning } from "./crossCoach/effort";
import { heldMove } from "./algDrill/hold";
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

/** Turns needed to say what the user's own speed is. */
const MIN_PROFILE = 60;
/** What a finding needs. */
const MIN_RECORDS = 25;
const MIN_LAST_LAYER = 12;
const MIN_PLACES = 3;
const MIN_SLOWER = 0.2;
/** Four and five turns: small leanings of the model add up over them. */
const MIN_SLOWER_LONG = 0.3;
const MIN_SLOWER_HALF = 0.12;
/** Standard errors from "as expected": about one in 100 000 by chance, and there are some hundred sequences. */
const MIN_Z = 4.5;
/** The longest sequence looked at. */
const LONGEST = 5;
/** Less than this in a whole solve is not worth anyone's practice. */
const MIN_COST_MS = 30;

export interface Evidence {
  /** The solve or attempt. */
  id: string;
  /** Raw moves (record.moves) from the sequence's first turn to its last. */
  from: number;
  to: number;
  ms: number;
}
export type SlowKind = "sequence" | "turn" | "double";
export interface SequenceTime {
  kind: SlowKind;
  /** As held: ["F", "D"]. R is a turn of the side at the right hand. One turn alone for "turn" and "double". */
  sequence: string[];
  /** Times it was turned, and in how many solves or attempts. */
  samples: number;
  records: number;
  /** Of the samples, those in OLL and PLL. */
  lastLayer: number;
  /** From the end of its first turn to the end of its last, typical; and what the model expects at the user's own speed. "turn": from the end of the turn before it. "double": from its first quarter to its second. */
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
  /** Turns it mostly comes up in, three to five: what is practised. */
  within: string[];
  /** The part of a solve it comes up in most. */
  stage: "pair" | "oll" | "pll";
  /** The newest clear examples. */
  evidence: Evidence[];
  /** One person's times cannot say which of the two it is. */
  causes: readonly ["fingertrick", "model"];
}
/** The user's own speed: what a turn takes them where nothing is wrong. */
export interface TurnProfile {
  /** A usual turn in an algorithm, ms. */
  middleMs: number;
  /** Of the middle: a quarter turn, a half turn, and each point of the finger model. */
  quarter: number;
  half: number;
  slope: number;
}
export interface TurnSpeed {
  /** Most costly first. Empty: nothing is clear. */
  slow: SlowSequence[];
  /** Null: too little to go by. */
  profile: TurnProfile | null;
  /** Solves and attempts that could be used, of those given. */
  used: number;
  given: number;
}

type Kind = "pair" | "last-layer";
interface Stretch {
  kind: Kind;
  stage: SlowSequence["stage"];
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
  known?: readonly KnownHold[];
}
/** How raw moves from … to were held: they are an algorithm of the app, as it is written. */
export interface KnownHold {
  from: number;
  to: number;
  /** cubecore FRAMES id. */
  frame: number;
}
/** One turn as held: half turns joined. */
interface Turn {
  move: number;
  /** When it was finished. */
  t: number;
  from: number;
  to: number;
  /** Half turns: from its first quarter to its second. */
  inner?: number;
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
  /** Of what it was read from. */
  source: { id: string; endedAt: number; solve: boolean };
  newer: boolean;
  kind: Kind;
  stage: SlowSequence["stage"];
  middle: number;
  gaps: Gap[];
}
/** One solve or attempt, read. Opaque: made by `readSolve` / `readAttempt`, used by `analyse`. */
export interface TurnRuns {
  id: string;
  endedAt: number;
  solve: boolean;
  runs: Run[];
}

type ReadSolve = Pick<SolveRecord, "id" | "endedAt" | "moves" | "startRotation" | "rotations" | "isDNF" | "excluded" | "method" | "cfop">;
function solveSource(s: ReadSolve, known?: readonly KnownHold[]): Source | null {
  if (s.isDNF || s.excluded || s.method !== "CFOP" || (s.startRotation === undefined && !known?.length)) return null;
  const cross = s.cfop.find((b) => b.stage === "cross");
  const stretches: Stretch[] = [];
  let from = (cross?.moveIndex ?? NaN) + 1;
  for (const b of s.cfop) {
    if (b.stage === "cross" || b.stage === "auf") continue;
    if (b.moveIndex >= from) stretches.push({ ...(b.stage === "oll" || b.stage === "pll" ? { kind: "last-layer", stage: b.stage } : { kind: "pair", stage: "pair" }), from, to: b.moveIndex });
    from = Math.max(from, b.moveIndex + 1);
  }
  if (s.startRotation === undefined) return { ...s, bottom: cross?.detail, stretches: stretches.filter((x) => known!.some((k) => k.from <= x.to && k.to >= x.from)), solve: true, known };
  return { ...s, bottom: cross?.detail, stretches, solve: true };
}
/** Tries that are a last layer and nothing else. */
const ATTEMPTS: Partial<Record<TrainerAttempt["type"], "oll" | "pll">> = { oll: "oll", pll: "pll", "last-turn": "pll" };
function attemptSource(a: TrainerAttempt): Source | null {
  const stage = ATTEMPTS[a.type] ?? (a.type === "ll-alike" && !a.did ? (a.slot as "oll" | "pll") : undefined);
  if (!stage || a.startRotation === undefined || a.isDNF) return null;
  return { ...a, bottom: a.face, stretches: [{ kind: "last-layer", stage, from: 0, to: a.moves.length - 1 }], solve: false };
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
  const { known } = source;
  const tokens = known
    ? source.moves.flatMap((m, index) => {
        const k = known.find((x) => index >= x.from && index <= x.to);
        return k ? [{ kind: "move" as const, move: heldMove(m.move, FRAMES[k.frame]), t: m.relativeMs, index, lastIndex: undefined, after: undefined }] : [];
      })
    : (heldTokens(source) ?? []);
  let packets = 0;
  let backs = 0;
  let count = 0;
  const out = source.stretches.map((stretch) => {
    const pieces: Turn[][] = [[]];
    const cut = () => pieces.at(-1)!.length && pieces.push([]);
    if (!known) {
      let grip = rotateGrip(IDENTITY_GRIP, source.startRotation!);
      for (const r of source.rotations ?? []) if (r.after <= stretch.from) grip = rotateGrip(grip, r.move);
      if (grip.face.D !== source.bottom) return { pieces: [], stretch };
    }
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
      if (last?.move === move && !isHalf(move) && token.t - last.t < STOP_MS) piece[piece.length - 1] = { move: faceOf(move) * 3 + 1, t: token.t, from: last.from, to: token.index, inner: token.t - last.t };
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
function runsOf(source: Source): Run[] {
  const of = { id: source.id, endedAt: source.endedAt, solve: source.solve };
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
        if (run.length) runs.push({ source: of, newer: false, kind: stretch.kind, stage: stretch.stage, middle, gaps: run });
        run = [];
      };
      for (const g of list) g.ms > stop ? end() : run.push({ ...g, ratio: g.ms / middle });
      end();
    }
  }
  return runs;
}

/** What the model expects of a turn, in the user's own middles. */
const wanted = (f: Omit<TurnProfile, "middleMs">, before: number | undefined, last: number, turn: number) => Math.max(0.3, (isHalf(turn) ? f.half : f.quarter) + f.slope * addedTurning(before, last, turn));

/** What the model expects of a gap, in middles of its stretch: a + b·(half turn) + c·(cost in the model), for this user's times. */
function fit(gaps: readonly Gap[]): Omit<TurnProfile, "middleMs"> {
  const cost = (g: Gap) => addedTurning(g.before, g.last.move, g.turn.move);
  let line = { quarter: 1, half: 1, slope: 0 };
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
    line = { quarter: level.get(false) ?? 1, half: level.get(true) ?? 1, slope };
    const now = (g: Gap) => wanted(line, g.before, g.last.move, g.turn.move);
    // Without the odd ones, whatever made them so.
    kept = gaps.filter((g) => Math.abs(Math.log(Math.max(g.ratio, 0.05) / now(g))) < 0.6);
  }
  return line;
}

interface Sample {
  run: Run;
  /** log(measured / expected). */
  off: number;
  ms: number;
  from: number;
  to: number;
  /** The turns around it: a stand-in for which algorithm it was in. */
  place: number;
  /** The first of its `gaps` gaps in the run. */
  at: number;
  gaps: number;
  /** "turn", "double": the turn before it. */
  after?: number;
}

/** What is counted under one name. */
interface Counted {
  kind: SlowKind;
  moves: number[];
  samples: Sample[];
}

/** One solve; null: nothing can be read from it. `known`: for one without rotations. */
export function readSolve(s: ReadSolve, known?: readonly KnownHold[]): TurnRuns | null {
  const source = solveSource(s, known);
  return source && { id: source.id, endedAt: source.endedAt, solve: true, runs: runsOf(source) };
}
export function readAttempt(a: TrainerAttempt): TurnRuns | null {
  const source = attemptSource(a);
  return source && { id: source.id, endedAt: source.endedAt, solve: false, runs: runsOf(source) };
}

/**
 * The runs of one solve as plain numbers, to be kept with it (coach/rows): for
 * asking later how long ONE sequence took, next to the other turns around it.
 * A run: its stretch's middle, its first turn, then for every turn the turn,
 * the ms since the one before, and the ms between its two quarters (0: a
 * quarter turn). Turns are numbers as in crossCoach/crossModel.
 */
export type TurnTrace = number[][];
export const traceOf = (read: TurnRuns | null): TurnTrace => (read?.runs ?? []).map(({ middle, gaps }) => [Math.round(middle), gaps[0].last.move, ...gaps.flatMap((g) => [g.turn.move, Math.round(g.ms), Math.round(g.turn.inner ?? 0)])]);
/**
 * What this sequence took in one solve, in middles of the stretch it is in,
 * a turn: 1 is like the other turns there. So a fast day or another cube is no
 * change. Null: it did not come up.
 */
export function paceIn(trace: TurnTrace, sequence: readonly string[], kind: SlowKind = "sequence"): number | null {
  const want = parseTokens([...sequence]);
  const found: number[] = [];
  for (const [middle, first, ...rest] of trace) {
    const turns = [{ move: first, ms: 0, inner: 0 }];
    for (let i = 0; i < rest.length; i += 3) turns.push({ move: rest[i], ms: rest[i + 1], inner: rest[i + 2] });
    turns.forEach((t, i) => {
      if (kind === "double") return void (t.move === want.at(-1) && t.inner >= PACKET_MS && found.push(t.inner / middle));
      if (kind === "turn") return void (i && t.move === want.at(-1) && found.push(t.ms / middle));
      if (want.length > 1 && want.every((m, k) => turns[i + k]?.move === m)) found.push(turns.slice(i + 1, i + want.length).reduce((a, x) => a + x.ms, 0) / middle / (want.length - 1));
    });
  }
  return found.length ? mean(found) : null;
}

interface Collected {
  counted: Counted[];
  used: number;
  solves: number;
  profile: TurnProfile | null;
}
/** Every sequence of up to LONGEST turns, every turn and every half turn, with its times. Yields now and then: a page has to stay quick meanwhile. */
function* collect(read: readonly TurnRuns[]): Generator<void, Collected> {
  const sources = [...read].sort((a, b) => b.endedAt - a.endedAt).slice(0, MAX_RECORDS);
  const runs = sources.flatMap((s, i) => s.runs.map((r): Run => ({ ...r, newer: i < sources.length / 2 })));
  // Numbers for keys (turns + 1 in base 19): there are some hundred thousand samples.
  const counted = new Map<number, Counted>();
  const add = (kind: SlowKind, key: number, moves: () => number[], sample: Sample) => {
    const c = counted.get(key);
    if (c) c.samples.push(sample);
    else counted.set(key, { kind, moves: moves(), samples: [sample] });
  };
  const placeOf = (kind: Kind, before = -1, next = -1) => ((kind === "pair" ? 1 : 0) * 19 + before + 1) * 19 + next + 1;
  // A single wild time must not make a finding.
  const offOf = (ms: number, expected: number) => Math.max(-0.8, Math.min(0.8, Math.log(Math.max(ms, 1) / expected)));
  let profile: TurnProfile | null = null;
  for (const kind of ["pair", "last-layer"] as const) {
    const list = runs.filter((r) => r.kind === kind);
    const gapsOf = list.flatMap((r) => r.gaps);
    const line = fit(gapsOf);
    yield;
    let n = 0;
    // algorithms where there are enough: nothing is looked for in them
    if (gapsOf.length >= MIN_PROFILE) profile = { ...line, middleMs: median(list.slice(0, 200).map((r) => r.middle)) };
    for (const run of list) {
      if (++n % 40 === 0) yield;
      const { gaps } = run;
      const expected = gaps.map((g) => wanted(line, g.before, g.last.move, g.turn.move) * run.middle);
      gaps.forEach((g, i) => {
        const next = gaps[i + 1]?.turn.move;
        let ms = 0;
        let should = 0;
        let key = g.turn.move + 1;
        let digit = 19;
        for (let n = 1; n < LONGEST && i - n + 1 >= 0; n++) {
          const first = gaps[i - n + 1];
          ms += first.ms;
          should += expected[i - n + 1];
          key += (first.last.move + 1) * digit;
          digit *= 19;
          const sample = { run, off: offOf(ms, should), ms, from: first.last.from, to: g.turn.to, place: placeOf(run.kind, first.before, next), at: i - n + 1, gaps: n };
          add("sequence", key, () => [first.last.move, ...gaps.slice(i - n + 1, i + 1).map((x) => x.turn.move)], sample);
        }
        const place = placeOf(run.kind, g.last.move, next);
        add("turn", g.turn.move + 1, () => [g.turn.move], { run, off: offOf(g.ms, expected[i]), ms: g.ms, from: g.last.from, to: g.turn.to, place, at: i, gaps: 1, after: g.last.move });
        const { inner } = g.turn;
        // (both quarters in one packet: no time of their own)
        if (inner !== undefined && inner >= PACKET_MS) add("double", -g.turn.move - 1, () => [g.turn.move], { run, off: offOf(inner, run.middle), ms: inner, from: g.turn.from, to: g.turn.to, place, at: i, gaps: 1, after: g.last.move });
      });
    }
  }
  const used = new Set(runs.map((r) => r.source.id));
  return { counted: [...counted.values()], used: used.size, solves: sources.filter((s) => s.solve && used.has(s.id)).length, profile };
}

/** The turns the samples mostly stand in: three to five, that can be done again and again. */
function practisedIn({ kind, moves, samples }: Counted): string[] {
  const count = new Map<string, number>();
  for (const { run, at, gaps } of samples) {
    const turns = [run.gaps[0].last, ...run.gaps.map((g) => g.turn)].map((t) => t.move);
    const last = at + gaps;
    for (let n = Math.max(3, moves.length); n <= LONGEST; n++)
      for (let from = Math.max(0, last - n + 1); from <= at && from + n <= turns.length; from++) {
        const w = turns.slice(from, from + n);
        // the same turn at both ends: ten in a row would run together
        if (w[0] === w[n - 1] || (kind !== "double" && n < gaps + 1)) continue;
        // a hand that ends where it began, as in R U' R', is a unit people know
        const home = faceOf(w[0]) === faceOf(w[n - 1]) && w[0] % 3 === 2 - (w[n - 1] % 3) && !isHalf(w[0]);
        const key = w.join(" ");
        count.set(key, (count.get(key) ?? 0) + (home ? 3 : 1) / (n - 1));
      }
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  return tokensOf(best ? best.split(" ").map(Number) : moves);
}

/** One number a solve or attempt: its samples are not independent. */
function perRecord(samples: readonly Sample[]): number[] {
  const by = grouped(samples, (s) => s.run.source.id);
  return [...by.values()].map((list) => mean(list.map((s) => s.off)));
}

function describe({ kind, moves, samples }: Counted): SequenceTime {
  const offs = perRecord(samples);
  const m = mean(offs);
  const sd = Math.sqrt(offs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, offs.length - 1));
  // The typical one, not the mean: what a few stumbles add is not the sequence's speed.
  const slower = Math.exp(median(samples.map((s) => s.off))) - 1;
  const measuredMs = median(samples.map((s) => s.ms));
  return {
    kind,
    sequence: tokensOf(moves),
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
  if (s.records < MIN_RECORDS || s.lastLayer < MIN_LAST_LAYER || s.slower < (s.sequence.length > 3 ? MIN_SLOWER_LONG : MIN_SLOWER) || s.z < MIN_Z) return false;
  const holds = (part: readonly Sample[]) => part.length >= MIN_LAST_LAYER && Math.exp(median(part.map((x) => x.off))) - 1 >= MIN_SLOWER_HALF;
  if (!holds(samples.filter((x) => x.run.newer)) || !holds(samples.filter((x) => !x.run.newer)) || !holds(samples.filter((x) => x.run.kind === "last-layer"))) return false;
  // Slow wherever it comes up, not in one algorithm.
  const places = [...grouped(samples, (x) => x.place).values()].filter((p) => p.length >= 3).map((p) => median(p.map((x) => x.off)));
  const slowPlaces = places.filter((off) => Math.exp(off) - 1 >= MIN_SLOWER_HALF).length;
  if (s.kind !== "sequence") {
    // the turn itself, not what comes before it
    const before = [...grouped(samples, (x) => x.after).values()].filter((p) => p.length >= 5).map((p) => median(p.map((x) => x.off)));
    if (before.filter((off) => Math.exp(off) - 1 >= MIN_SLOWER_HALF).length < Math.max(2, before.length * 0.75)) return false;
  }
  return slowPlaces >= MIN_PLACES && slowPlaces >= places.length * 0.75;
}

/** Is `a` said by `b` already? b explains all of a: the half turn, the one turn, the shorter sequence. */
function saidBy(a: Counted, b: Counted): boolean {
  if (a === b) return false;
  const timed = a.kind === "sequence" ? a.moves.slice(1) : a.moves;
  if (b.kind === "double") return timed.includes(b.moves[0]) && a.kind !== "double";
  if (a.kind === "double") return false;
  if (b.kind === "turn") return a.kind === "sequence" && timed.includes(b.moves[0]);
  return a.kind === "sequence" && b.moves.length < a.moves.length && ` ${a.moves.join(" ")} `.includes(` ${b.moves.join(" ")} `);
}

/** What the user turns clearly and repeatedly slower than the model expects at their own speed. Not for the path of a running solve. */
export function* analysis(read: readonly TurnRuns[], given = read.length): Generator<void, TurnSpeed> {
  const { counted, used, solves, profile } = yield* collect(read);
  yield;
  const clear = counted.filter((c) => c.samples.length >= MIN_RECORDS).map((c) => ({ c, time: describe(c) })).filter(({ c, time }) => isClear(time, c.samples));
  const slow = clear
    .filter(({ c }) => !clear.some((x) => saidBy(c, x.c)))
    .map(({ c, time }): SlowSequence => {
      const list = c.samples;
      const inSolves = list.filter((s) => s.run.source.solve).length;
      const stages = grouped(list, (s) => s.run.stage);
      return {
        ...time,
        costPerSolveMs: solves ? Math.round(((time.measuredMs - time.expectedMs) * inSolves) / solves) : 0,
        within: practisedIn(c),
        stage: [...stages].sort((a, b) => b[1].length - a[1].length)[0][0],
        evidence: list
          .filter((s) => Math.exp(s.off) - 1 >= MIN_SLOWER)
          .sort((a, b) => b.run.source.endedAt - a.run.source.endedAt)
          .filter((s, i, all) => all.findIndex((x) => x.run.source.id === s.run.source.id) === i)
          .slice(0, 5)
          .map((s) => ({ id: s.run.source.id, from: s.from, to: s.to, ms: s.ms })),
        causes: ["fingertrick", "model"],
      };
    })
    .filter((s) => s.costPerSolveMs >= MIN_COST_MS)
    .sort((a, b) => b.costPerSolveMs - a.costPerSolveMs);
  return { slow, profile, used, given };
}

function atOnce<T>(steps: Generator<void, T>): T {
  for (;;) {
    const x = steps.next();
    if (x.done) return x.value;
  }
}
export const analyse = (read: readonly TurnRuns[], given?: number): TurnSpeed => atOnce(analysis(read, given));

const readAll = (solves: readonly SolveRecord[], attempts: readonly TrainerAttempt[]) => [...solves.map((s) => readSolve(s)), ...attempts.map(readAttempt)].filter((x) => x !== null);
/** All at once; the app reads in slices (services/turning). */
export const turnSpeed = (solves: readonly SolveRecord[], attempts: readonly TrainerAttempt[] = []): TurnSpeed => analyse(readAll(solves, attempts), solves.length + attempts.length);

/** What each turn after the first should take this user, ms: their own speed, the model's differences. */
export function evenGaps(profile: TurnProfile, sequence: readonly string[]): number[] {
  const m = parseTokens(sequence);
  return m.slice(1).map((turn, i) => Math.round(profile.middleMs * wanted(profile, m[i - 1], m[i], turn)));
}

/** DEVELOPERS: every sequence with enough times, the furthest from the model first, fast or slow; no claim that any of it is more than chance. */
export function sequenceTimes(solves: readonly SolveRecord[], attempts: readonly TrainerAttempt[] = [], minRecords = 15): SequenceTime[] {
  return atOnce(collect(readAll(solves, attempts)))
    .counted.filter((c) => c.kind !== "double")
    .map(describe)
    .filter((s) => s.records >= minRecords)
    .sort((a, b) => Math.abs(Math.log1p(b.slower)) - Math.abs(Math.log1p(a.slower)));
}
