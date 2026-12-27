/**
 * One solve's facts (insights/facts.ts) as a coach row. Read-only over the
 * facts. The parts are a partition: they add up to the solve's time, mistakes
 * apart, and whatever no unit owns ("stop": the last turn to the timer's stop,
 * with a spacebar or a mat) is a part of its own rather than hidden.
 *
 * Pure.
 */

import { type Face, applyMoves, invert, parseAlg, reframe, solvedState } from "@wodzik/cubecore/core";
import { inTwoSteps, statesOf } from "../algDrill/flow";
import { heldMove } from "../algDrill/hold";
import { compareAlg } from "../insights/algCompare";
import { heldSlot } from "../f2lPatterns/held";
import { heldAt } from "../insights/f2lFlow";
import { INSIDE_STOP_MS } from "../insights/gapTargets";
import type { PairSlot } from "../lookahead/turns";
import { frameForBottom } from "../trainerCatalog";
import { isSkip, usable } from "../insights/baselines";
import type { Mistake, SolveFacts, UnitFacts } from "../insights/types";
import type { SolveRecord } from "../../types/solve";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { readSolve, traceOf } from "../turnSpeed";
import { crossKey, readCross } from "../crossCoach/crossModel";
import { caseInfo } from "./cases";
import type { CoachRow, LastLayerRow, PairRow, PartTimes, Slip } from "./types";

type RowRecord = Pick<SolveRecord, "id" | "endedAt" | "timeMs" | "cfop" | "moves" | "startRotation" | "rotations"> & { planMs?: number; scramble?: string };

/**
 * Some standard F2L algorithms put the pair in twisted, or take a piece out
 * again, on their way (F2L 6, 33, 38, 40…); the pair-mistake detector takes
 * that for a mistake about every other time. Over hundreds of solves that
 * would be a "habit" the solver does not have. A pair that was done with one
 * of its case's algorithms and no more moves than that takes holds no pair
 * mistake: its time goes back to turning and waiting.
 */
function withoutFalseAlarms(f: SolveFacts, moves: RowRecord["moves"]): SolveFacts {
  const clean = new Set(
    f.units.filter((u) => u.group === "f2l" && u.pairMistake && u.case?.kind === "f2l" && u.case.done && u.moves <= (caseInfo("f2l", u.case.name)?.length ?? 0) + 1).map((u) => u.id)
  );
  if (!clean.size) return f;
  const back = new Map<string, { turn: number; wait: number }>();
  const mistakes = f.mistakes.filter((m) => {
    if (!clean.has(m.unit) || (m.kind !== "twisted" && m.kind !== "pairBroken" && m.kind !== "misslot")) return true;
    const b = back.get(m.unit) ?? { turn: 0, wait: 0 };
    for (let i = m.fromMove + 1; i <= m.toMove; i++) {
      const gap = moves[i].relativeMs - moves[i - 1].relativeMs;
      b.turn += Math.min(gap, TURN_ALLOWANCE_MS);
      b.wait += Math.max(0, gap - TURN_ALLOWANCE_MS);
    }
    back.set(m.unit, b);
    return false;
  });
  const units = f.units.map((u) => {
    if (!clean.has(u.id)) return u;
    const b = back.get(u.id) ?? { turn: 0, wait: 0 };
    const { pairMistake: _, ...rest } = u;
    return { ...rest, turnMs: u.turnMs + b.turn, pauseMs: u.pauseMs + b.wait, mistakeMs: Math.max(0, u.mistakeMs - b.turn - b.wait) };
  });
  return { ...f, units, mistakes };
}

/** The first turns of a pair, as raw quarter turns: a U2 and the turn after it. */
const START_TURNS = 2;
const SLIP: Record<Mistake["kind"], Slip["kind"]> = { undo: "undo", auf: "auf", broken: "alg", alg: "alg", misslot: "slot", twisted: "twist", pairBroken: "out" };

