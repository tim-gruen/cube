/**
 * The takeaway: after a solve, what cost the most and what to do next time,
 * as two sentences that can be read at a glance (docs/coach/02-design.md).
 *
 * Why not the verdict (verdict.ts): it compares a solve with the user's own
 * usual, so a cost that is there in EVERY solve (for this user the waits in
 * F2L) is never mentioned. The takeaway asks another question: where did
 * the most seconds go that a solver at the next level would not have spent?
 * So waits are measured against gapTargets.ts, mistakes count in full, and
 * only what depends on the case or the scramble (turning an algorithm, the
 * number of turns) is measured against the user's own history. An OLL / PLL
 * is only ever compared with the same case: a long algorithm is not a slow
 * one.
 *
 * The level is the user's goal, and someone two or three seconds from it is
 * over its marks in every solve. The goal stays; the choice of what to say
 * makes the difference: half of what a topic costs in every recent solve does
 * not count when topics are ranked, so an unusual loss comes before the
 * habit; a solve clearly faster than usual says that first; and a wait
 * shorter than usual says by how much.
 *
 * `costsOf` reads facts only, so it runs on any earlier solve too (what each
 * topic usually costs). `takeawayOf` writes the texts. Advice follows the evidence in the solve:
 * f2lFlow's causes, the time taken to plan, the case. Below MIN_COST_MS
 * nothing is worth changing and it says so instead of inventing a tip: no
 * wait and no slip, which is all that was looked for (pairs turned slowly
 * are not measured here).
 *
 * Pure.
 */

import { applyMoves, isSolved } from "@wodzik/cubecore/core";
import { cueFor, NOW } from "../practice/howTo";
import { turnsOf } from "../lookahead/turns";
import { type CaseKind, caseTitle } from "../solveCases";
import type { SolveRecord } from "../../types/solve";
import type { StageBoundary } from "../stageDetection/types";
import { startStateOf } from "../stageDetection/methodTracker";
import { groupOf, median, skipAuf, skipOf, usable } from "./baselines";
import { boundariesOf } from "./facts";
import { f2lFlow, gapBefore, pairUnits, type PairFlow } from "./f2lFlow";
import { CROSS_GAP_MS, GAP_TARGETS } from "./gapTargets";
import { type Level, autoLevel } from "./levels";
import { placeWords, slipWords } from "./slipWords";
import { BAD_MADS, type Baselines, caseUsual, MIN_CASE_SAMPLES, MIN_SAMPLES, type Mistake, type SolveFacts, TURN_ALLOWANCE_MS, type UnitFacts } from "./types";

/** Nothing under this is worth a sentence. */
export const MIN_COST_MS = 500;
/** More turns than usual in F2L from which the count is the point. */
const MIN_EXTRA_MOVES = 6;
/** A solve this much faster than usual was a good one, whatever is left to gain. */
const GOOD_SOLVE_MS = 500;
/** This much less of a wait than usual is worth saying. */
const LESS_WAIT_MS = 300;
/** What a topic usually costs is taken from this many solves before. */
const HABIT_WINDOW = 20;
const WAITS: readonly CostId[] = ["cross_wait", "first_pair", "pair_gap", "oll_look", "pll_look"];
/** A plan shorter than this left inspection time unused. */
const SHORT_PLAN_MS = 8000;
/** Two quarters this close (with turnsOf) are one half turn, as the moments of a solve count them. */
const HALF_TURN_BEAT_MS = 200;

export type CostId =
  | "mistake"
  | "cross_wait"
  | "first_pair"
  | "pair_gap"
  | "pair_stop"
  | "oll_look"
  | "pll_look"
  | "oll_stop"
  | "pll_stop"
  | "oll_turn"
  | "pll_turn"
  | "final_auf"
  | "cross_moves"
  | "f2l_moves";

export interface Cost {
  id: CostId;
  ms: number;
  /** The unit it is about: the worst one if several. */
  unit: string;
  mistake?: Mistake;
}

const unitOf = (f: SolveFacts, id: string) => f.units.find((u) => u.id === id);
const realCase = (u: UnitFacts | undefined) => (u?.case && u.case.name !== "skip" && u.case.name !== "other" ? u.case : null);

