/**
 * The OLL, the PLL and the four pairs of a solve as executions: which
 * algorithm the turns were, when each turn came, and what went wrong.
 *
 * The algorithm is told by the turns themselves, not by what they did: a
 * U perm with R and U and one with M and U do the same to the cube, and are
 * two algorithms with two speeds.
 *
 * What was undone is found on the cube: where it is again as it was some
 * turns before, everything between was for nothing. An algorithm never comes
 * back to a state it has been in, whichever way it is written; so a wide turn,
 * a slice in two halves, a half turn in two quarters or a U inside the
 * algorithm is never called a mistake. The top turned before and after the
 * algorithm is looked at apart, by how far it had to go.
 *
 * Pure.
 */

import { type Face, type State, applyMove, applyMoves, parseAlg, solvedState, toFaceletString } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../../types/solve";
import { caseInfo } from "../coach/cases";
import { heldSlot } from "../f2lPatterns/held";
import { classifyLastLayer, reduceGroups, variants } from "../insights/algCompare";
import { heldAt } from "../insights/f2lFlow";
import { boundariesOf, computeFacts } from "../insights/facts";
import { crossDownFrame, crossFaceOf, heldLetter } from "../insights/held";
import type { PairSlot } from "../lookahead/turns";
import { solveCases } from "../solveCases";
import type { StageBoundary } from "../stageDetection/types";
import type { Execution, Fault } from "./types";

type Turn = { move: string; at: number };
export type ReportRecord = SolveRecord;

/** Less than this is a hook in the turning, not a mistake: the side sprang back, or was pulled a little too far. */
export const SLIP_MS = 150;
/** Taking back this many turns to where the algorithm began is a new beginning. */
const RESTART_TURNS = 4;
/** Turning the top once more in one go. */
const QUICK_U_MS = 110;

const quarters = (m: string) => (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1);
const Y: Record<string, string> = { F: "L", L: "B", B: "R", R: "F" };
/** The same turns seen after a y: what was F is L now. */
export const turnedBy = (moves: readonly string[], y: number): string[] => moves.map((m) => Array.from({ length: y }).reduce<string>((f) => Y[f] ?? f, m[0]) + m.slice(1));

/** The turns by axis, without the top turned at both ends (a U that ends beside a D as well). */
function groupKey(moves: readonly string[]): string {
  const gs = reduceGroups(moves).map((g) => ({ ...g.net }));
  const bare = (g: Record<string, number> | undefined) => !!g && Object.keys(g).every((f) => f === "U");
  while (bare(gs[0])) gs.shift();
  while (bare(gs.at(-1))) gs.pop();
  for (const g of [gs[0], gs.at(-1)]) if (g?.D) delete g.U;
  return gs.map((g) => Object.keys(g).sort().map((f) => f + g[f]).join("")).join(" ");
}
/** One key for the same turns from all four sides, and how often the cube has to be turned (y) to get from the turns to the key: more than one way for turns that look the same from two sides. */
export function keyOf(moves: readonly string[]): { key: string; ys: number[] } {
  const all = [0, 1, 2, 3].map((y) => groupKey(turnedBy(moves, y)));
  const key = all.reduce((a, b) => (b < a ? b : a));
  return { key, ys: [0, 1, 2, 3].filter((y) => all[y] === key) };
}

const NEEDED = [0, 1, 2, 1];
/** The top turned further than it had to be: the time of it, 0 for none worth telling. */
function topFault(turns: readonly Turn[]): number {
  if (turns.length < 2) return 0;
  const net = turns.reduce((n, t) => n + quarters(t.move), 0) % 4;
  const needed = NEEDED[net];
  const count = turns.reduce((n, t) => n + (t.move.endsWith("2") ? 2 : 1), 0);
  if (count <= needed) return 0;
  const ms = turns.at(-1)!.at - turns[0].at - Math.max(0, needed - 1) * QUICK_U_MS;
  return ms >= SLIP_MS ? ms : 0;
}

/** Stretches [from, to] of turns after which the cube was as before them, the widest first found. */
export function undoneIn(moves: readonly string[]): { from: number; to: number }[] {
  let s: State = solvedState();
  const seen = [toFaceletString(s)];
  for (const m of moves) seen.push(toFaceletString((s = applyMove(s, parseAlg(m)[0]))));
  const out: { from: number; to: number }[] = [];
  for (let i = 0; i < seen.length; i++) {
    const j = seen.lastIndexOf(seen[i]);
    if (j <= i) continue;
    out.push({ from: i, to: j - 1 });
    i = j - 1;
  }
  return out;
}