export function slipsOf(f: SolveFacts): Slip[] {
  return f.mistakes.flatMap((m): Slip[] => {
    const u = f.units.find((x) => x.id === m.unit);
    const stage = u?.group;
    if (!u || (stage !== "cross" && stage !== "f2l" && stage !== "oll" && stage !== "pll")) return [];
    const last = stage === "oll" || stage === "pll";
    // the top turned one way and back before an algorithm: undecided, not a broken algorithm
    const kind = m.kind === "undo" && m.top && last ? "auf" : SLIP[m.kind];
    const slip: Slip = { kind, stage, ms: m.ms };
    if (kind === "undo" && stage === "f2l" && u.startMove !== null && m.fromMove - u.startMove <= START_TURNS) slip.atStart = true;
    if (last && kind !== "auf") {
      const mixed = m.kind === "alg" && u.alg?.kind === "misrecognition" ? u.alg : null;
      const name = mixed?.was ?? u.case?.name;
      if (name && name !== "skip" && name !== "other") slip.case = name;
      if (mixed) slip.did = mixed.did;
    }
    return [slip];
  });
}

/**
 * What a slot is called in these rows, the same rule as in the F2L patterns:
 * as held where most pairs know it, and then the others are left out; else by
 * colours, as at the start of an F2L. "Front left" is two different things in
 * the two, so they are never one count.
 */
export function slotNames(rows: readonly CoachRow[]): { held: boolean; of: (p: PairRow) => PairRow["slot"] } {
  const ps = rows.flatMap((r) => r.pairs.filter((p) => p.slot));
  const held = ps.length > 0 && ps.filter((p) => p.held).length >= ps.length * 0.6;
  return { held, of: held ? (p) => p.held : (p) => p.slot };
}

/** Beside INSIDE_STOP_MS: a slow solver's own turns are no stops either. */
const STOP_TIMES = 2;
/** The longest stop inside each pair, against how fast the pairs of this solve were turned. */
function stopsInside(f2l: readonly UnitFacts[], moves: RowRecord["moves"]): number[] {
  const gaps = f2l.map((u) => (u.startMove === null || u.endMove === null ? [] : moves.slice(u.startMove + 1, u.endMove + 1).map((m, i) => m.relativeMs - moves[u.startMove! + i].relativeMs)));
  const all = gaps.flat().sort((a, b) => a - b);
  const least = Math.max(INSIDE_STOP_MS, (all[Math.floor(all.length / 2)] ?? 0) * STOP_TIMES);
  return gaps.map((g) => Math.max(0, ...g.filter((ms) => ms > least)));
}

/**
 * One algorithm or two: only where the turns can tell. A case counts as done
 * with its algorithm by what the turns did, and two others can happen to do
 * exactly the same: then the turns themselves are looked at.
 */
function stepsOf(u: UnitFacts, moves: RowRecord["moves"], down: Face | undefined): Pick<LastLayerRow, "steps"> {
  if (u.alg?.kind === "twoLook") return { steps: 2 };
  if (!u.case?.done || u.alg || !down || u.startMove === null || u.endMove === null) return {};
  const frame = frameForBottom(down);
  const kind = u.group as "oll" | "pll";
  const raw = moves.slice(u.startMove, u.endMove + 1).map((m) => ({ move: m.move, at: m.relativeMs }));
  const names = raw.map((m) => m.move);
  if (compareAlg(kind, u.case.name, names.map((m) => heldMove(m, frame)))?.full) return { steps: 1 };
  // the state they began from, as far as they changed it
  const start = applyMoves(solvedState(), invert(parseAlg(names.join(" "))));
  return inTwoSteps(kind, u.case.name, statesOf(start, names, frame), raw, frame) ? { steps: 2 } : {};
}

/** Where the edges of the cross are after the scramble. */
function crossFrom(scramble: string | undefined, down: Face | undefined): number | null {
  if (!scramble || !down) return null;
  try {
    const at = readCross(reframe(applyMoves(solvedState(), scramble), frameForBottom(down)));
    return at && crossKey(at);
  } catch {
    // a scramble that is no list of turns
    return null;
  }
}

