/**
 * The facts of one solve — where its seconds went (spec 4.1–4.3).
 *
 * Every gap between two moves (g[0]: timer start → first move) is split at
 * TURN_ALLOWANCE_MS: up to that much is turning, the rest waiting. Gaps are
 * owned by units (CFOP: cross, f2l-1 … f2l-4, oll, pll + auf; other methods:
 * one per stage); the waiting before a unit's first move is its Look, inside
 * it a Pause, and around the top-layer turns before OLL / PLL (and PLL's
 * final AUF) its AUF. Mistakes take their gaps out of turning and waiting,
 * in this precedence (addendum 1.5): an OLL / PLL algorithm that went wrong
 * (classified, or fell apart) > an F2L pair mistake (misslot, twisted,
 * broken pair) > an AUF fumble > an undone sequence (moves that cancel; in
 * the cross / F2L a top-layer turn and its return is searching, not a
 * mistake, unless it was a misturn). The result is a partition:
 * turning + mistakes + Σ idle == timeMs, and per unit
 * look + auf + pause + turn + mistake == total.
 *
 * Gyroscope solves (`spans`: the recorded rotations with their durations,
 * insights/rotations.ts): the part of its gap a y regrip of the cross / F2L
 * took is the budget's "rotation" — the turn allowance applies to the rest
 * of the gap — so the partition still holds; the units keep their split as
 * without (the regrip inside Look / Pause / Turn); `rotation` lists them.
 *
 * CFOP's new detections replay the solve once (states after each move,
 * viewed with the cross on D) — no solver.
 *
 * Stage boundaries index the RAW move list (record.moves) — so does every
 * index here. Calls the existing stage timing and solveCases, unchanged.
 *
 * Pure — no React, no storage.
 */

import { type Move, type State, applyMove, applyMoves, checks, parseAlg, solvedState, view } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../../types/solve";
import type { StageBoundary } from "../stageDetection/types";
import { computeStageTimings } from "../stageDetection/stageTiming";
import { detectorForMethod } from "../stageDetection/methodRegistry";
import { OPPOSITE_FACE } from "../stageDetection/lastLayerShared";
import { type CaseKind, solveCases } from "../solveCases";
import { drillCase } from "../caseStats";
import { stageGroupLabel } from "../../components/stageGroups";
import { crossDownFrame, crossFaceOf, heldLetter } from "./held";
import { detectPairMistakes, type PairMistake } from "./pairMistakes";
import { type LastLayerResult, classifyLastLayer, compareAlg, slipInside } from "./algCompare";
import { type RotationSpan, isRegrip } from "./rotations";
import {
  BROKEN_EXTRA_MOVES,
  BROKEN_MIN_MS,
  IDLE_CATEGORIES,
  INSIGHTS_VERSION,
  type IdleBudget,
  type IdleCategory,
  type RotationItem,
  TOP_MISTURN_MS,
  type Mistake,
  type SolveFacts,
  TURN_ALLOWANCE_MS,
  type UnitFacts,
} from "./types";

/** The record fields the facts read (a full SolveRecord fits; so do the test fixtures). */
export type InsightRecord = Pick<SolveRecord, "id" | "method" | "startMethod" | "endedAt" | "timeMs" | "moves" | "cfop" | "roux" | "lbl" | "isDNF" | "scramble" | "planMs">;

const face = (m: string) => m[0];
/** What the classifier says when a whole algorithm came before the rest. */
const WHOLE_FIRST = new Set(["misrecognition", "wrongSide", "twoLook"]);
const quarter = (m: string) => (m.endsWith("2") ? 2 : m.endsWith("'") ? -1 : 1);

/** The boundaries of the record's own method ([] for none). */
export function boundariesOf(rec: Pick<SolveRecord, "method" | "cfop" | "roux" | "lbl">): StageBoundary[] {
  return (rec.method === "Roux" ? rec.roux : rec.method === "LBL" ? rec.lbl : rec.cfop) ?? [];
}