/** The user's own numbers for the unit's case. */
const ownCase = (u: UnitFacts | undefined, b: Baselines | null) => (realCase(u) ? b?.cases[`${realCase(u)!.kind}:${realCase(u)!.name}`] : undefined);

/** The time before an OLL / PLL algorithm, the top-layer turn and the second look after it included. */
const lookBefore = (u: UnitFacts) => gapBefore(u) + Math.max(0, u.aufMs - (u.auf?.post?.costMs ?? 0));

/** What the solve spent that it need not have, largest first. Only costs over zero. */
export function costsOf(f: SolveFacts, b: Baselines | null, level: Level): Cost[] {
  const T = GAP_TARGETS[level];
  const out: Cost[] = [];
  const add = (id: CostId, ms: number, unit: string, extra: Partial<Cost> = {}) => {
    if (ms > 0) out.push({ id, ms: Math.round(ms), unit, ...extra });
  };
  const usual = !!b && b.n >= MIN_SAMPLES;

  // one mistake, the worst: two small slips are not one thing to change
  const worst = [...f.mistakes].sort((x, y) => y.ms - x.ms)[0];
  if (worst) {
    const u = unitOf(f, worst.unit);
    const base = usual && u ? b!.units[u.id]?.totalMs : undefined;
    // a whole algorithm fell apart: what it cost is what it took beyond the usual one
    add("mistake", worst.kind === "broken" && base && base.n >= MIN_SAMPLES ? u!.totalMs - base.median : worst.ms, worst.unit, { mistake: worst });
  }

  const cross = unitOf(f, "cross");
  if (cross && cross.startMove !== null) {
    // facts count what is over the turn allowance; a cross gap is free up to CROSS_GAP_MS
    add("cross_wait", cross.pauseMs - (CROSS_GAP_MS - TURN_ALLOWANCE_MS), "cross");
    const base = b?.groups.cross;
    if (usual && base && base.totalMs.n >= MIN_SAMPLES && !cross.xcross && cross.moves - base.moves.median >= 3)
      add("cross_moves", cross.turnMs - base.turnMs.median, "cross");
  }

  const pairs = pairUnits(f);
  const waits = pairs.map((u, k) => ({ u, over: gapBefore(u) - (k === 0 ? T.first : T.pair) }));
  if (waits[0]) add("first_pair", waits[0].over, waits[0].u.id);
  const later = waits.slice(1).filter((w) => w.over > 0).sort((x, y) => y.over - x.over);
  if (later.length) add("pair_gap", later.reduce((a, w) => a + w.over, 0), later[0].u.id);
  const stops = [...pairs].sort((x, y) => y.pauseMs - x.pauseMs);
  if (stops[0]) add("pair_stop", stops[0].pauseMs, stops[0].id);
  const f2l = groupOf(f, "f2l");
  const f2lBase = b?.groups.f2l;
  if (usual && f2l.ok && f2lBase && f2lBase.moves.n >= MIN_SAMPLES && f2l.moves - f2lBase.moves.median >= MIN_EXTRA_MOVES)
    add("f2l_moves", f2l.turnMs - f2lBase.turnMs.median, [...pairs].sort((x, y) => y.moves - x.moves)[0].id);

  for (const id of ["oll", "pll"] as const) {
    const u = unitOf(f, id);
    if (!u || !usable(u)) continue;
    add(`${id}_look`, lookBefore(u) - T[id], id);
    // a stop inside the algorithm needs no history to be one
    add(`${id}_stop`, u.pauseMs, id);
    const own = ownCase(u, b);
    if (own && own.total.n >= MIN_CASE_SAMPLES) {
      const over = u.totalMs - u.lookMs - u.mistakeMs - (own.total.median - own.look.median);
      // mostly one stop: that says it better
      if (over >= BAD_MADS * own.total.mad && u.pauseMs < over / 2) add(`${id}_turn`, over, id);
    }
  }
  const pll = unitOf(f, "pll");
  if (pll?.auf?.post && !skipAuf(pll)) add("final_auf", pll.auf.post.costMs, "pll");
  return out.sort((x, y) => y.ms - x.ms);
}