/** Whether one of the case's listed algorithms has this key. */
export function isListed(kind: string, name: string, key: string): boolean {
  return listedKeys(kind, name).some((x) => x.key === key);
}
const keysCache = new WeakMap<object, { alg: string; key: string; ys: number[] }[]>();
/** The case's algorithms in the order of the list, with their keys. */
export function listedKeys(kind: string, name: string): { alg: string; key: string; ys: number[] }[] {
  const vs = variants(kind, name);
  let hit = keysCache.get(vs);
  if (!hit) keysCache.set(vs, (hit = vs.map((v) => ({ alg: v.alg, ...keyOf(v.turns[0]) }))));
  return hit;
}

/** The quarter turns (y) between how the cube was held and the frame with the cross down; null: not known, or the cross was not down. */
function sideOf(record: ReportRecord, i: number, cross: Face): number | null {
  const held = heldAt(record, i);
  if (!held || held.face.D !== cross) return null;
  const frame = crossDownFrame(cross);
  // the letter the side in front has in the frame
  const front = (["F", "L", "B", "R"] as Face[]).findIndex((f) => frame.face[f] === held.face.F);
  return front < 0 ? null : front;
}

/** The OLL and the PLL of a solve. */
function lastLayer(record: ReportRecord, bs: readonly StageBoundary[], kind: "oll" | "pll"): Execution | null {
  const cross = crossFaceOf(bs);
  const end = bs.find((b) => b.stage === kind)?.moveIndex;
  const before = bs.find((b) => b.stage === (kind === "oll" ? "f2l-4" : "oll"));
  const c = solveCases(record, "CFOP", bs)[kind];
  if (!cross || end === undefined || !before || !c || c.name === "skip" || c.name === "other" || end <= before.moveIndex) return null;
  const frame = crossDownFrame(cross);
  const s = before.moveIndex + 1;
  const all: Turn[] = record.moves.map((m) => ({ move: heldLetter(frame, m.move), at: m.relativeMs }));
  let from = s;
  while (from <= end && all[from].move[0] === "U") from++;
  if (from > end) return null;
  let to = end;
  while (to > from && all[to].move[0] === "U") to--;
  const body = all.slice(from, to + 1);
  const faults: Fault[] = [];
  const begin = s > 0 ? all[s - 1].at : 0;
  const base = { solve: record.id, at: record.endedAt, solveMs: record.timeMs, kind, name: c.name, slot: null, seeMs: body[0].at - begin, top: all.slice(s, from).reduce((n, t) => n + (t.move.endsWith("2") ? 2 : 1), 0), side: sideOf(record, s, cross) };

  const auf = topFault(all.slice(s, from));
  if (auf) faults.push({ kind: "auf", ms: auf, from: s, to: from - 1 });
  if (kind === "pll") {
    const last = bs.find((b) => b.stage === "auf")?.moveIndex ?? end;
    const ms = topFault(all.slice(to + 1, last + 1));
    if (ms) faults.push({ kind: "lastTurn", ms, from: to + 1, to: last });
  }

  // what was undone, and what is left without it
  const loops = undoneIn(body.map((t) => t.move));
  const gone = new Set<number>();
  for (const l of loops) for (let i = l.from; i <= l.to; i++) gone.add(i);
  const rest = body.filter((_, i) => !gone.has(i));
  const { key } = keyOf(rest.map((t) => t.move));
  const done = { ...base, key, turns: body, undone: loops, from, to, turnMs: body.at(-1)!.at - body[0].at };

  // not one of the case's algorithms, and more than one step to the eye: what the turns were
  if (!isListed(kind, c.name, key)) {
    const states: State[] = [applyMoves(solvedState(), record.scramble)];
    for (const m of record.moves.slice(0, end + 1)) states.push(applyMove(states.at(-1)!, parseAlg(m.move)[0]));
    const x = { kind, caseName: c.name, setup: null, moves: record.moves.map((m) => m.move), held: (i: number) => all[i].move, state: (i: number) => states[i], frame, s, e: end, topFace: frame.face.U };
    const { issue, finalFirst } = classifyLastLayer(x);
    const turns = body.length;
    const ms = Math.max(0, all[finalFirst ?? to].at - body[0].at);
    const own = firstStep(kind, c.name, all.slice(s, end + 1).map((t) => t.move));
    if (own) return { ...done, whole: false, faults: [...faults, { kind: "wrongSide", ms, from, to: (finalFirst ?? to + 1) - 1 }] };
    if (issue.kind === "twoLook") return { ...done, whole: false, faults: [...faults, { kind: "twoSteps", ms: done.turnMs, from, to, did: issue.did }] };
    if (issue.kind === "misrecognition") return { ...done, whole: false, faults: [...faults, { kind: "wrongAlg", ms, from, to: (finalFirst ?? to + 1) - 1, did: issue.did }] };
    // it reached its end by a way the list does not have: an algorithm of one's own, unless it is far longer than any
    const longest = Math.max(12, ...variants(kind, c.name).map((v) => v.turns[0].length));
    if (issue.kind === "execution" && finalFirst !== null) return { ...done, whole: false, faults: [...faults, { kind: "broke", ms, from: issue.atMove, to: finalFirst - 1 }] };
    if (finalFirst !== null || rest.length > longest * 1.5) return { ...done, whole: false, faults: [...faults, { kind: "broke", ms: finalFirst !== null ? ms : done.turnMs / 2, from, to: s + turns }] };
  }
  for (const l of loops) {
    const ms = body[l.to].at - (l.from ? body[l.from - 1].at : body[0].at);
    if (ms < SLIP_MS) continue;
    const start = !body.slice(0, l.from).some((_, i) => !gone.has(i));
    const turns = body.slice(l.from, l.to + 1).filter((t) => t.move[0] !== "U").length;
    faults.push({ kind: start && turns >= RESTART_TURNS ? "restarted" : "undone", ms, from: from + l.from, to: from + l.to });
  }
  return { ...done, whole: !loops.some((l) => l.to - l.from >= 0 && body[l.to].at - (l.from ? body[l.from - 1].at : body[0].at) >= SLIP_MS), faults };
}