/** Null: not a CFOP solve. */
export function rowOf(facts: SolveFacts, rec: RowRecord): CoachRow | null {
  if (!facts.population.startsWith("CFOP|") || facts.isDNF) return null;
  const f = withoutFalseAlarms(facts, rec.moves);
  const by = (group: string) => f.units.filter((u) => u.group === group);
  const sum = (us: readonly UnitFacts[], k: "lookMs" | "pauseMs" | "turnMs" | "aufMs" | "mistakeMs") => us.reduce((a, u) => a + u[k], 0);
  const cross = by("cross");
  const f2l = by("f2l");
  const oll = by("oll");
  const pll = by("pll");
  const parts: PartTimes = {
    cross: sum(cross, "lookMs") + sum(cross, "pauseMs") + sum(cross, "turnMs"),
    f2l_wait: sum(f2l, "lookMs") + sum(f2l, "pauseMs"),
    f2l_turn: sum(f2l, "turnMs"),
    oll_recog: sum(oll, "lookMs"),
    oll_exec: sum(oll, "turnMs") + sum(oll, "pauseMs"),
    pll_recog: sum(pll, "lookMs"),
    pll_exec: sum(pll, "turnMs") + sum(pll, "pauseMs"),
    auf: sum(f.units, "aufMs"),
    mistakes: sum(f.units, "mistakeMs"),
    stop: 0,
  };
  parts.stop = f.timeMs - Object.values(parts).reduce((a, b) => a + b, 0);

  const down = rec.cfop?.find((b) => b.stage === "cross")?.detail;
  const heldIn = (u: UnitFacts): PairRow["held"] => {
    const grip = down && u.case?.slot && u.endMove !== null ? heldAt(rec, u.endMove) : null;
    return grip && heldSlot(u.case!.slot as PairSlot, frameForBottom(down as Face), grip);
  };
  const stops = stopsInside(f2l, rec.moves);
  const pairs = f2l.map(
    (u, i): PairRow => ({
      slot: (u.case?.slot as PairRow["slot"]) ?? null,
      held: heldIn(u),
      case: u.case && u.case.name !== "skip" && u.case.name !== "other" ? `${u.case.kind}:${u.case.name}` : null,
      look: u.lookMs,
      pause: u.pauseMs,
      turn: u.turnMs,
      moves: u.moves,
      stop: Math.round(stops[i]),
      ok: usable(u) && !u.pairMistake && u.mistakeMs === 0,
    })
  );
  const last = (us: readonly UnitFacts[]): LastLayerRow => {
    const u = us[0];
    if (!u) return { case: null, look: 0, exec: 0, ok: false };
    const real = !!u.case && u.case.name !== "skip" && u.case.name !== "other";
    return { case: real ? u.case!.name : null, look: u.lookMs, exec: u.turnMs + u.pauseMs, ok: real && usable(u) && !isSkip(u) && u.mistakeMs === 0, ...(real && stepsOf(u, rec.moves, down as Face | undefined)) };
  };
  const wrong = { undo: 0, pair: 0, alg: 0, auf: 0 };
  for (const m of f.mistakes) wrong[m.kind === "undo" ? "undo" : m.kind === "auf" ? "auf" : m.kind === "alg" || m.kind === "broken" ? "alg" : "pair"] += m.ms;

  const turns = rec.cfop && rec.startRotation !== undefined ? traceOf(readSolve({ ...rec, cfop: rec.cfop, method: "CFOP", isDNF: false })) : [];
  const c = cross[0];
  const from = crossFrom(rec.scramble, down as Face | undefined);
  return {
    id: f.id,
    at: f.endedAt,
    ms: f.timeMs,
    pop: f.population,
    parts,
    face: rec.cfop?.find((b) => b.stage === "cross")?.detail ?? null,
    cross: { moves: c?.moves ?? 0, pause: (c?.pauseMs ?? 0) + (c?.lookMs ?? 0), ok: !!c && usable(c) && c.mistakeMs === 0, ...(from !== null && { from }) },
    pairs,
    oll: last(oll),
    pll: last(pll),
    wrong,
    wrongIn: { cross: sum(cross, "mistakeMs"), f2l: sum(f2l, "mistakeMs"), oll: sum(oll, "mistakeMs"), pll: sum(pll, "mistakeMs") },
    slips: slipsOf(f),
    lastAuf: Math.min(parts.auf, pll[0]?.auf?.post?.costMs ?? 0),
    rotation: f.rotation ? { ms: f.rotation.list.reduce((a, r) => a + r.ms, 0), n: f.rotation.list.length } : null,
    ...(turns.length && { turns }),
    planMs: typeof rec.planMs === "number" && rec.planMs > 0 ? rec.planMs : null,
  };
}

/**
 * The solves the coach looks at: the kind (population) most of the newest 100
 * were, whole solves only. A single solve on another timer does not hide the
 * history. Newest first.
 */
export function mainRows(rows: readonly CoachRow[]): CoachRow[] {
  const all = rows.filter((r) => r.pop.startsWith("CFOP|0|")).sort((a, b) => b.at - a.at);
  const count = new Map<string, number>();
  for (const r of all.slice(0, 100)) count.set(r.pop, (count.get(r.pop) ?? 0) + 1);
  const pop = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  return all.filter((r) => r.pop === pop);
}