/** Which solves are comparable with this one: same method, same starting point, same kind of timer start. */
export function populationOf(rec: Pick<SolveRecord, "method" | "startMethod">, boundaries: readonly StageBoundary[]): string {
  const pre = boundaries.filter((b) => b.moveIndex < 0).length;
  return `${rec.method}|${pre}|${rec.startMethod === "cube-move" ? "cube" : "manual"}`;
}

function unitPlan(method: string, stages: readonly string[]): { id: string; group: string; stages: string[] }[] {
  if (method === "CFOP")
    return [
      { id: "cross", group: "cross", stages: ["cross"] },
      ...[1, 2, 3, 4].map((n) => ({ id: `f2l-${n}`, group: "f2l", stages: [`f2l-${n}`] })),
      { id: "oll", group: "oll", stages: ["oll"] },
      { id: "pll", group: "pll", stages: ["pll", "auf"] },
    ];
  return stages.map((s) => ({ id: s, group: stageGroupLabel(s), stages: [s] }));
}

/** The idle category of a wait: where the gap ends (a unit or none) and whether it is the unit's first move. */
export function categoryOf(method: string, unit: { id: string; group: string } | null, first: boolean): IdleCategory {
  if (!unit) return "other";
  if (method !== "CFOP") return first ? "step_look" : "step_inside";
  switch (unit.group) {
    case "cross":
      return "cross_pause";
    case "f2l":
      return first ? "f2l_between" : "f2l_inside";
    case "oll":
      return first ? "oll_recog" : "ll_inside";
    default:
      return first ? "pll_recog" : "ll_inside";
  }
}

/** The shortest algorithm of the case in the user's set, in moves (rotations not counted); null: no such case. */
export function refMoves(kind: string, name: string): number | null {
  const k = drillCase(kind as CaseKind, name);
  let best: number | null = null;
  for (const v of k?.algList ?? []) {
    try {
      const n = parseAlg(v.alg.replace(/[()]/g, " ")).filter((m) => !"xyz".includes(String(m.family))).length;
      if (n > 0 && (best === null || n < best)) best = n;
    } catch {
      /* unparsable algorithm: ignored */
    }
  }
  return best;
}

/** The unit whose moves include raw move `i`. */
export function unitAt(units: readonly UnitFacts[], i: number): UnitFacts | null {
  return units.find((u) => u.startMove !== null && i >= u.startMove && i <= u.endMove!) ?? null;
}

const moveCache = new Map<string, Move>();
const parsed = (m: string) => {
  let x = moveCache.get(m);
  if (!x) {
    x = parseAlg(m)[0];
    moveCache.set(m, x);
  }
  return x;
};

/** The waits relabelled "auf": gaps of a unit's leading top-layer run (and the one after it), PLL's final AUF, and a PLL skip's first gap. */
export function aufGaps(units: readonly UnitFacts[]): Set<number> {
  const out = new Set<number>();
  for (const u of units) {
    if (!u.auf || u.startMove === null) continue;
    const s = u.startMove;
    const e = u.endMove!;
    for (let i = s + 1; i <= Math.min(s + u.auf.turns, e); i++) out.add(i);
    const post = u.auf.post;
    if (post) {
      for (let i = e - post.turns + 1; i <= e; i++) if (i > s || post.turns === u.rawMoves) out.add(i);
      if (post.turns === u.rawMoves) out.add(s); // a PLL skip: its look is the AUF's
    }
  }
  return out;
}

/**
 * The facts of a solve. `boundaries` default to the record's own (pass healed
 * ones for a record on an older stage detection). `spans`: its rotations with
 * their durations (a gyroscope solve with its track — rotationSpans); left
 * out, the solve has no rotation data. Null for an unknown method or a solve
 * without moves.
 */