/** The turns begin with a whole algorithm of this very case: it was done from the wrong side. */
function firstStep(kind: "oll" | "pll", name: string, moves: readonly string[]): boolean {
  for (let n = 4; n < moves.length - 3; n++) if (isListed(kind, name, keyOf(moves.slice(0, n)).key)) return true;
  return false;
}

const ROUND: PairSlot[] = ["FR", "FL", "BL", "BR"];
/** The pairs. Their mistakes are those the facts of the solve know: which pair was meant only the whole F2L says. */
function pairs(record: ReportRecord, bs: readonly StageBoundary[]): Execution[] {
  const cross = crossFaceOf(bs);
  const facts = cross && computeFacts(record, bs);
  if (!cross || !facts) return [];
  const frame = crossDownFrame(cross);
  const t = record.moves;
  return facts.units.flatMap((u): Execution[] => {
    const c = u.case;
    if (u.group !== "f2l" || u.startMove === null || !c?.slot || c.name === "skip" || c.name === "other" || u.xcross) return [];
    const [from, to] = [u.startMove, u.endMove!];
    const turns = t.slice(from, to + 1).map((m) => ({ move: heldLetter(frame, m.move), at: m.relativeMs }));
    const held = heldAt(record, from);
    // Some standard ways into a slot (F2L 6, 33, 38) put the pair in twisted or take
    // a piece out on their way: a case done as listed, with no turn too many, has no
    // pair mistake (the same rule as in coach/rows).
    const asListed = c.done && u.moves <= (caseInfo("f2l", c.name)?.length ?? 0) + 1;
    const faults = facts.mistakes
      .filter((m) => m.unit === u.id && !m.top && m.ms >= SLIP_MS && (m.kind === "undo" || !asListed))
      .map((m): Fault => ({ kind: m.kind === "undo" ? "undone" : "pair", ms: Math.round(m.ms), from: m.fromMove, to: m.toMove }));
    // the slot at the front right, whichever it was
    const y = (4 - ROUND.indexOf(c.slot as PairSlot)) % 4;
    const gs = reduceGroups(turnedBy(turns.map((m) => m.move), y));
    return [
      {
        solve: record.id,
        at: record.endedAt,
        solveMs: record.timeMs,
        kind: "f2l",
        name: c.kind === "af2l" ? `${c.subgroup} ${c.name}` : c.name,
        slot: held && heldSlot(c.slot as PairSlot, frame, held),
        key: gs.map((g) => Object.keys(g.net).sort().map((f) => f + g.net[f]).join("")).join(" "),
        whole: faults.length === 0,
        seeMs: u.gapMs,
        top: 0,
        turnMs: turns.at(-1)!.at - turns[0].at,
        from,
        to,
        turns,
        undone: undoneIn(turns.map((m) => m.move)),
        side: sideOf(record, from, cross),
        faults,
      },
    ];
  });
}

/** `record`: read as it was held (services/solveTracks heldSolve), or how it was held is not known. `boundaries`: healed ones for an old record. */
export function executionsOf(record: ReportRecord, boundaries: readonly StageBoundary[] = boundariesOf(record)): Execution[] {
  if (record.method !== "CFOP" || record.isDNF || !record.moves.length) return [];
  const out: Execution[] = [];
  try {
    out.push(...pairs(record, boundaries));
    for (const kind of ["oll", "pll"] as const) {
      const x = lastLayer(record, boundaries, kind);
      if (x) out.push(x);
    }
  } catch {
    // one unreadable solve is no reason to stop
  }
  return out;
}