export interface Takeaway {
  /** "clean": nothing cost MIN_COST_MS. */
  id: CostId | "clean";
  /** What it cost (0: clean). */
  ms: number;
  /** One sentence: what cost the most. */
  what: string;
  /** One sentence: what to do next time; null when there is nothing to change. */
  next: string | null;
  unit: string | null;
  /** The gap to put its length on (the solve line), and the moment to replay. */
  span: { fromMs: number; toMs: number; fromMove: number; toMove: number; wait: boolean } | null;
  best: boolean;
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const ORDINAL = ["", "first", "second", "third", "last"];
/** "the second pair". */
export const pairWord = (unit: string) => `the ${ORDINAL[Number(unit.slice(-1))] ?? "next"} pair`;

/** "OLL 24", "the V perm"; without a known case "the OLL". */
export function caseWord(u: UnitFacts | undefined): string {
  const c = realCase(u);
  if (!c) return u?.group === "pll" ? "the PLL" : "the OLL";
  return c.kind === "pll" ? `the ${c.name} perm` : caseTitle({ kind: c.kind as CaseKind, name: c.name });
}

type Rec = Pick<SolveRecord, "moves" | "scramble" | "method" | "cfop" | "roux" | "lbl" | "startRotation" | "rotations">;

/** What to do about the gap before a pair, from what the solve shows about it. */
export function pairAdvice(p: PairFlow | undefined): string {
  const has = <K extends PairFlow["causes"][number]["kind"]>(k: K) => p?.causes.find((c) => c.kind === k) as Extract<PairFlow["causes"][number], { kind: K }> | undefined;
  if (p?.first) {
    if (has("rotation")) return `You turned the whole cube there. ${NOW.stillFirst}`;
    return cueFor({ id: "first-pair" });
  }
  const rot = has("rotation");
  if (rot) return `Turning the whole cube took ${s1(rot.ms)} of it. ${cueFor({ id: "rotations" })}`;
  const back = has("back");
  const piece = (x: "corner" | "edge" | "both") => (x === "both" ? "Both pieces were" : `Its ${x} was`);
  if (back) return `${piece(back.piece)} in the ${back.where} slot, out of sight. ${NOW.backSlots}`;
  const stuck = has("stuck");
  if (stuck) return `${piece(stuck.piece)} still in a slot. ${cueFor({ id: "stuck-piece" })}`;
  if (has("last")) return `Only one pair was left. ${cueFor({ id: "late-pair", pair: 4 })}`;
  if (!p?.slot) return cueFor({ id: "f2l-pauses" });
  return `Both pieces were on top. ${cueFor({ id: "f2l-pauses" })}`;
}

function mistakeText(f: SolveFacts, m: Mistake, ms: number, nameOf: (i: number) => string): { what: string; next: string } {
  const u = unitOf(f, m.unit);
  const name = caseWord(u);
  const cost = s1(ms);
  const again = repeatNow(u);
  const where = u?.group === "cross" ? "the cross" : u?.group === "f2l" ? pairWord(u.id) : name;
  switch (m.kind) {
    case "alg":
    case "broken": {
      const a = u?.alg;
      if (a?.kind === "misrecognition") {
        const did = a.did === u?.case?.name ? name : u?.group === "pll" ? `the ${a.did} perm` : caseTitle({ kind: "oll", name: a.did });
        return { what: `You did ${did}, but the case was ${name}. That cost ${cost}.`, next: u?.case ? cueFor({ id: "misread", kind: u.group === "pll" ? "pll" : "oll", name: u.case.name, did: a.did }) : again };
      }
      if (a?.kind === "wrongSide")
        return { what: `You did ${name} from the wrong side: the top was not turned into place before it. That cost ${cost}.`, next: cueFor({ id: "auf-before" }) };
      if (a?.kind === "execution" && a.slip) {
        const where = placeWords(a.slip);
        return { what: `${name[0].toUpperCase()}${name.slice(1)} went wrong and cost ${cost}: ${slipWords(a.slip, where)}.`, next: again };
      }
      if (a?.kind === "execution")
        return { what: `A slip in ${name} cost ${cost}: turn ${a.step} was ${a.played}, not ${a.expected}.`, next: again };
      return { what: `${name[0].toUpperCase()}${name.slice(1)} went wrong and cost ${cost}.`, next: again };
    }
    case "misslot":
      return { what: `A pair went into the wrong slot. That cost ${cost}.`, next: cueFor({ id: "wrong-slot" }) };
    case "twisted":
      return { what: `A pair went in the wrong way round. That cost ${cost}.`, next: cueFor({ id: "wrong-way-round" }) };
    case "pairBroken":
      return { what: `You took a finished pair out again. That cost ${cost}.`, next: cueFor({ id: "pair-broken" }) };
    case "auf":
      return { what: `You turned the top back and forth before ${name}. That cost ${cost}.`, next: cueFor({ id: "auf-before" }) };
    default:
      return m.top
        ? { what: `You turned the top one way and back in ${where}. That cost ${cost}.`, next: cueFor({ id: u?.group === "f2l" ? "undo-start" : "auf-before" }) }
        : { what: `You started with ${nameOf(m.fromMove)} in ${where} and took it back. That cost ${cost}.`, next: u?.group === "cross" ? cueFor({ id: "cross-undo" }) : u?.group === "f2l" ? cueFor({ id: u.startMove !== null && m.fromMove - u.startMove > 2 ? "undo-inside" : "undo-start" }) : again };
  }
}

/** "Do the T perm three times slowly before the next solve." */
function repeatNow(u: UnitFacts | undefined): string {
  const c = realCase(u);
  return c && (c.kind === "oll" || c.kind === "pll" || c.kind === "f2l") ? NOW.repeat(c.kind, c.name) : NOW.repeat(undefined, c ? caseTitle({ kind: c.kind as CaseKind, name: c.name }) : caseWord(u));
}

export interface TakeawayInput {
  rec: Rec;
  facts: SolveFacts;
  baselines: Baselines | null;
  /** The sub-X band aimed at; default: from the usual solve (this one, without a history). */
  level?: Level;
  /** Earlier solves' facts, any order: what each topic usually costs. */
  earlier?: readonly SolveFacts[];
  boundaries?: readonly StageBoundary[];
  /** A raw move's name as the user held the cube. */
  nameOf?: (rawIndex: number) => string;
  /** Speak about this topic, whatever cost more (a focus set is about one thing). */
  about?: readonly CostId[];
}

/** The level a solve is measured against without a choice of the user's. */
export const levelFor = (f: SolveFacts, b: Baselines | null): Level => autoLevel(b && b.n >= MIN_SAMPLES ? b.total.median : f.timeMs);

/** Turns never arrived from the cube: the recorded ones do not solve it. */
export const turnsMissing = (rec: Pick<SolveRecord, "moves" | "scramble">): boolean => !isSolved(applyMoves(startStateOf(rec.scramble), rec.moves.map((m) => m.move).join(" ")));

export function takeawayOf({ rec, facts: f, baselines: b, level = levelFor(f, b), earlier = [], boundaries = boundariesOf(rec), nameOf = (i) => rec.moves[i]?.move ?? "", about }: TakeawayInput): Takeaway | null {
  if (rec.method !== "CFOP" || !f.units.some((u) => u.startMove !== null)) return null;
  const t: number[] = rec.moves.map((m) => m.relativeMs);
  // turns that never arrived from the cube: whatever would be said about the solve is not what happened
  if (turnsMissing(rec))
    return { id: "clean", ms: 0, what: "Some turns are missing from this solve, so there is nothing to say about it.", next: null, unit: null, span: null, best: false };
  const all = costsOf(f, b, level);
  const before = earlier
    .filter((e) => e.endedAt < f.endedAt && e.population === f.population && !e.isDNF)
    .sort((x, y) => y.endedAt - x.endedAt)
    .slice(0, HABIT_WINDOW)
    .map((e) => new Map(costsOf(e, b, level).map((c) => [c.id, c.ms])));
  /** What this topic costs in the middle one of the solves before; 0 without a history. */
  const habit = (id: CostId) => (before.length >= MIN_SAMPLES ? median(before.map((m) => m.get(id) ?? 0)) : 0);
  const news = (c: Cost) => (c.id === "mistake" ? c.ms : c.ms - habit(c.id) / 2);
  const cost = about ? all.find((c) => about.includes(c.id)) : all.filter((c) => c.ms >= MIN_COST_MS).sort((x, y) => news(y) - news(x))[0];
  const best = !!b && b.n >= MIN_SAMPLES && b.bestTimeMs !== null && f.timeMs < b.bestTimeMs;
  const gapSpan = (i: number, wait = true) => ({ fromMs: i > 0 ? t[i - 1] : 0, toMs: t[i], fromMove: Math.max(0, i - 1), toMove: i, wait });

  const usual = b && b.n >= MIN_SAMPLES ? b.total.median : null;
  if (!cost) {
    const skip = skipOf(f);
    const d = usual === null ? 0 : usual - f.timeMs;
    const what = best
      ? `Your best so far, by ${((b!.bestTimeMs! - f.timeMs) / 1000).toFixed(2)} s${skip ? `, with ${skip}` : ""}.`
      : `No long wait and no slip${skip ? `, and you had ${skip}` : ""}.`;
    return { id: "clean", ms: 0, what, next: best ? "No long wait and no slip. Solve the next one the same way." : d >= 300 ? `${s1(d)} faster than usual. Solve the next one the same way.` : null, unit: null, span: null, best };
  }

  const flow = f2lFlow(rec, f, boundaries);
  const p = flow.find((x) => x.unit === cost.unit);
  const u = unitOf(f, cost.unit);
  let what = "";
  let next: string | null = null;
  let span: Takeaway["span"] = u && u.startMove !== null ? gapSpan(u.startMove) : null;

  switch (cost.id) {
    case "mistake": {
      const m = cost.mistake!;
      ({ what, next } = mistakeText(f, m, cost.ms, nameOf));
      const at = m.atMove ?? m.fromMove;
      span = { fromMs: m.kind === "undo" ? m.fromMs : (t[at] ?? m.fromMs), toMs: m.toMs, fromMove: at, toMove: m.toMove, wait: false };
      break;
    }
    case "cross_wait": {
      let at = u!.startMove! + 1;
      const gaps: number[] = [];
      for (let i = u!.startMove! + 1; i <= u!.endMove!; i++) {
        const g = t[i] - t[i - 1];
        if (g > CROSS_GAP_MS) gaps.push(g);
        if (g > t[at] - t[at - 1]) at = i;
      }
      // a half turn is one
      const turns = turnsOf(rec.moves.slice(u!.startMove!, at), HALF_TURN_BEAT_MS).length;
      // nobody plans in the middle of one
      const half = gaps.length === 1 && rec.moves[at].move === rec.moves[at - 1].move;
      what =
        gaps.length > 1
          ? `You stopped ${gaps.length === 2 ? "twice" : `${gaps.length} times`} inside the cross, for ${s1(gaps.reduce((a, g) => a + g, 0))}.`
          : half
            ? `A half turn in the cross got stuck halfway for ${s1(t[at] - t[at - 1])}.`
            : `You stopped for ${s1(t[at] - t[at - 1])} in the cross, at turn ${turns + 1}.`;
      next = half
        ? NOW.halfway
        : f.planMs !== undefined && f.planMs < SHORT_PLAN_MS
          ? `You planned for about ${Math.max(1, Math.round(f.planMs / 1000))} s. ${cueFor({ id: "plan-longer" })}`
          : cueFor({ id: "cross-stops" });
      span = gapSpan(at);
      break;
    }
    case "first_pair":
      what = `You waited ${s1(p?.gapMs ?? gapBefore(u!))} between the cross and ${pairWord(cost.unit)}.`;
      next = pairAdvice(p);
      break;
    case "pair_gap": {
      const later = flow.filter((x) => !x.first);
      const long = later.filter((x) => x.gapMs > GAP_TARGETS[level].pair + 100);
      const gap = p?.gapMs ?? gapBefore(u!);
      what =
        long.length > 1
          ? `You waited ${s1(long.reduce((a, x) => a + x.gapMs, 0))} before ${long.length === 2 ? "two" : "three"} pairs, longest before ${pairWord(cost.unit)}.`
          : `You waited ${s1(gap)} before ${pairWord(cost.unit)}.`;
      next = pairAdvice(p);
      break;
    }
    case "pair_stop": {
      const stop = p?.stop;
      const c = realCase(u);
      what = `You stopped for ${s1(stop?.ms ?? cost.ms)} in the middle of ${pairWord(cost.unit)}.`;
      next = stop?.secondLook
        ? `You turned the top, then looked again. ${cueFor({ id: "pair-stop" })}`
        : c
          ? repeatNow(u)
          : cueFor({ id: "undo-inside" });
      if (stop) span = gapSpan(stop.move);
      break;
    }
    case "oll_look":
      what = `You waited ${s1(lookBefore(u!))} before ${caseWord(u)}.`;
      next = u!.aufMs > 300 ? `You turned the top and looked again. ${cueFor({ id: "auf-before" })}` : cueFor({ id: "oll-before" });
      break;
    case "pll_look":
      what = `You waited ${s1(lookBefore(u!))} before ${caseWord(u)}.`;
      next = u!.aufMs > 300 ? `You turned the top and looked again. ${cueFor({ id: "auf-before" })}` : cueFor({ id: "pll-see" });
      break;
    case "oll_stop":
    case "pll_stop": {
      // the longest gap inside the algorithm: not the top-layer turns before it, nor the last turn after
      const inMistake = (i: number) => f.mistakes.some((m) => i > m.fromMove && i <= m.toMove);
      let at = u!.startMove! + (u!.auf?.turns ?? 0) + 1;
      for (let i = at; i <= u!.endMove! - (u!.auf?.post?.turns ?? 0); i++) if (!inMistake(i) && (inMistake(at) || t[i] - t[i - 1] > t[at] - t[at - 1])) at = i;
      what = `You stopped for ${s1(t[at] - t[at - 1])} in the middle of ${caseWord(u)}.`;
      next = repeatNow(u);
      span = gapSpan(at);
      break;
    }
    case "oll_turn":
    case "pll_turn":
      what = `${caseWord(u)[0].toUpperCase()}${caseWord(u).slice(1)} took ${s1(cost.ms)} longer to turn than ${caseUsual(ownCase(u, b)!.total.n) ? "it usually takes you" : `the last ${ownCase(u, b)!.total.n} times`}.`;
      next = u!.pauseMs > 300 ? `You stopped in the middle of it. ${repeatNow(u)}` : repeatNow(u);
      span = null;
      break;
    case "final_auf": {
      const post = u!.auf!.post!.turns;
      what = `You waited ${s1(u!.auf!.post!.costMs + TURN_ALLOWANCE_MS)} before the last turn.`;
      next = cueFor({ id: "auf-last" });
      span = gapSpan(u!.endMove! - post + 1);
      break;
    }
    case "cross_moves":
      what = `The cross took ${u!.moves} turns, ${Math.round(u!.moves - b!.groups.cross.moves.median)} more than usual.`;
      next = "Open the analysis to see the shortest cross for this scramble.";
      span = null;
      break;
    case "f2l_moves":
      what = `F2L took ${groupOf(f, "f2l").moves} turns, ${Math.round(groupOf(f, "f2l").moves - b!.groups.f2l.moves.median)} more than usual, about ${s1(cost.ms)}.`;
      next = `Most of them went into ${pairWord(cost.unit)} (${u!.moves} turns). The analysis shows a shorter way.`;
      span = null;
      break;
  }

  const less = habit(cost.id) - cost.ms;
  if (WAITS.includes(cost.id) && less >= LESS_WAIT_MS) next = `That is ${s1(less)} less than usual. ${next ?? ""}`.trim();
  const faster = usual === null ? 0 : usual - f.timeMs;
  if (!about && (best || (faster >= GOOD_SOLVE_MS && cost.id !== "mistake"))) {
    next = `${what} ${next ?? ""}`.trim();
    what = best ? `Your best so far, by ${((b!.bestTimeMs! - f.timeMs) / 1000).toFixed(2)} s.` : `${s1(faster)} faster than usual.`;
  }
  return { id: cost.id, ms: cost.ms, what, next, unit: cost.unit, span, best };
}