export function computeFacts(rec: InsightRecord, boundaries: readonly StageBoundary[] = boundariesOf(rec), spans?: readonly RotationSpan[] | null): SolveFacts | null {
  const method = rec.method;
  if (method === "unknown" || rec.moves.length === 0) return null;
  const detector = detectorForMethod(method);
  const bs = boundaries;
  const timings = computeStageTimings(detector.stages, bs, rec.moves);
  const tOf = new Map(timings.map((t) => [t.stage, t]));
  const cases = method === "CFOP" ? solveCases(rec as SolveRecord, "CFOP", bs) : {};
  const t: number[] = rec.moves.map((m) => m.relativeMs);
  const raw = rec.moves.map((m) => m.move);
  const n = t.length;
  const B = new Map(bs.map((b) => [b.stage, b.moveIndex]));

  // 1. units
  const units: UnitFacts[] = unitPlan(method, detector.stages).map((u) => {
    const parts = u.stages.map((s) => tOf.get(s)).filter((x) => x !== undefined);
    const withMoves = parts.filter((p) => p.startMoveIndex !== null && p.endMoveIndex !== null && p.endMoveIndex >= p.startMoveIndex);
    const reached = u.stages.every((s) => bs.some((b) => b.stage === s)) || (u.id === "pll" && bs.some((b) => b.stage === "pll"));
    const startMove = withMoves.length ? withMoves[0].startMoveIndex! : null;
    const endMove = withMoves.length ? withMoves[withMoves.length - 1].endMoveIndex! : null;
    const c = cases[u.id];
    const unit: UnitFacts = {
      id: u.id,
      group: u.group,
      reached,
      startMove,
      endMove,
      rawMoves: startMove === null ? 0 : endMove! - startMove + 1,
      moves: parts.reduce((a, p) => a + p.moveCount, 0),
      totalMs: 0,
      gapMs: 0,
      lookMs: 0,
      pauseMs: 0,
      turnMs: 0,
      mistakeMs: 0,
      aufMs: 0,
    };
    if (c)
      unit.case = {
        kind: c.kind,
        name: c.name,
        ...(c.slot ? { slot: c.slot } : {}),
        ...(c.subgroup ? { subgroup: c.subgroup } : {}),
        done: c.done === undefined ? null : c.done !== null,
        ...(c.done ? { setup: c.done.setup } : {}),
      };
    return unit;
  });
  const unitOfMove = (i: number) => unitAt(units, i);
  const cfop = method === "CFOP";

  // An xcross: the cross's last move also finished the first pair(s). The cross
  // unit holds their moves, the pairs have none of their own — no skip, and
  // neither is a sample of the usual cross / pair (review A2).
  const crossUnit = cfop ? units.find((u) => u.id === "cross") : undefined;
  const crossAt = B.get("cross");
  if (crossUnit && crossUnit.startMove !== null && crossAt !== undefined) {
    const withCross = units.filter((u) => u.group === "f2l" && B.get(u.id) === crossAt);
    for (const u of withCross.length ? [crossUnit, ...withCross] : []) u.xcross = true;
  }

  // 2. broken algorithms (OLL / PLL)
  for (const u of units) {
    if (!cfop || (u.id !== "oll" && u.id !== "pll") || u.startMove === null) continue;
    const c = u.case;
    if (!c || c.name === "skip" || c.name === "other" || c.done !== false) continue;
    const ref = refMoves(c.kind, c.name);
    const stage = tOf.get(u.id)!;
    const ms = t[u.endMove!] - (u.startMove > 0 ? t[u.startMove - 1] : 0);
    if (ref !== null && stage.moveCount >= ref + BROKEN_EXTRA_MOVES && ms >= BROKEN_MIN_MS) u.broken = true;
  }

  // 3. which part of each gap is a mistake's: "all" | "turn" | null
  const gap = (i: number) => (i <= 0 ? (n ? t[0] : 0) : i < n ? t[i] - t[i - 1] : 0);
  const mark: ("all" | "turn" | null)[] = Array(n).fill(null);
  const mistakes: Mistake[] = [];
  const crossFace = cfop ? crossFaceOf(bs) : null;
  const topFace = crossFace && OPPOSITE_FACE[crossFace] ? OPPOSITE_FACE[crossFace] : null;
  const free = (a: number, b: number) => {
    for (let i = Math.max(0, a); i <= b; i++) if (mark[i]) return false;
    return true;
  };
  const markAll = (a: number, b: number) => {
    for (let i = Math.max(0, a); i <= b; i++) mark[i] = "all";
  };
  const span = (kind: Mistake["kind"], unit: string, from: number, to: number, extra: Partial<Mistake> = {}): Mistake => ({
    kind,
    unit,
    fromMove: from,
    toMove: to,
    fromMs: t[from],
    toMs: t[to],
    ms: t[to] - t[from],
    ...extra,
  });

  // The replay (CFOP with a cross face): states after i moves, viewed with the cross on D.
  const frame = crossFace ? crossDownFrame(crossFace) : null;
  const states: State[] = [];
  const stateAt = (i: number): State => {
    if (!states.length) states.push(applyMoves(solvedState(), rec.scramble));
    while (states.length <= i) states.push(applyMove(states[states.length - 1], parsed(raw[states.length - 1])));
    return states[i];
  };
  const viewCache: State[] = [];
  const V = (i: number) => (viewCache[i] ??= view(stateAt(i), frame!));
  const held = (i: number) => (frame ? heldLetter(frame, raw[i]) : raw[i]);
  const crossEnd = B.get("cross");
  let replayOk = false;
  if (frame && crossEnd !== undefined && crossEnd >= -1) {
    try {
      replayOk = checks.crossSolved(V(crossEnd + 1));
    } catch {
      replayOk = false;
    }
  }

  // 3a. algorithm classifier (OLL / PLL), and broken units' spans
  const classified = new Set<string>();
  for (const u of units) {
    if (!cfop || (u.id !== "oll" && u.id !== "pll") || u.startMove === null) continue;
    const c = u.case;
    const e = B.get(u.id);
    if (replayOk && topFace && c && c.name !== "skip" && c.name !== "other" && e !== undefined && e >= u.startMove) {
      let k = 0;
      while (u.startMove + k <= u.endMove! && raw[u.startMove + k][0] === topFace) k++;
      const setup = c.done ? (c.setup ?? 0) : null;
      const again = setup !== null && setup > k;
      const turns = raw.slice(u.startMove, e + 1).map((_, i) => held(u.startMove! + i));
      // done by what the turns did together, but not with the turns of any of them: two algorithms can add up to a third
      const sum = c.done === true && !again && !compareAlg(u.id, c.name, turns)?.full;
      if (c.done === false || again || sum) {
        let r: LastLayerResult | null = null;
        try {
          r = classifyLastLayer({ kind: u.id, caseName: c.name, setup: sum ? null : setup, moves: raw, held, state: stateAt, frame: frame!, s: u.startMove, e, topFace });
          // else it is a way of the user's own
          if (sum && !WHOLE_FIRST.has(r.issue.kind)) r = null;
        } catch {
          r = null;
        }
        if (r && sum) {
          c.done = false;
          delete c.setup;
        }
        if (r) {
          u.alg = r.issue;
          // two whole algorithms one after the other have many turns, but nothing went wrong
          if (r.issue.kind === "twoLook" && r.finalFirst !== null) delete u.broken;
          const real = r.issue.kind === "misrecognition" || r.issue.kind === "wrongSide" || r.issue.kind === "execution";
          if (real && r.span && r.span.to > r.span.from) {
            const from = Math.max(r.span.from, u.startMove);
            markAll(from + 1, r.span.to);
            mistakes.push(span(u.broken ? "broken" : "alg", u.id, from, r.span.to));
            classified.add(u.id);
          }
        }
      }
    }
    if (u.broken && !classified.has(u.id)) {
      markAll(u.startMove + 1, u.endMove!);
      mistakes.push(span("broken", u.id, u.startMove, u.endMove!));
    }
  }

  // 3b. F2L pair mistakes
  const f2lEnd = B.get("f2l-4");
  if (cfop && replayOk && frame && crossEnd !== undefined && f2lEnd !== undefined && f2lEnd > crossEnd) {
    const pairEnds = ["f2l-1", "f2l-2", "f2l-3", "f2l-4"].map((s) => B.get(s)).filter((x): x is number => x !== undefined);
    let found: PairMistake[] = [];
    try {
      found = detectPairMistakes(V, held, gap, crossEnd + 1, f2lEnd, pairEnds);
    } catch {
      found = [];
    }
    for (const p of found) {
      if (p.toMove <= p.fromMove || !free(p.fromMove + 1, p.toMove)) continue;
      markAll(p.fromMove + 1, p.toMove);
      const u = unitOfMove(p.toMove);
      const um = unitOfMove(p.atMove);
      if (u) u.pairMistake = true;
      if (um) um.pairMistake = true;
      mistakes.push(
        span(p.kind, u?.id ?? "", p.fromMove, p.toMove, {
          pair: p.pair,
          slot: p.slot,
          atMove: p.atMove,
          ...(p.parked ? { parked: true as const } : {}),
          ...(p.twist ? { twist: p.twist } : {}),
        })
      );
    }
  }

  // 3c. AUF fumble: the leading run of top-layer turns of OLL / PLL, more quarter turns than its net needs
  const fumble = new Map<string, number>();
  const leadRun = new Map<string, number>();
  for (const u of units) {
    if (u.startMove === null || !cfop || !topFace || (u.group !== "oll" && u.group !== "pll")) continue;
    let k = 0;
    while (u.startMove + k <= u.endMove! && face(raw[u.startMove + k]) === topFace) k++;
    leadRun.set(u.id, k);
    if (u.broken || k < 2) continue;
    let net = 0;
    let count = 0;
    for (let j = 0; j < k; j++) {
      const q = quarter(raw[u.startMove + j]);
      net += q;
      count += Math.abs(q);
    }
    const needed = [0, 1, 2, 1][((net % 4) + 4) % 4];
    if (count <= needed) continue;
    const from = u.startMove;
    const to = u.startMove + k - 1;
    if (!free(from + 1, to)) continue;
    markAll(from + 1, to);
    const m = span("auf", u.id, from, to);
    fumble.set(u.id, m.ms);
    mistakes.push(m);
  }

  /** An algorithm finished after turns for nothing: at which of its turns they came. */
  const slipAt = (u: UnitFacts | null, a: number, b: number): Pick<Mistake, "slip"> => {
    const e = u ? B.get(u.id) : undefined;
    if (!u?.case?.done || !frame || (u.id !== "oll" && u.id !== "pll") || u.startMove === null || e === undefined || b > e) return {};
    const slip = slipInside(u.id, u.case.name, raw.slice(u.startMove, e + 1).map((_, i) => held(u.startMove! + i)), a - u.startMove, b - u.startMove);
    return slip ? { slip } : {};
  };

  // 3d. undone sequences: spans whose moves cancel completely, within one unit; M4: a top-layer turn and its return in the cross / F2L is searching (waiting) unless it was a misturn
  {
    const stack: { f: string; q: number; i: number }[] = [];
    const spans: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const f = face(raw[i]);
      const q = quarter(raw[i]);
      const top = stack[stack.length - 1];
      if (top && top.f === f && (top.q + q) % 4 === 0 && unitOfMove(top.i) === unitOfMove(i)) {
        stack.pop();
        while (spans.length && spans[spans.length - 1][0] >= top.i) spans.pop();
        spans.push([top.i, i]);
      } else stack.push({ f, q, i });
    }
    for (let [a, b] of spans) {
      const u = unitOfMove(b);
      if (u && (u.group === "cross" || u.group === "f2l") && topFace) {
        while (b > a + 1 && face(raw[a]) === topFace && face(raw[b]) === topFace && gap(b) >= TOP_MISTURN_MS) {
          a++;
          b--;
        }
        if (b === a + 1 && face(raw[a]) === topFace && gap(b) >= TOP_MISTURN_MS) continue;
      }
      if (b <= a) continue;
      if (!free(a + 1, b) || mark[a] === "all") continue;
      markAll(a + 1, b);
      if (!mark[a]) mark[a] = "turn";
      const turnPart = Math.min(gap(a), TURN_ALLOWANCE_MS);
      let top = !!topFace;
      for (let i = a; i <= b && top; i++) top = face(raw[i]) === topFace;
      mistakes.push({
        kind: "undo",
        unit: u?.id ?? "",
        fromMove: a,
        toMove: b,
        fromMs: t[a] - turnPart,
        toMs: t[b],
        ms: turnPart + t[b] - t[a],
        ...(top ? { top: true as const } : {}),
        ...slipAt(u, a, b),
      });
    }
  }
  mistakes.sort((x, y) => x.fromMs - y.fromMs || x.fromMove - y.fromMove);

  // 3e. AUF turns of OLL / PLL (and PLL's final AUF)
  if (cfop && topFace) {
    const pllEnd = B.get("pll");
    const aufEnd = B.get("auf");
    const ollEnd = B.get("oll");
    for (const u of units) {
      if (u.startMove === null || (u.group !== "oll" && u.group !== "pll")) continue;
      const s = u.startMove;
      const e = u.endMove!;
      const k = leadRun.get(u.id) ?? 0;
      const skip = u.id === "pll" && pllEnd !== undefined && ollEnd !== undefined && pllEnd <= ollEnd;
      const postTurns = u.id === "pll" && pllEnd !== undefined && aufEnd !== undefined && aufEnd > pllEnd ? aufEnd - Math.max(pllEnd, s - 1) : 0;
      if (skip) u.auf = { turns: 0, spanMs: 0, costMs: 0, post: { turns: u.rawMoves, spanMs: t[e] - t[s], costMs: 0 } };
      else if (k > 0 || postTurns > 0) {
        u.auf = { turns: k, spanMs: k > 0 && s + k <= e ? t[s + k] - t[s] : k > 0 ? t[e] - t[s] : 0, costMs: 0 };
        if (postTurns > 0) u.auf.post = { turns: postTurns, spanMs: t[e] - t[e - postTurns], costMs: 0 };
      }
    }
  }
  const aufSet = aufGaps(units);

  // 3f. regrips (gyroscope): the share of its gap each y rotation of the cross / F2L took
  const rotGap: number[] = Array(n).fill(0);
  const rotList: RotationItem[] = [];
  if (spans) {
    // a mistake's gap: none of it; an undo's first gap: its waiting (the turn is the undo's)
    const freeGap = (i: number) => (mark[i] === "all" || aufSet.has(i) ? 0 : mark[i] === "turn" ? Math.max(0, gap(i) - TURN_ALLOWANCE_MS) : gap(i));
    const ownedBy = (i: number) => {
      const u = unitOfMove(i);
      return u && (u.group === "cross" || u.group === "f2l") ? u : null;
    };
    for (const s of spans) {
      if (!isRegrip(s.move)) continue;
      // the gap it was recorded in (the move after it, RotationRecord.after) says whose it is — not
      // the time it ended: the gyro's clock and the moves' differ by up to MATCH_MS (review A8)
      const j = Number.isInteger(s.after) && s.after >= 0 && s.after < n ? s.after : t.findIndex((x) => x >= s.toMs);
      const u = j < 0 ? null : ownedBy(j);
      if (j < 0 || !u) continue;
      // only between the move before it and the move after (what overlapped a move was turning)
      const overlap = Math.min(s.toMs, t[j]) - Math.max(s.fromMs, j === 0 ? 0 : t[j - 1]);
      const ms = Math.max(0, Math.min(overlap, freeGap(j) - rotGap[j]));
      rotGap[j] += ms;
      rotList.push({ unit: u.id, move: s.move, fromMs: s.fromMs, toMs: s.toMs, ms, before: j === u.startMove, atMove: j });
    }
  }

  // 4. the partition
  const idle = Object.fromEntries(IDLE_CATEGORIES.map((c) => [c, 0])) as IdleBudget;
  const rotBy: Partial<Record<IdleCategory, number>> = {};
  let rotFromTurning = 0;
  if (spans) idle.rotation = 0;
  let turningMs = 0;
  let mistakesMs = 0;
  for (let i = 0; i < n; i++) {
    const g = gap(i);
    const turn = Math.min(g, TURN_ALLOWANCE_MS);
    const wait = g - turn;
    const u = unitOfMove(i);
    const first = !!u && i === u.startMove;
    const m = mark[i];
    const mTurn = m ? turn : 0;
    const mWait = m === "all" ? wait : 0;
    const isAuf = aufSet.has(i);
    mistakesMs += mTurn + mWait;
    const cat = isAuf ? "auf" : (categoryOf(method, u, first) as Exclude<IdleCategory, "rotation">);
    const r = rotGap[i];
    if (r > 0) {
      // a regrip in the gap: it first, the turn allowance from the rest (an undo's first gap: r ≤ wait, the turn stays the undo's); the unit's split below stays as without
      const turnR = Math.min(g - r, TURN_ALLOWANCE_MS);
      turningMs += turnR - mTurn;
      idle[cat] += g - r - turnR;
      idle.rotation! += r;
      rotBy[cat] = (rotBy[cat] ?? 0) + wait - (g - r - turnR);
      rotFromTurning += turn - turnR;
    } else {
      turningMs += turn - mTurn;
      idle[cat] += wait - mWait;
    }
    if (u) {
      u.totalMs += g;
      u.mistakeMs += mTurn + mWait;
      u.turnMs += turn - mTurn;
      if (first) u.gapMs = g;
      if (isAuf) u.aufMs += wait - mWait;
      else if (first) u.lookMs += wait - mWait;
      else u.pauseMs += wait - mWait;
    }
  }
  idle.other += Math.max(0, rec.timeMs - (n ? t[n - 1] : 0));

  // AUF cost: the waits of the AUF gaps before the algorithm (+ the unit's fumble); the final AUF's waits
  for (const u of units) {
    if (!u.auf || u.startMove === null) continue;
    const s = u.startMove;
    const e = u.endMove!;
    const waits = (from: number, to: number) => {
      let w = 0;
      for (let i = from; i <= to; i++) if (!mark[i] && aufSet.has(i)) w += Math.max(0, gap(i) - TURN_ALLOWANCE_MS);
      return w;
    };
    if (u.auf.turns > 0) u.auf.costMs = waits(s + 1, Math.min(s + u.auf.turns, e)) + (fumble.get(u.id) ?? 0);
    if (u.auf.post) {
      const p = u.auf.post;
      p.costMs = waits(p.turns === u.rawMoves ? s : e - p.turns + 1, e) + (p.turns === u.rawMoves ? (fumble.get(u.id) ?? 0) : 0);
    }
  }

  return {
    v: INSIGHTS_VERSION,
    id: rec.id,
    endedAt: rec.endedAt,
    timeMs: rec.timeMs,
    population: populationOf(rec, bs),
    isDNF: !!rec.isDNF,
    ...(rec.planMs !== undefined ? { planMs: rec.planMs } : {}),
    units,
    budget: { turningMs, mistakesMs, idle },
    mistakes,
    ...(spans ? { rotation: { by: rotBy, fromTurning: rotFromTurning, list: rotList } } : {}),
  };
}

export interface IdleSpan {
  /** The raw move that ended the wait. */
  move: number;
  unit: string | null;
  fromMs: number;
  /** The waiting part ends TURN_ALLOWANCE_MS before the move. */
  toMs: number;
  mistake: boolean;
  /** Before the unit's first move (a look). */
  first: boolean;
  /** A wait of an AUF (idle category "auf"). */
  auf: boolean;
}

/** Where nothing turned (every gap over TURN_ALLOWANCE_MS), and what it counts as — the hollow blocks of the timeline. */
export function idleSpans(rec: Pick<SolveRecord, "moves">, facts: SolveFacts): IdleSpan[] {
  const t = rec.moves.map((m) => m.relativeMs);
  const out: IdleSpan[] = [];
  const auf = aufGaps(facts.units);
  for (let i = 0; i < t.length; i++) {
    const from = i === 0 ? 0 : t[i - 1];
    const g = t[i] - from;
    if (g <= TURN_ALLOWANCE_MS) continue;
    const u = unitAt(facts.units, i);
    const mistake = facts.mistakes.some((m) => i > m.fromMove && i <= m.toMove);
    out.push({ move: i, unit: u?.id ?? null, fromMs: from, toMs: t[i] - TURN_ALLOWANCE_MS, mistake, first: !!u && u.startMove === i, auf: auf.has(i) });
  }
  return out;
}
