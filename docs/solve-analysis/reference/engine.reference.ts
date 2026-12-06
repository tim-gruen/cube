/**
 * Reference implementation of the solve-insight engine described in
 * docs/solve-analysis/03-spec.md (sections 3–4). Written to produce ground
 * truth for the unit tests; the app implementation may be structured
 * differently but must produce the same numbers and strings.
 *
 * Not part of the app: outside `src`, so neither the type-check nor `bun test`
 * picks it up. Records are typed `any` on purpose.
 *
 * v2 (05-spec-addendum-mistakes.md): F2L pair mistakes, the OLL / PLL
 * algorithm classifier, undone sequences with the top-layer search rule
 * (M4), held move letters (M3) and the AUF category. The marking, the
 * partition and every verdict text are written here again (ported from the
 * addendum's prototype, scratchpad v3/facts3.ts); the three pure detectors —
 * slot contents and pair mistakes, the algorithm comparison and classifier,
 * held letters — are imported from src (like solveCases), and are checked
 * by the addendum's hand-checked values and the synthetic records instead.
 *
 * Run (cwd = the worktree root):
 *   bun docs/solve-analysis/reference/engine.reference.ts <export.json> [outDir] [-v]
 * With outDir it writes solves.json (solves 1, 2, 4, 7, 9, 13, 16), facts.json and expected.json.
 */
import "../../../src/testSetup.ts";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { parseAlg, applyMove, applyMoves, solvedState, view, checks } from "@wodzik/cubecore/core";
import { heldLetter, crossDownFrame } from "../../../src/logic/insights/held.ts";
import { detectPairMistakes } from "../../../src/logic/insights/pairMistakes.ts";
import { classifyLastLayer } from "../../../src/logic/insights/algCompare.ts";
import { solveCases, caseTitle, isRealCase } from "../../../src/logic/solveCases.ts";
import { drillCase } from "../../../src/logic/caseStats.ts";
import { computeStageTimings } from "../../../src/logic/stageDetection/stageTiming.ts";
import { detectorForMethod } from "../../../src/logic/stageDetection/methodRegistry.ts";
import { stageGroupLabel } from "../../../src/components/stageGroups.ts";

// ───────────────────────── constants ─────────────────────────
export const INSIGHTS_VERSION = 2;
export const TURN_ALLOWANCE_MS = 300;
export const BASELINE_WINDOW = 50;
export const CASE_WINDOW = 20;
export const MIN_SAMPLES = 5;
export const PROVISIONAL_BELOW = 12;
export const MIN_CASE_SAMPLES = 3;
export const MIN_LOSS_MS = 500;
export const BAD_MADS = 2;
export const GOOD_MADS = 1;
export const MIN_UNDO_MS = 500;
export const MIN_AUF_MS = 400;
export const BROKEN_EXTRA_MOVES = 6;
export const BROKEN_MIN_MS = 5000;
export const SITTING_GAP_MS = 30 * 60 * 1000;
export const FOCUS_AFTER = 3;
export const STREAK_LOOKBACK = 10;
export const STAGE_FLOOR_MS: Record<string, number> = { cross: 250, f2l: 600, oll: 250, pll: 250 };
export const TURN_FLOOR_MS: Record<string, number> = { f2l: 800 };
export const DEFAULT_FLOOR_MS = 300;
export const MOVES_NOTICE: Record<string, number> = { cross: 3, f2l: 4, oll: 3, pll: 3 };
export const TOP_MISTURN_MS = 250;
export const MIN_PAIR_MS = 500;
export const MIN_ALG_MS = 500;
export const STAGE_EXPLAINED_SHARE = 0.5;

type Rec = any;
export type IdleCategory = "other" | "cross_pause" | "f2l_between" | "f2l_inside" | "oll_recog" | "pll_recog" | "auf" | "ll_inside" | "step_look" | "step_inside";
export const IDLE_CATEGORIES: IdleCategory[] = ["other", "cross_pause", "f2l_between", "f2l_inside", "oll_recog", "pll_recog", "auf", "ll_inside", "step_look", "step_inside"];

export interface UnitFacts {
  id: string;
  group: string;
  reached: boolean;
  startMove: number | null;
  endMove: number | null;
  rawMoves: number;
  moves: number;
  totalMs: number;
  gapMs: number;
  lookMs: number;
  pauseMs: number;
  turnMs: number;
  mistakeMs: number;
  aufMs: number;
  auf?: { turns: number; spanMs: number; costMs: number; post?: { turns: number; spanMs: number; costMs: number } };
  case?: { kind: string; name: string; slot?: string; subgroup?: string; done: boolean | null; setup?: number };
  broken?: true;
  pairMistake?: true;
  alg?: any;
}
export interface Mistake {
  kind: "undo" | "auf" | "broken" | "alg" | "misslot" | "twisted" | "pairBroken";
  unit: string; fromMove: number; toMove: number; fromMs: number; toMs: number; ms: number;
  pair?: string; slot?: string; parked?: true; twist?: { corner: boolean; edge: boolean }; top?: true; atMove?: number;
}
export interface SolveFacts {
  v: number;
  id: string;
  endedAt: number;
  timeMs: number;
  population: string;
  isDNF: boolean;
  units: UnitFacts[];
  budget: { turningMs: number; mistakesMs: number; idle: Record<IdleCategory, number> };
  mistakes: Mistake[];
}

// ───────────────────────── facts ─────────────────────────
const OPPOSITE: Record<string, string> = { U: "D", D: "U", F: "B", B: "F", R: "L", L: "R" };
const face = (m: string) => m[0];
const quarter = (m: string) => (m.endsWith("2") ? 2 : m.endsWith("'") ? -1 : 1);

export function populationOf(rec: Rec): string {
  const bs = boundariesOf(rec);
  const pre = bs.filter((b: any) => b.moveIndex < 0).length;
  return `${rec.method}|${pre}|${rec.startMethod === "cube-move" ? "cube" : "manual"}`;
}
const boundariesOf = (rec: Rec) => (rec.method === "Roux" ? rec.roux : rec.method === "LBL" ? rec.lbl : rec.cfop) ?? [];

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

function categoryOf(method: string, unit: { id: string; group: string } | null, first: boolean): IdleCategory {
  if (!unit) return "other";
  if (method !== "CFOP") return first ? "step_look" : "step_inside";
  switch (unit.group) {
    case "cross": return "cross_pause";
    case "f2l": return first ? "f2l_between" : "f2l_inside";
    case "oll": return first ? "oll_recog" : "ll_inside";
    default: return first ? "pll_recog" : "ll_inside";
  }
}

function refMoves(kind: string, name: string): number | null {
  const k = drillCase(kind as any, name);
  if (!k) return null;
  let best: number | null = null;
  for (const v of k.algList) {
    try {
      const n = parseAlg(v.alg.replace(/[()]/g, " ")).filter((m: any) => !"xyz".includes(String(m.family))).length;
      if (n > 0 && (best === null || n < best)) best = n;
    } catch { /* unparsable algorithm: ignored */ }
  }
  return best;
}

const parsedMoves = new Map<string, any>();
const moveOf = (m: string) => { let x = parsedMoves.get(m); if (!x) { x = parseAlg(m)[0]; parsedMoves.set(m, x); } return x; };

/** AUF gaps from the units' auf facts (shared by the partition, the idle spans and the timeline). */
function aufGapSet(units: UnitFacts[]): Set<number> {
  const out = new Set<number>();
  for (const u of units) {
    if (!u.auf || u.startMove === null) continue;
    const s = u.startMove, e = u.endMove!;
    for (let i = s + 1; i <= Math.min(s + u.auf.turns, e); i++) out.add(i);
    if (u.auf.post) {
      const whole = u.auf.post.turns === u.rawMoves;
      for (let i = whole ? s : e - u.auf.post.turns + 1; i <= e; i++) out.add(i);
    }
  }
  return out;
}

export function computeFacts(rec: Rec): SolveFacts {
  const method = rec.method;
  const detector = detectorForMethod(method);
  const bs = boundariesOf(rec);
  const timings = computeStageTimings(detector.stages, bs, rec.moves);
  const tOf = new Map(timings.map((t) => [t.stage, t]));
  const cases = method === "CFOP" ? solveCases(rec, "CFOP", bs) : {};
  const t: number[] = rec.moves.map((m: any) => m.relativeMs);
  const raw: string[] = rec.moves.map((m: any) => m.move);
  const n = t.length;
  const B = new Map<string, number>(bs.map((b: any) => [b.stage, b.moveIndex]));

  // 1. units
  const units: UnitFacts[] = unitPlan(method, detector.stages).map((u) => {
    const parts = u.stages.map((s) => tOf.get(s)!).filter((x) => x);
    const withMoves = parts.filter((p) => p.startMoveIndex !== null && p.endMoveIndex !== null && p.endMoveIndex >= p.startMoveIndex);
    const reached = u.stages.every((s) => bs.some((b: any) => b.stage === s)) || (u.id === "pll" && bs.some((b: any) => b.stage === "pll"));
    const startMove = withMoves.length ? withMoves[0].startMoveIndex! : null;
    const endMove = withMoves.length ? withMoves[withMoves.length - 1].endMoveIndex! : null;
    const c = (cases as any)[u.id];
    return {
      id: u.id, group: u.group, reached, startMove, endMove,
      rawMoves: startMove === null ? 0 : endMove! - startMove + 1,
      moves: parts.reduce((a, p) => a + p.moveCount, 0),
      totalMs: 0, gapMs: 0, lookMs: 0, pauseMs: 0, turnMs: 0, mistakeMs: 0, aufMs: 0,
      ...(c ? { case: { kind: c.kind, name: c.name, ...(c.slot ? { slot: c.slot } : {}), ...(c.subgroup ? { subgroup: c.subgroup } : {}), done: c.done === undefined ? null : c.done !== null, ...(c.done ? { setup: c.done.setup } : {}) } } : {}),
    } as UnitFacts;
  });
  const unitOf = (i: number) => units.find((u) => u.startMove !== null && i >= u.startMove && i <= u.endMove!) ?? null;

  // 2. broken algorithms (OLL / PLL) — v1 thresholds
  for (const u of units) {
    if (method !== "CFOP" || (u.id !== "oll" && u.id !== "pll") || u.startMove === null) continue;
    const c = u.case;
    if (!c || c.name === "skip" || c.name === "other" || c.done !== false) continue;
    const ref = refMoves(c.kind, c.name);
    const stage = tOf.get(u.id)!;
    const ms = t[u.endMove!] - (u.startMove > 0 ? t[u.startMove - 1] : 0);
    if (ref !== null && stage.moveCount >= ref + BROKEN_EXTRA_MOVES && ms >= BROKEN_MIN_MS) u.broken = true;
  }

  // 3. marks, in precedence: broken / alg > pair mistake > AUF fumble > undone sequence
  const gap = (i: number) => (i <= 0 ? t[0] : i < n ? t[i] - t[i - 1] : 0);
  const mark: ("all" | "turn" | null)[] = Array(n).fill(null);
  const mistakes: Mistake[] = [];
  const markRange = (a: number, b: number) => { for (let i = a; i <= b; i++) mark[i] = "all"; };
  const free = (a: number, b: number) => { for (let i = a; i <= b; i++) if (mark[i]) return false; return true; };
  const crossFace = method === "CFOP" ? (bs.find((b: any) => b.stage === "cross")?.detail as string | undefined) : undefined;
  const top = crossFace ? OPPOSITE[crossFace] : null;
  const fr = crossFace && OPPOSITE[crossFace] ? crossDownFrame(crossFace as any) : null;
  const held = (i: number) => (fr ? heldLetter(fr, raw[i]) : raw[i]);
  const st: any[] = [];
  const S = (i: number) => { if (!st.length) st.push(applyMoves(solvedState(), rec.scramble)); while (st.length <= i) st.push(applyMove(st[st.length - 1], moveOf(raw[st.length - 1]))); return st[i]; };
  const V = (i: number) => view(S(i), fr!);
  let ok = false;
  try { ok = !!fr && B.has("cross") && checks.crossSolved(V(B.get("cross")! + 1)); } catch { ok = false; }

  // 3.1 LL classifier
  for (const u of units.filter((x) => (x.id === "oll" || x.id === "pll") && x.startMove !== null)) {
    const c = u.case; const s = u.startMove!;
    let done = false;
    if (ok && c && c.name !== "skip" && c.name !== "other" && B.has(u.id) && B.get(u.id)! >= s) {
      let kk = 0; while (s + kk <= u.endMove! && raw[s + kk][0] === top) kk++;
      const setup = c.done ? (c.setup ?? 0) : null;
      if (c.done === false || (setup !== null && setup > kk)) {
        const cls = classifyLastLayer({ kind: u.id as any, caseName: c.name, setup, moves: raw, held, state: S, frame: fr!, s, e: B.get(u.id)!, topFace: top! });
        u.alg = cls.issue;
        if ((cls.issue.kind === "execution" || cls.issue.kind === "misrecognition") && cls.span && cls.span.to > cls.span.from) {
          const from = Math.max(cls.span.from, s);
          markRange(from + 1, cls.span.to);
          mistakes.push({ kind: u.broken ? "broken" : "alg", unit: u.id, fromMove: from, toMove: cls.span.to, fromMs: t[from], toMs: t[cls.span.to], ms: t[cls.span.to] - t[from] });
          done = true;
        }
      }
    }
    if (u.broken && !done) { markRange(s + 1, u.endMove!); mistakes.push({ kind: "broken", unit: u.id, fromMove: s, toMove: u.endMove!, fromMs: t[s], toMs: t[u.endMove!], ms: t[u.endMove!] - t[s] }); }
  }
  // 3.2 pair mistakes
  if (ok && B.has("f2l-4") && B.get("f2l-4")! > B.get("cross")!) {
    const ends = ["f2l-1", "f2l-2", "f2l-3", "f2l-4"].map((x) => B.get(x)!).filter((x) => x !== undefined);
    for (const p of detectPairMistakes(V, held, gap, B.get("cross")! + 1, B.get("f2l-4")!, ends)) {
      if (p.toMove <= p.fromMove || !free(p.fromMove + 1, p.toMove)) continue;
      markRange(p.fromMove + 1, p.toMove);
      const u = unitOf(p.toMove), um = unitOf(p.atMove);
      if (u) u.pairMistake = true; if (um) um.pairMistake = true;
      mistakes.push({ kind: p.kind, unit: u?.id ?? "", fromMove: p.fromMove, toMove: p.toMove, fromMs: t[p.fromMove], toMs: t[p.toMove], ms: t[p.toMove] - t[p.fromMove], pair: p.pair, slot: p.slot, atMove: p.atMove, ...(p.parked ? { parked: true as const } : {}), ...(p.twist ? { twist: p.twist } : {}) });
    }
  }
  // 3.3 AUF fumble (v1 rule), leading runs
  const run: Record<string, number> = {};
  const fum: Record<string, number> = {};
  for (const u of units.filter((x) => (x.group === "oll" || x.group === "pll") && x.startMove !== null)) {
    if (method !== "CFOP" || !top) continue;
    const s = u.startMove!; let kk = 0; while (s + kk <= u.endMove! && face(raw[s + kk]) === top) kk++;
    run[u.id] = kk;
    if (kk < 2 || u.broken) continue;
    let net = 0, cnt = 0; for (let j = 0; j < kk; j++) { const q = quarter(raw[s + j]); net += q; cnt += Math.abs(q); }
    if (cnt > [0, 1, 2, 1][((net % 4) + 4) % 4] && free(s + 1, s + kk - 1)) { markRange(s + 1, s + kk - 1); fum[u.id] = t[s + kk - 1] - t[s]; mistakes.push({ kind: "auf", unit: u.id, fromMove: s, toMove: s + kk - 1, fromMs: t[s], toMs: t[s + kk - 1], ms: t[s + kk - 1] - t[s] }); }
  }
  // 3.4 undone sequences (per-face stack, same unit), M4 in cross / F2L
  const stack: { face: string; q: number; from: number }[] = []; const spans: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const fc = face(raw[i]), q = quarter(raw[i]), tp = stack[stack.length - 1];
    if (tp && tp.face === fc && (tp.q + q) % 4 === 0 && unitOf(tp.from) === unitOf(i)) { stack.pop(); while (spans.length && spans[spans.length - 1][0] >= tp.from) spans.pop(); spans.push([tp.from, i]); }
    else stack.push({ face: fc, q, from: i });
  }
  for (let [a, b] of spans) {
    const u = unitOf(b);
    if (top && u && (u.group === "f2l" || u.group === "cross")) {
      while (b > a + 1 && raw[a][0] === top && raw[b][0] === top && gap(b) >= TOP_MISTURN_MS) { a++; b--; }
      if (b === a + 1 && raw[a][0] === top && gap(b) >= TOP_MISTURN_MS) continue; // searching: waiting
    }
    if (b <= a || !free(a + 1, b) || mark[a] === "all") continue;
    markRange(a + 1, b); if (!mark[a]) mark[a] = "turn";
    const tp = Math.min(gap(a), TURN_ALLOWANCE_MS);
    const allTop = !!top && raw.slice(a, b + 1).every((m) => m[0] === top);
    mistakes.push({ kind: "undo", unit: u?.id ?? "", fromMove: a, toMove: b, fromMs: t[a] - tp, toMs: t[b], ms: tp + t[b] - t[a], ...(allTop ? { top: true as const } : {}) });
  }
  mistakes.sort((x, y) => x.fromMs - y.fromMs || x.fromMove - y.fromMove);

  // 3.5 AUF facts
  if (method === "CFOP" && top) {
    const P = B.get("pll"), A = B.get("auf"), O = B.get("oll");
    for (const u of units.filter((x) => (x.group === "oll" || x.group === "pll") && x.startMove !== null)) {
      const s = u.startMove!, e = u.endMove!, kk = run[u.id] ?? 0;
      if (u.id === "pll" && P !== undefined && O !== undefined && P <= O) { u.auf = { turns: 0, spanMs: 0, costMs: 0, post: { turns: u.rawMoves, spanMs: t[e] - t[s], costMs: 0 } }; continue; }
      const post = u.id === "pll" && P !== undefined && A !== undefined && A > P ? A - P : 0;
      if (!kk && !post) continue;
      u.auf = { turns: kk, spanMs: kk ? t[Math.min(s + kk, e)] - t[s] : 0, costMs: 0 };
      if (post) u.auf.post = { turns: post, spanMs: t[e] - t[e - post], costMs: 0 };
    }
  }
  const aufGap = aufGapSet(units);

  // 4. the partition
  const idle = Object.fromEntries(IDLE_CATEGORIES.map((c) => [c, 0])) as Record<IdleCategory, number>;
  let turningMs = 0, mistakesMs = 0;
  for (let i = 0; i < n; i++) {
    const g = gap(i);
    const turn = Math.min(g, TURN_ALLOWANCE_MS), wait = g - turn;
    const u = unitOf(i);
    const first = !!u && i === u.startMove;
    const m = mark[i];
    const mTurn = m ? turn : 0, mWait = m === "all" ? wait : 0;
    mistakesMs += mTurn + mWait;
    turningMs += turn - mTurn;
    const cat = aufGap.has(i) ? "auf" : categoryOf(method, u, first);
    idle[cat] += wait - mWait;
    if (u) {
      u.totalMs += g;
      u.mistakeMs += mTurn + mWait;
      u.turnMs += turn - mTurn;
      if (first) u.gapMs = g;
      if (cat === "auf") u.aufMs += wait - mWait; else if (first) u.lookMs += wait - mWait; else u.pauseMs += wait - mWait;
    }
  }
  idle.other += Math.max(0, rec.timeMs - (n ? t[n - 1] : 0));
  // AUF costs
  const waits = (a: number, b: number) => { let w = 0; for (let i = a; i <= b; i++) if (!mark[i] && aufGap.has(i)) w += Math.max(0, gap(i) - TURN_ALLOWANCE_MS); return w; };
  for (const u of units) {
    if (!u.auf) continue;
    const s = u.startMove!, e = u.endMove!;
    if (u.auf.turns) u.auf.costMs = waits(s + 1, Math.min(s + u.auf.turns, e)) + (fum[u.id] ?? 0);
    if (u.auf.post) { const whole = u.auf.post.turns === u.rawMoves; u.auf.post.costMs = waits(whole ? s : e - u.auf.post.turns + 1, e) + (whole ? fum[u.id] ?? 0 : 0); }
  }

  return { v: INSIGHTS_VERSION, id: rec.id, endedAt: rec.endedAt, timeMs: rec.timeMs, population: populationOf(rec), isDNF: !!rec.isDNF, units, budget: { turningMs, mistakesMs, idle }, mistakes };
}

/** Idle spans for the timeline: where nothing turned, and what it counts as. */
export function idleSpans(rec: Rec, facts: SolveFacts) {
  const t: number[] = rec.moves.map((m: any) => m.relativeMs);
  const auf = aufGapSet(facts.units);
  const out: { move: number; unit: string | null; fromMs: number; toMs: number; mistake: boolean; first: boolean; auf: boolean }[] = [];
  for (let i = 0; i < t.length; i++) {
    const from = i === 0 ? 0 : t[i - 1];
    const g = t[i] - from;
    if (g <= TURN_ALLOWANCE_MS) continue;
    const u = facts.units.find((x) => x.startMove !== null && i >= x.startMove && i <= x.endMove!) ?? null;
    const mistake = facts.mistakes.some((m) => i > m.fromMove && i <= m.toMove);
    out.push({ move: i, unit: u?.id ?? null, fromMs: from, toMs: t[i] - TURN_ALLOWANCE_MS, mistake, first: !!u && u.startMove === i, auf: auf.has(i) });
  }
  return out;
}

// ───────────────────────── baselines ─────────────────────────
export interface Stat { median: number; mad: number; n: number }
const METRICS = ["totalMs", "lookMs", "aufMs", "pauseMs", "turnMs", "moves"] as const;
type Metric = (typeof METRICS)[number];
export interface Baselines {
  population: string;
  n: number;
  total: Stat;
  /** Fastest earlier solve of the population (all of them, not just the window); null: none. */
  bestTimeMs: number | null;
  units: Record<string, Record<Metric, Stat>>;
  groups: Record<string, Record<Metric, Stat> & { bestTotalMs: number | null }>;
  idle: Record<string, Stat>;
  cases: Record<string, { look: Stat; total: Stat }>;
  auf: Record<"oll" | "pll" | "end", Stat>;
}
export function median(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
}
export function stat(xs: readonly number[]): Stat {
  const m = median(xs);
  return { median: m, mad: median(xs.map((x) => Math.abs(x - m))), n: xs.length };
}
/** A skip: reached with nothing to do — luck, never a sample or a ✓ (user feedback 1). */
const isSkip = (u: UnitFacts) => u.reached && (u.case?.name === "skip" || u.startMove === null);
const usable = (u: UnitFacts) => u.reached && u.startMove !== null && !u.broken && u.case?.name !== "skip";
export function groupOf(f: SolveFacts, group: string): (Record<Metric, number> & { ok: boolean; units: UnitFacts[] }) {
  const us = f.units.filter((u) => u.group === group);
  const ok = us.length > 0 && us.every((u) => u.reached && !u.broken && !isSkip(u)) && us.some((u) => u.startMove !== null);
  const sum = (k: Metric) => us.reduce((a, u) => a + ((u[k] as number) ?? 0), 0);
  return { ok, units: us, totalMs: sum("totalMs"), lookMs: sum("lookMs"), aufMs: sum("aufMs"), pauseMs: sum("pauseMs"), turnMs: sum("turnMs"), moves: sum("moves") };
}
function skipOf(f: SolveFacts): string | null {
  const oll = f.units.find((u) => u.id === "oll"), pll = f.units.find((u) => u.id === "pll");
  const o = !!oll && isSkip(oll);
  const p = !!pll && pll.reached && (pll.case?.name === "skip" || (pll.startMove === null && !o));
  if (o && (p || (pll?.reached && pll.startMove === null))) return "an LL skip";
  return o ? "an OLL skip" : p ? "a PLL skip" : null;
}
/** Whether a solve's value of an idle category is a fair sample (its steps were done, none broke). */
function idleSample(f: SolveFacts, c: IdleCategory): boolean {
  const g = (id: string) => groupOf(f, id).ok;
  switch (c) {
    case "cross_pause": return g("cross");
    case "f2l_between": case "f2l_inside": return g("f2l");
    case "oll_recog": return g("oll");
    case "pll_recog": return g("pll");
    case "ll_inside": case "auf": return g("oll") && g("pll");
    default: return true;
  }
}

/** `earlier`: facts of solves that ended before the one judged, any order, any population. */
export function buildBaselines(population: string, earlier: readonly SolveFacts[]): Baselines {
  const all = earlier.filter((f) => f.population === population && !f.isDNF).sort((a, b) => b.endedAt - a.endedAt); // newest first
  const win = all.slice(0, BASELINE_WINDOW);
  const unitIds = [...new Set(win.flatMap((f) => f.units.map((u) => u.id)))];
  const groupIds = [...new Set(win.flatMap((f) => f.units.map((u) => u.group)))];
  const units: Baselines["units"] = {};
  for (const id of unitIds) {
    const us = win.map((f) => f.units.find((u) => u.id === id)).filter((u): u is UnitFacts => !!u && usable(u) && !u.pairMistake);
    units[id] = Object.fromEntries(METRICS.map((k) => [k, stat(us.map((u) => u[k] as number))])) as Record<Metric, Stat>;
  }
  const groups: Baselines["groups"] = {};
  for (const id of groupIds) {
    const gs = win.map((f) => groupOf(f, id)).filter((g) => g.ok);
    groups[id] = { ...(Object.fromEntries(METRICS.map((k) => [k, stat(gs.map((g) => g[k]))])) as Record<Metric, Stat>), bestTotalMs: gs.length ? Math.min(...gs.map((g) => g.totalMs)) : null };
  }
  const idle: Baselines["idle"] = {};
  for (const c of IDLE_CATEGORIES) idle[c] = stat(win.filter((f) => idleSample(f, c)).map((f) => f.budget.idle[c]));
  const cases: Baselines["cases"] = {};
  const seen = new Map<string, UnitFacts[]>();
  for (const f of all)
    for (const u of f.units) {
      if (!usable(u) || !u.case || (u.case.kind !== "oll" && u.case.kind !== "pll") || u.case.name === "skip" || u.case.name === "other") continue;
      const key = `${u.case.kind}:${u.case.name}`;
      const list = seen.get(key) ?? [];
      if (list.length < CASE_WINDOW) list.push(u);
      seen.set(key, list);
    }
  for (const [key, list] of seen) cases[key] = { look: stat(list.map((u) => u.lookMs)), total: stat(list.map((u) => u.totalMs)) };
  const aufOf = (x: "oll" | "pll" | "end") => win.map((f) => f.units.find((u) => u.id === (x === "end" ? "pll" : x))).filter((u): u is UnitFacts => !!u && !u.broken && !!u.auf && (x === "end" ? (u.auf.post?.turns ?? 0) >= 1 : u.auf.turns >= 1)).map((u) => (x === "end" ? u.auf!.post!.costMs : u.auf!.costMs));
  return { population, n: win.length, total: stat(win.map((f) => f.timeMs)), bestTimeMs: all.length ? Math.min(...all.map((f) => f.timeMs)) : null, units, groups, idle, cases, auf: { oll: stat(aufOf("oll")), pll: stat(aufOf("pll")), end: stat(aufOf("end")) } };
}

// ───────────────────────── verdicts ─────────────────────────
export type DrillTarget =
  | { type: "trainer"; trainer: "cross" | "f2l" | "oll" | "pll"; stage: string; caseName?: string; slot?: string; redo?: true }
  | { type: "drill"; kind: string; name: string; subgroup?: string };
export interface VerdictItem {
  id: string;
  kind: "good" | "bad";
  /** ms gained (good) or lost (bad) against the personal baseline. */
  ms: number;
  confidence: "high" | "medium" | "low";
  title: string;
  evidence: string;
  /** Headline fragment. */
  phrase: string;
  unit?: string;
  replay?: { fromMs: number; toMs: number; fromMove: number; toMove: number };
  drill?: DrillTarget;
  /** How many solves in a row (this one included) the topic was a candidate; 1 = new. */
  streak: number;
  /** "row" = full row; "repeat" = shrunk to a streak line; "focus" = moved to the Session focus card. */
  show: "row" | "repeat" | "focus";
  best?: true;
}
export interface Verdict {
  state: "no-baseline" | "dnf" | "normal" | "good" | "mixed" | "bad" | "pb" | "broken";
  headline: string;
  subline: string | null;
  deltaMs: number | null;
  provisional: boolean;
  good: VerdictItem[];
  bad: VerdictItem[];
  moreGood: number;
  moreBad: number;
  /** Topic on the Session focus card (≥ FOCUS_AFTER + 1 in a row), with its streak. */
  focus: { id: string; title: string; streak: number; ms: number; drill?: DrillTarget } | null;
}

const MINUS = "\u2212";
export const sec = (ms: number, d = 2) => (Math.abs(ms) / 1000).toFixed(d);
export const signed = (ms: number, d = 2) => `${ms < 0 ? MINUS : "+"}${sec(ms, d)}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const GROUP_WORD: Record<string, string> = { cross: "cross", f2l: "F2L", oll: "OLL", pll: "PLL" };
const groupWord = (g: string) => GROUP_WORD[g] ?? g;
function unitLabel(u: UnitFacts): string {
  if (u.id === "cross") return "the cross";
  const f = u.id.match(/^f2l-(\d)$/);
  if (f) return `pair ${f[1]}`;
  if (u.case && u.case.name !== "skip" && u.case.name !== "other") return caseTitle(u.case as any);
  return groupWord(u.group);
}
const caseOrGroup = (u: UnitFacts) => (u.case && isRealCase(u.case as any) ? caseTitle(u.case as any) : groupWord(u.group));
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

function drillForUnit(u: UnitFacts, recognise: boolean): DrillTarget | undefined {
  if (u.group === "cross") return { type: "trainer", trainer: "cross", stage: "cross" };
  if (u.group === "f2l") {
    if (!recognise && u.case && isRealCase(u.case as any)) return { type: "drill", kind: u.case.kind, name: u.case.name, ...(u.case.subgroup ? { subgroup: u.case.subgroup } : {}) };
    return { type: "trainer", trainer: "f2l", stage: "f2l-1" };
  }
  if (!u.case || !isRealCase(u.case as any)) return undefined;
  return recognise ? { type: "trainer", trainer: u.group as "oll" | "pll", stage: u.id, caseName: u.case.name } : { type: "drill", kind: u.case.kind, name: u.case.name };
}

type Cand = Omit<VerdictItem, "streak" | "show">;

/**
 * Every item that passes its threshold, unranked and uncapped. Which items pass (ids, ms) depends on the
 * facts and baselines only; `rec` is read for the texts and replay ranges — null (the streak look-back)
 * leaves those empty.
 */
/** M3: a move's name as held — the cross on D (frameForBottom(cross face)). */
function heldNameOf(rec: Rec): (i: number) => string {
  const cf = (rec.cfop ?? []).find((b: any) => b.stage === "cross")?.detail;
  const fr = cf && OPPOSITE[cf] ? crossDownFrame(cf) : null;
  return (i) => { const m = rec.moves[i]?.move; return !m ? "" : fr ? heldLetter(fr, m) : m; };
}

export function candidates(rec: Rec | null, f: SolveFacts, b: Baselines, nameOf: (rawIndex: number) => string = rec ? heldNameOf(rec) : () => ""): { good: Cand[]; bad: Cand[] } {
  const good: Cand[] = [], bad: Cand[] = [];
  const t: number[] = rec ? rec.moves.map((m: any) => m.relativeMs) : [];
  const gapOf = (i: number) => (i <= 0 ? (t[0] ?? 0) : t[i] - t[i - 1]);
  const lead = (i: number) => (t[i] ?? 0) - Math.min(gapOf(i), TURN_ALLOWANCE_MS);
  const unit = (id: string) => f.units.find((u) => u.id === id);
  const haveBaseline = b.n >= MIN_SAMPLES;
  const spans = rec ? idleSpans(rec, f) : [];
  const longest = (pred: (s: (typeof spans)[number]) => boolean) => spans.filter((s) => !s.mistake && !s.auf && pred(s)).sort((x, y) => y.toMs - y.fromMs - (x.toMs - x.fromMs))[0];
  const replayOfSpan = (s: (typeof spans)[number]) => ({ fromMs: s.fromMs, toMs: t[s.move], fromMove: Math.max(0, s.move - 1), toMove: s.move });

  // ── mistakes (need no baseline) ──
  const algTexts = (u: UnitFacts, m: Mistake) => {
    const a = u.alg;
    if (!a || (a.kind !== "execution" && a.kind !== "misrecognition")) return null;
    const cname = caseOrGroup(u);
    if (a.kind === "misrecognition") {
      const did = caseTitle({ kind: u.group, name: a.did } as any);
      return {
        title: `You did the ${did} — the case was ${cname}`,
        evidence: `${did}'s algorithm, then ${sec((t[m.toMove] ?? 0) - (t[a.cleanAt] ?? 0))} s to recognise ${a.finalCase ? caseTitle({ kind: u.group, name: a.finalCase } as any) : "the case that came up"} and finish. ${sec(m.ms)} s in all.`,
        phrase: (d: number) => `${sec(d, 1)} s lost: ${did} instead of ${cname}`,
        replay: { fromMs: lead(a.atMove), toMs: t[a.cleanAt] ?? m.toMs, fromMove: a.atMove, toMove: a.cleanAt },
        drill: { type: "trainer" as const, trainer: u.group as "oll" | "pll", stage: u.id, caseName: u.case!.name },
      };
    }
    const until = a.restart ? "you started again" : a.finalCase ? `a clean ${groupWord(u.group)} (${a.finalCase}) came up` : "the end";
    return {
      title: `Your ${cname} went wrong at move ${a.step} (${a.played} instead of ${a.expected})${a.restart ? "; you started again" : ""}`,
      evidence: `${a.alg} — move ${a.step} was ${a.played}. ${sec(m.ms)} s until ${until}.`,
      phrase: (d: number) => `${sec(d, 1)} s lost to a slip in ${cname}`,
      replay: { fromMs: Math.max(0, (t[a.atMove] ?? 0) - 1000), toMs: Math.min(m.toMs, (t[a.atMove] ?? 0) + 3000), fromMove: a.atMove, toMove: m.toMove },
      drill: { type: "drill" as const, kind: u.case!.kind, name: u.case!.name },
    };
  };
  for (const m of f.mistakes.filter((x) => x.kind === "broken")) {
    const u = unit(m.unit)!;
    const usual = haveBaseline && b.units[u.id]?.totalMs.n >= MIN_SAMPLES ? b.units[u.id].totalMs.median : null;
    const lost = usual !== null ? Math.max(0, u.totalMs - usual) : m.ms;
    const ref = u.case ? refMoves(u.case.kind, u.case.name) : null;
    const cls = rec ? algTexts(u, m) : null;
    bad.push({
      id: `mistake:broken:${u.id}`, kind: "bad", ms: lost, confidence: "high", unit: u.id,
      title: cls ? cls.title : `${caseOrGroup(u)} fell apart`,
      evidence: cls ? `${cls.evidence} Not counted in your ${groupWord(u.group)} average.` : `${u.moves} moves in ${sec(u.totalMs)} s${ref !== null ? ` — the algorithm is ${ref} moves` : ""}. Not counted in your ${groupWord(u.group)} average.`,
      phrase: `${caseOrGroup(u)} fell apart`,
      replay: cls ? cls.replay : { fromMs: m.fromMs, toMs: m.toMs, fromMove: m.fromMove, toMove: m.toMove },
      drill: drillForUnit(u, false),
    });
  }
  for (const m of f.mistakes.filter((x) => x.kind === "alg")) {
    const u = unit(m.unit);
    if (!u || m.ms < MIN_ALG_MS) continue;
    const cls = algTexts(u, m);
    bad.push({
      id: `mistake:alg:${u.id}`, kind: "bad", ms: m.ms, confidence: "high", unit: u.id,
      title: cls?.title ?? `${caseOrGroup(u)}: the algorithm went wrong`,
      evidence: cls?.evidence ?? "",
      phrase: cls ? cls.phrase(m.ms) : `${sec(m.ms, 1)} s lost in ${caseOrGroup(u)}`,
      replay: rec ? cls?.replay ?? { fromMs: m.fromMs, toMs: m.toMs, fromMove: m.fromMove, toMove: m.toMove } : undefined,
      drill: cls?.drill ?? drillForUnit(u, false),
    });
  }
  const pairMs = f.mistakes.filter((x) => x.kind === "misslot" || x.kind === "twisted" || x.kind === "pairBroken");
  const pairSum = pairMs.reduce((a, x) => a + x.ms, 0);
  if (pairMs.length && pairSum >= MIN_PAIR_MS) {
    const m = [...pairMs].sort((x, y) => y.ms - x.ms)[0];
    const at = m.atMove ?? m.fromMove;
    const atUnit = f.units.find((u) => u.startMove !== null && at >= u.startMove && at <= u.endMove!);
    const how = m.twist ? (m.twist.corner && m.twist.edge ? "twisted and flipped" : m.twist.edge ? "flipped" : "twisted") : "twisted";
    const others = f.units.filter((u) => u.group === "f2l" && u.endMove !== null && u.endMove >= at && u.endMove < m.toMove).length;
    const ev = m.kind === "pairBroken"
      ? `${nameOf(at)} took it apart; solved again ${sec(m.ms)} s later at ${nameOf(m.toMove)}.`
      : m.parked
        ? `At ${nameOf(at)} (move ${at + 1}). You finished ${others || 1} other pair${others > 1 ? "s" : ""} first; taking it out cost ${sec(m.ms)} s.`
        : `At ${nameOf(at)} (move ${at + 1}) — out again ${sec(m.ms)} s later at ${nameOf(m.toMove)}.`;
    bad.push({
      id: "mistake:pair", kind: "bad", ms: pairSum, confidence: "medium", unit: m.unit,
      title: m.kind === "misslot" ? `Pair ${m.pair} went into slot ${m.slot}` : m.kind === "twisted" ? `Pair ${m.pair} went in ${how}` : `Pair ${m.pair} broken by the next insert`,
      evidence: `${ev}${pairMs.length > 1 ? ` ${pairMs.length} pair mistakes, ${sec(pairSum)} s in all.` : ""}`,
      phrase: `${sec(pairSum, 1)} s lost to ${m.kind === "misslot" ? "a misslotted pair" : m.kind === "twisted" ? "a twisted pair" : "a broken pair"}`,
      replay: rec ? { fromMs: lead(at), toMs: t[m.toMove] ?? m.toMs, fromMove: at, toMove: m.toMove } : undefined,
      drill: { type: "trainer", trainer: "f2l", stage: atUnit?.id ?? m.unit, ...(m.pair ? { slot: m.pair } : {}) },
    });
  }
  const undos = f.mistakes.filter((x) => x.kind === "undo");
  const undoMs = undos.reduce((a, x) => a + x.ms, 0);
  if (undos.length && undoMs >= MIN_UNDO_MS) {
    const m = [...undos].sort((x, y) => y.ms - x.ms)[0];
    const u = unit(m.unit);
    const a = nameOf(m.fromMove), z = nameOf(m.toMove);
    const where = u ? unitLabel(u) : "the solve";
    const rest = undos.filter((x) => x !== m);
    const rw = [...new Set(rest.map((x) => (unit(x.unit) ? unitLabel(unit(x.unit)!) : "the solve")))];
    const more = !rest.length ? "" : rest.length === 1 ? ` One more in ${rw[0]}, ${sec(undoMs)} s in all.` : ` ${rest.length} more (${rw.join(", ")}), ${sec(undoMs)} s in all.`;
    const ll = !!u && (u.group === "oll" || u.group === "pll");
    bad.push({
      id: "mistake:undo", kind: "bad", ms: undoMs, confidence: "medium", unit: m.unit,
      title: m.top ? `Top layer turned and turned back in ${where}` : `Undo in ${where} (${a} … ${z})`,
      evidence: `${a} — ${sec(t[m.toMove] - t[m.fromMove])} s — ${z} back.${more}`,
      phrase: `${sec(undoMs, 1)} s lost to an undone move in ${where}`,
      replay: { fromMs: m.fromMs, toMs: m.toMs, fromMove: m.fromMove, toMove: m.toMove },
      drill: !u ? undefined : ll ? drillForUnit(u, false) : u.group === "cross" ? { type: "trainer", trainer: "cross", stage: "cross" } : { type: "trainer", trainer: "f2l", stage: "f2l-1", redo: true },
    });
  }
  const aufs = f.mistakes.filter((x) => x.kind === "auf");
  const aufMs = aufs.reduce((a, x) => a + x.ms, 0);
  if (aufs.length && aufMs >= MIN_AUF_MS) {
    const m = [...aufs].sort((x, y) => y.ms - x.ms)[0];
    const u = unit(m.unit)!;
    const played = Array.from({ length: m.toMove - m.fromMove + 1 }, (_, k) => nameOf(m.fromMove + k)).join(" ");
    bad.push({
      id: "mistake:auf", kind: "bad", ms: aufMs, confidence: "high", unit: m.unit,
      title: `AUF fumble before ${unitLabel(u)}`,
      evidence: `${played} before the first real move: ${sec(m.ms)} s.${aufs.length > 1 ? ` ${aufs.length} fumbles, ${sec(aufMs)} s in all.` : ""}`,
      phrase: `${sec(aufMs, 1)} s lost to an AUF fumble`,
      replay: { fromMs: m.fromMs, toMs: m.toMs, fromMove: m.fromMove, toMove: m.toMove },
      drill: u.group === "oll" || u.group === "pll" ? drillForUnit(u, true) : undefined,
    });
  }
  if (!haveBaseline) return { good, bad };

  // ── idle categories ──
  const idleItem = (c: IdleCategory): { lost: number; s: Stat } | null => {
    const s = b.idle[c];
    if (!s || s.n < MIN_SAMPLES || !idleSample(f, c)) return null;
    return { lost: f.budget.idle[c] - s.median, s };
  };
  const passes = (lost: number, s: Stat) => lost >= Math.max(MIN_LOSS_MS, BAD_MADS * s.mad);
  const passesGood = (gain: number, s: Stat) => gain >= Math.max(MIN_LOSS_MS, GOOD_MADS * s.mad);
  {
    const x = idleItem("f2l_between");
    const pairs = f.units.filter((u) => u.group === "f2l" && u.startMove !== null);
    if (x && passes(x.lost, x.s)) {
      const worst = [...pairs].sort((p, q) => q.lookMs - p.lookMs)[0];
      const span = spans.find((s) => s.move === worst.startMove);
      bad.push({
        id: "f2l_between", kind: "bad", ms: x.lost, confidence: "medium", unit: worst.id,
        title: "Pauses before F2L pairs",
        evidence: `${pairs.map((p) => sec(p.lookMs)).join(" · ")} s = ${sec(f.budget.idle.f2l_between)} s, your usual is ${sec(x.s.median)} s.`,
        phrase: `${sec(x.lost, 1)} s extra waiting before F2L pairs`,
        replay: span ? replayOfSpan(span) : undefined,
        drill: { type: "trainer", trainer: "f2l", stage: "f2l-1" },
      });
    } else if (x && passesGood(-x.lost, x.s)) {
      good.push({
        id: "f2l_between", kind: "good", ms: -x.lost, confidence: "high",
        title: "Smooth F2L transitions",
        evidence: `${sec(f.budget.idle.f2l_between)} s of waiting before pairs, your usual is ${sec(x.s.median)} s.`,
        phrase: "smooth F2L transitions",
      });
    }
  }
  {
    const x = idleItem("f2l_inside");
    if (x && passes(x.lost, x.s)) {
      const span = longest((s) => !s.first && !!s.unit?.startsWith("f2l"));
      const u = span ? unit(span.unit!) : undefined;
      bad.push({
        id: "f2l_inside", kind: "bad", ms: x.lost, confidence: "medium", unit: u?.id,
        title: "Pauses inside F2L pairs",
        evidence: `${span && u ? `Longest: ${sec(t[span.move] - span.fromMs)} s in ${unitLabel(u)}, before ${nameOf(span.move)}. ` : ""}${sec(f.budget.idle.f2l_inside)} s in all, your usual is ${sec(x.s.median)} s.`,
        phrase: `${sec(x.lost, 1)} s extra pauses inside F2L pairs`,
        replay: span ? replayOfSpan(span) : undefined,
        drill: { type: "trainer", trainer: "f2l", stage: u?.id ?? "f2l-1" },
      });
    }
  }
  {
    const x = idleItem("cross_pause");
    if (x && passes(x.lost, x.s)) {
      const span = longest((s) => s.unit === "cross");
      bad.push({
        id: "cross_pause", kind: "bad", ms: x.lost, confidence: "high", unit: "cross",
        title: "Pauses during the cross",
        evidence: `${sec(f.budget.idle.cross_pause)} s of waiting inside the cross, your usual is ${sec(x.s.median)} s.${span ? ` Longest: ${sec(t[span.move] - span.fromMs)} s before ${nameOf(span.move)}.` : ""}`,
        phrase: `${sec(x.lost, 1)} s extra pauses in the cross`,
        replay: span ? replayOfSpan(span) : undefined,
        drill: { type: "trainer", trainer: "cross", stage: "cross" },
      });
    }
  }
  for (const id of ["oll", "pll"] as const) {
    const u = unit(id);
    if (!u || !usable(u)) continue;
    const key = u.case && isRealCase(u.case as any) ? `${u.case.kind}:${u.case.name}` : null;
    const own = key ? b.cases[key] : undefined;
    const kindStat = b.idle[`${id}_recog`];
    const useOwn = !!own && own.look.n >= MIN_CASE_SAMPLES;
    const s = useOwn ? own!.look : kindStat;
    if (!s || s.n < (useOwn ? MIN_CASE_SAMPLES : MIN_SAMPLES)) continue;
    const lost = u.lookMs - s.median;
    if (!passes(lost, s)) continue;
    const span = spans.find((x) => x.move === u.startMove);
    const seen = own?.look.n ?? 0;
    bad.push({
      id: `${id}_recog`, kind: "bad", ms: lost, confidence: "high", unit: id,
      title: `${caseOrGroup(u)}: slow to recognise`,
      evidence: useOwn
        ? `${sec(u.gapMs)} s before the first move (${sec(u.lookMs)} s of it waiting); your usual for this case is ${sec(s.median)} s (n=${s.n}).`
        : `${sec(u.gapMs)} s before the first move (${sec(u.lookMs)} s of it waiting); your usual for ${groupWord(id)} is ${sec(s.median)} s. ${key ? (seen === 0 ? "First time you had this case." : `Seen ${seen === 1 ? "once" : `${seen} times`} before.`) : ""}`.trim(),
      phrase: `${sec(lost, 1)} s extra to recognise ${caseOrGroup(u)}`,
      replay: span ? replayOfSpan(span) : undefined,
      drill: drillForUnit(u, true),
    });
  }
  {
    const x = idleItem("ll_inside");
    if (x && passes(x.lost, x.s)) {
      const span = longest((s) => !s.first && (s.unit === "oll" || s.unit === "pll"));
      const u = span ? unit(span.unit!) : unit("pll");
      bad.push({
        id: "ll_inside", kind: "bad", ms: x.lost, confidence: "high", unit: u?.id,
        title: `Pauses inside ${u ? caseOrGroup(u) : "the last layer"}`,
        evidence: `${span ? `Longest: ${sec(t[span.move] - span.fromMs)} s before ${nameOf(span.move)}. ` : ""}${sec(f.budget.idle.ll_inside)} s in all, your usual is ${sec(x.s.median)} s.`,
        phrase: `${sec(x.lost, 1)} s extra pauses inside ${u ? caseOrGroup(u) : "the last layer"}`,
        replay: span ? replayOfSpan(span) : undefined,
        drill: u ? drillForUnit(u, false) : undefined,
      });
    }
  }
  // ── AUF turns ──
  for (const x of ["oll", "pll", "end"] as const) {
    const u = unit(x === "end" ? "pll" : x);
    const st = b.auf[x];
    if (!u || !u.auf || u.broken || u.startMove === null || st.n < MIN_SAMPLES) continue;
    const end = x === "end";
    const turns = end ? (u.auf.post?.turns ?? 0) : u.auf.turns;
    if (turns < 1) continue;
    const cost = end ? u.auf.post!.costMs : u.auf.costMs;
    if (!end && f.mistakes.some((m) => m.kind === "auf" && m.unit === u.id && m.ms >= MIN_AUF_MS)) continue;
    const lost = cost - st.median;
    if (lost < Math.max(MIN_AUF_MS, BAD_MADS * st.mad)) continue;
    const from = end ? u.endMove! - turns + 1 : u.startMove;
    const to = end ? u.endMove! : Math.min(u.startMove + turns, u.endMove!);
    const names = Array.from({ length: turns }, (_, k) => nameOf(from + k));
    const net = names.reduce((a, m) => a + (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1), 0) % 4;
    const what = u.case && isRealCase(u.case as any) ? caseTitle(u.case as any) : groupWord(u.group);
    bad.push({
      id: `auf:${x}`, kind: "bad", ms: lost, confidence: "high", unit: u.id,
      title: end ? `Final AUF ${sec(cost)} s` : `AUF before ${what} ${sec(cost)} s`,
      evidence: `${names.join(" ")} — ${turns} turn${turns > 1 ? "s" : ""} for ${["no turn", "U", "U2", "U'"][net]}, ${sec(end ? u.auf.post!.spanMs : u.auf.spanMs)} s ${end ? "from the last move of the algorithm to the last turn" : "from the first turn to the first move of the algorithm"}. Your usual is ${sec(st.median)} s (n=${st.n}).`,
      phrase: end ? `${sec(lost, 1)} s extra on the final AUF` : `${sec(lost, 1)} s extra on the AUF before ${what}`,
      replay: rec ? { fromMs: lead(from), toMs: t[to] ?? 0, fromMove: from, toMove: to } : undefined,
      drill: !end && u.case && isRealCase(u.case as any) ? { type: "trainer", trainer: u.group as "oll" | "pll", stage: u.id, caseName: u.case.name } : undefined,
    });
  }
  // ── turning per group (bad) and stage totals (good) ──
  for (const g of Object.keys(b.groups)) {
    const now = groupOf(f, g);
    const base = b.groups[g];
    if (!now.ok || base.totalMs.n < MIN_SAMPLES) continue;
    const first = now.units.find((u) => u.startMove !== null) ?? now.units[0];
    const lostTurn = now.turnMs - base.turnMs.median;
    if (TURN_FLOOR_MS[g] !== undefined && lostTurn >= Math.max(BAD_MADS * base.turnMs.mad, TURN_FLOOR_MS[g])) {
      const extra = now.moves - base.moves.median;
      const many = extra >= (MOVES_NOTICE[g] ?? 3);
      bad.push({
        id: `turn:${g}`, kind: "bad", ms: lostTurn, confidence: "medium", unit: first.id,
        title: many ? `${cap(groupWord(g))}: ${extra} more moves than usual` : `Slow turning in ${g === "cross" ? "the cross" : groupWord(g)}`,
        evidence: `${now.moves} moves in ${sec(now.turnMs)} s of turning; your usual is ${base.moves.median} moves in ${sec(base.turnMs.median)} s.`,
        phrase: many ? `${extra} extra moves in ${g === "cross" ? "the cross" : groupWord(g)}` : `${sec(lostTurn, 1)} s slower turning in ${g === "cross" ? "the cross" : groupWord(g)}`,
        replay: first.startMove !== null ? { fromMs: first.startMove > 0 ? t[first.startMove - 1] : 0, toMs: t[now.units.filter((u) => u.endMove !== null).at(-1)!.endMove!], fromMove: first.startMove, toMove: now.units.filter((u) => u.endMove !== null).at(-1)!.endMove! } : undefined,
        drill: drillForUnit(first, false),
      });
    }
    const single = now.units.length === 1 ? now.units[0] : null;
    const realCase = !!single && !!single.case && isRealCase(single.case as any) && (g === "oll" || g === "pll");
    const own = realCase ? b.cases[`${single!.case!.kind}:${single!.case!.name}`] : undefined;
    const useOwn = !!own && own.total.n >= MIN_CASE_SAMPLES;
    const ref = useOwn ? own!.total : base.totalMs;
    const gained = ref.median - now.totalMs;
    if (gained >= Math.max(GOOD_MADS * ref.mad, STAGE_FLOOR_MS[g] ?? DEFAULT_FLOOR_MS)) {
      const label = realCase ? caseTitle(single!.case as any) : cap(groupWord(g));
      const best = base.totalMs.n >= PROVISIONAL_BELOW && base.bestTotalMs !== null && now.totalMs < base.bestTotalMs;
      good.push({
        id: `stage:${g}`, kind: "good", ms: gained, confidence: "high", unit: first.id,
        title: `${label} ${sec(now.totalMs)} s`,
        evidence: `${sec(gained)} s faster than your usual ${sec(ref.median)} s${useOwn ? ` for this case (n=${ref.n})` : ""}.${best ? ` Your best ${groupWord(g)} in the last ${base.totalMs.n} solves.` : ""}`,
        phrase: `fast ${groupWord(g)}`,
        ...(best ? { best: true as const } : {}),
      });
    }
  }
  // ── UX M1 / S4: a slow stage the items do not explain; a slow OLL / PLL with a recognition item: the stage is the row ──
  for (const tn of stageTones(f, b)) {
    if (tn.tone !== "slow" || tn.deltaMs === null) continue;
    const g = tn.group;
    const inGroup = bad.filter((x) => x.unit && unit(x.unit)?.group === g);
    const recog = bad.find((x) => x.id === `${g}_recog`);
    if (!recog && inGroup.reduce((a, x) => a + x.ms, 0) >= STAGE_EXPLAINED_SHARE * tn.deltaMs) continue;
    if (recog && inGroup.some((x) => x !== recog && x.ms >= recog.ms)) continue;
    if (recog) bad.splice(bad.indexOf(recog), 1);
    const now = groupOf(f, g);
    const us = now.units.filter((u) => u.startMove !== null);
    if (!us.length) continue;
    const first = us[0], last = us[us.length - 1];
    const single = now.units.length === 1 ? now.units[0] : null;
    const label = single && single.case && isRealCase(single.case as any) && (g === "oll" || g === "pll") ? caseTitle(single.case as any) : cap(groupWord(g));
    const usual = b.groups[g].totalMs.median;
    const mistakeMs = now.units.reduce((a, u) => a + u.mistakeMs, 0);
    const ck = single?.case ? `${single.case.kind}:${single.case.name}` : "";
    const rs = recog ? ((b.cases[ck]?.look.n ?? 0) >= MIN_CASE_SAMPLES ? b.cases[ck].look : b.idle[`${g}_recog`]) : null;
    bad.push({
      id: `stage:${g}`, kind: "bad", ms: tn.deltaMs, confidence: "medium", unit: first.id,
      title: `${label} ${sec(tn.totalMs)} s`,
      evidence: recog && single
        ? `${sec(single.gapMs)} s of it before the first move (${sec(single.lookMs)} s waiting, your usual ${sec(rs?.median ?? 0)} s); ${now.moves} moves in ${sec(now.turnMs)} s of turning. Your usual is ${sec(usual)} s.`
        : `${now.moves} moves in ${sec(now.turnMs)} s of turning, ${sec(now.lookMs + now.aufMs + now.pauseMs)} s of pauses${mistakeMs > 0 ? `, ${sec(mistakeMs)} s of mistakes` : ""}; your usual is ${sec(usual)} s.`,
      phrase: `${sec(tn.deltaMs, 1)} s extra in ${g === "cross" ? "the cross" : label}`,
      replay: rec ? { fromMs: first.startMove! > 0 ? t[first.startMove! - 1] : 0, toMs: t[last.endMove!], fromMove: first.startMove!, toMove: last.endMove! } : undefined,
      drill: g === "cross" ? { type: "trainer", trainer: "cross", stage: "cross" } : g === "f2l" ? { type: "trainer", trainer: "f2l", stage: "f2l-1" } : single && single.case && isRealCase(single.case as any) ? { type: "trainer", trainer: g as "oll" | "pll", stage: single.id, caseName: single.case.name } : undefined,
    });
  }
  // one good item per group: the larger one
  const f2lGood = good.filter((x) => x.id === "stage:f2l" || x.id === "f2l_between");
  if (f2lGood.length === 2) good.splice(good.indexOf(f2lGood[0].ms >= f2lGood[1].ms ? f2lGood[1] : f2lGood[0]), 1);
  return { good, bad };
}

const rankBad = (xs: Cand[]) => [...xs].sort((a, b) => Number(b.id.startsWith("mistake:broken")) - Number(a.id.startsWith("mistake:broken")) || b.ms - a.ms || a.id.localeCompare(b.id));
const rankGood = (xs: Cand[]) => [...xs].sort((a, b) => b.ms - a.ms || a.id.localeCompare(b.id));

export interface Context {
  rec: Rec;
  facts: SolveFacts;
  /** Facts of the solves that count for the baseline (any population, any order); those that ended later are ignored. */
  earlier: readonly SolveFacts[];
  /** Move names for the texts (default: the raw move). */
  nameOf?: (rawIndex: number) => string;
}

export function buildVerdict({ rec, facts, earlier, nameOf }: Context): Verdict {
  const before = earlier.filter((e) => e.endedAt < facts.endedAt);
  const b = buildBaselines(facts.population, before);
  const { good: g0, bad: b0 } = candidates(rec, facts, b, nameOf);
  const haveBaseline = b.n >= MIN_SAMPLES;
  const deltaMs = haveBaseline ? facts.timeMs - b.total.median : null;
  const subline = haveBaseline ? `${signed(deltaMs!)} vs your usual ${sec(b.total.median)}${b.n < PROVISIONAL_BELOW ? ` · early estimate (${b.n} solves)` : ""}` : null;
  const empty = { good: [], bad: [], moreGood: 0, moreBad: 0, focus: null };

  if (facts.isDNF) return { state: "dnf", headline: "DNF — not counted in your averages.", subline: null, deltaMs: null, provisional: false, ...empty };

  // streaks: the same population, back through the sitting
  const chain = before.filter((e) => e.population === facts.population && !e.isDNF).sort((x, y) => y.endedAt - x.endedAt);
  const streakOf = (id: string): number => {
    let streak = 1, last = facts.endedAt;
    for (const e of chain.slice(0, STREAK_LOOKBACK)) {
      if (last - e.endedAt > SITTING_GAP_MS) break;
      const eb = buildBaselines(e.population, before.filter((x) => x.endedAt < e.endedAt));
      const hit = candidates(null, e, eb).bad.find((x) => x.id === id);
      if (!hit) break;
      streak++;
      last = e.endedAt;
    }
    return streak;
  };
  const bad: VerdictItem[] = rankBad(b0).map((x) => {
    const streak = streakOf(x.id);
    const show = x.id.startsWith("mistake:broken") || streak === 1 ? ("row" as const) : streak > FOCUS_AFTER ? ("focus" as const) : ("repeat" as const);
    return { ...x, streak, show };
  });
  const good: VerdictItem[] = rankGood(g0).map((x) => ({ ...x, streak: 1, show: "row" as const }));

  const focusItem = bad.filter((x) => x.show === "focus").sort((x, y) => y.streak - x.streak || y.ms - x.ms)[0];
  const focus = focusItem ? { id: focusItem.id, title: focusItem.title, streak: focusItem.streak, ms: focusItem.ms, drill: focusItem.drill } : null;
  const listed = bad.filter((x) => x.show !== "focus");
  const isPB = haveBaseline && b.bestTimeMs !== null && facts.timeMs < b.bestTimeMs;
  const badShown = listed.slice(0, isPB ? 1 : 3);
  const goodShown = good.slice(0, 2);
  const lead = badShown[0];
  const leadPhrase = lead ? (lead.show === "repeat" ? `${lead.phrase} again` : lead.phrase) : "";
  const skip = skipOf(facts);
  const withSkip = skip ? `, with ${skip}` : "";
  const broken = badShown.find((x) => x.id.startsWith("mistake:broken"));

  const goodsPhrase = (() => {
    const order = ["cross", "f2l", "oll", "pll"];
    const at = (x: VerdictItem) => { const i = order.indexOf(x.id === "f2l_between" ? "f2l" : x.id.replace("stage:", "")); return i < 0 ? order.length : i; };
    const ps = [...goodShown].sort((x, y) => at(x) - at(y)).map((x) => x.phrase);
    if (!ps.length) return "";
    if (ps.length === 1) return cap(ps[0]);
    return cap(ps[0].startsWith("fast ") && ps[1].startsWith("fast ") ? `${ps[0]} and ${ps[1].slice(5)}` : `${ps[0]} and ${ps[1]}`);
  })();

  let state: Verdict["state"], headline: string;
  if (broken) {
    state = "broken";
    headline = haveBaseline ? `${broken.phrase} — on pace for about ${sec(facts.timeMs - broken.ms, 1)} s until then.` : `${broken.phrase}: ${sec(broken.ms, 1)} s lost.`;
  } else if (!haveBaseline) {
    state = "no-baseline";
    const k = MIN_SAMPLES - b.n;
    headline = `Verdicts start after ${MIN_SAMPLES} solves — ${k} to go.`;
  } else if (isPB) {
    state = "pb";
    const top = goodShown[0];
    const was = `New best — ${sec(facts.timeMs)} (was ${sec(b.bestTimeMs!)})${withSkip}.`;
    headline = !top
      ? `${was} ${sec(-deltaMs!, 1)} s under your usual.`
      : top.id === "f2l_between"
        ? `${was} Only ${sec(facts.budget.idle.f2l_between)} s waiting before pairs — ${sec(top.ms, 1)} s under your usual.`
        : `${was} ${top.title.replace(/ (\d+\.\d\d) s$/, " in $1 s")} — ${sec(top.ms, 1)} s under your usual.`;
  } else if (goodShown.length && lead) {
    state = "mixed";
    headline = `${goodsPhrase} — but ${leadPhrase}.`;
  } else if (lead) {
    state = "bad";
    headline = -deltaMs! >= Math.max(GOOD_MADS * b.total.mad, MIN_LOSS_MS) ? `${sec(deltaMs!, 1)} s under your usual — but ${leadPhrase}.` : `${cap(leadPhrase)}.`;
  } else if (goodShown.length) {
    state = "good";
    const slowAny = stageTones(facts, b).some((x) => x.tone === "slow");
    headline = focus ? `${goodsPhrase}${withSkip} — focus topic still costs ${sec(focus.ms, 1)} s.` : slowAny || deltaMs! > 0 ? `${goodsPhrase}${withSkip}.` : `${goodsPhrase}${withSkip} — nothing held you back.`;
  } else {
    state = "normal";
    const d = deltaMs!;
    const faster = -d >= Math.max(GOOD_MADS * b.total.mad, MIN_LOSS_MS), slower = d >= Math.max(BAD_MADS * b.total.mad, MIN_LOSS_MS);
    const sign = faster ? -1 : 1;
    const named = faster || slower ? stageTones(facts, b).filter((x) => x.deltaMs !== null && x.deltaMs * sign >= 100).sort((x, y) => y.deltaMs! * sign - x.deltaMs! * sign).slice(0, 2) : [];
    const mostly = named.length ? ` — mostly ${named.map((x) => `${groupWord(x.group)} (${signed(x.deltaMs!, 1)})`).join(" and ")}` : "";
    headline = faster
      ? `${sec(d, 1)} s under your usual${withSkip}${mostly || " — a little faster everywhere"}.`
      : slower
        ? `${sec(d, 1)} s over your usual${withSkip}${mostly || " — a little slower everywhere, no single cause"}.`
        : `A normal solve${withSkip} — every stage within your usual range.`;
  }
  return { state, headline, subline, deltaMs, provisional: haveBaseline && b.n < PROVISIONAL_BELOW, good: goodShown, bad: badShown, moreGood: good.length - goodShown.length, moreBad: listed.length - badShown.length, focus };
}

// ───────────────────────── level targets ─────────────────────────
export const LEVELS = [20, 15, 12, 10] as const;
export const LEVEL_TARGETS: Record<number, { cross: number; f2l: number; oll: number; pll: number; pairGap: number; ollGap: number; pllGap: number; f2lMoves: number; totalMoves: number }> = {
  20: { cross: 2500, f2l: 11000, oll: 3000, pll: 3500, pairGap: 600, ollGap: 800, pllGap: 1000, f2lMoves: 36, totalMoves: 65 },
  15: { cross: 1800, f2l: 8000, oll: 2300, pll: 2900, pairGap: 400, ollGap: 600, pllGap: 700, f2lMoves: 32, totalMoves: 60 },
  12: { cross: 1400, f2l: 6300, oll: 1900, pll: 2400, pairGap: 300, ollGap: 400, pllGap: 500, f2lMoves: 30, totalMoves: 57 },
  10: { cross: 1200, f2l: 5200, oll: 1600, pll: 2000, pairGap: 200, ollGap: 300, pllGap: 400, f2lMoves: 28, totalMoves: 55 },
};
/** The band to aim for: the slowest one that is faster than (or equal to) the usual solve. */
export function autoLevel(medianMs: number): number {
  return LEVELS.find((l) => l * 1000 <= medianMs) ?? 10;
}

// ───────────────────────── timeline model ─────────────────────────
export const AXIS_FACTOR = 1.25;
export function ghostTicks(b: Baselines, groups: readonly string[]): { group: string; ms: number }[] {
  const meds = groups.map((g) => b.groups[g]?.totalMs.median ?? 0);
  const sum = meds.reduce((a, x) => a + x, 0);
  if (b.n < MIN_SAMPLES || sum <= 0) return [];
  let at = 0;
  return groups.map((g, i) => {
    at += meds[i];
    return { group: g, ms: Math.round((at * b.total.median) / sum) };
  });
}
export function stageTones(f: SolveFacts, b: Baselines): { group: string; totalMs: number; deltaMs: number | null; tone: "neutral" | "fast" | "slow" | "broken" }[] {
  const ids = [...new Set(f.units.map((u) => u.group))];
  return ids.map((g) => {
    const now = groupOf(f, g);
    const us = f.units.filter((u) => u.group === g);
    const totalMs = us.reduce((a, u) => a + u.totalMs, 0);
    if (us.some((u) => u.broken)) return { group: g, totalMs, deltaMs: null, tone: "broken" as const };
    const base = b.groups[g];
    if (!now.ok || !base || base.totalMs.n < MIN_SAMPLES) return { group: g, totalMs, deltaMs: null, tone: "neutral" as const };
    const d = totalMs - base.totalMs.median;
    const floor = STAGE_FLOOR_MS[g] ?? DEFAULT_FLOOR_MS;
    const slow = d >= Math.max(BAD_MADS * base.totalMs.mad, floor), fast = -d >= Math.max(GOOD_MADS * base.totalMs.mad, floor);
    return { group: g, totalMs, deltaMs: d, tone: slow ? ("slow" as const) : fast ? ("fast" as const) : ("neutral" as const) };
  });
}
export function axis(f: SolveFacts, b: Baselines): { maxMs: number; fold: { unit: string; shownMs: number } | null } {
  if (b.n < MIN_SAMPLES) return { maxMs: f.timeMs, fold: null };
  const maxMs = Math.round(AXIS_FACTOR * b.total.median);
  if (f.timeMs <= maxMs) return { maxMs, fold: null };
  const u = f.units.find((x) => x.broken) ?? [...f.units].sort((x, y) => y.totalMs - (b.units[y.id]?.totalMs.median ?? 0) - (x.totalMs - (b.units[x.id]?.totalMs.median ?? 0)))[0];
  const rest = f.timeMs - u.totalMs;
  const shownMs = maxMs - rest;
  const least = Math.max(1000, b.units[u.id]?.totalMs.median ?? 0);
  if (shownMs < least) return { maxMs: f.timeMs, fold: null };
  return { maxMs, fold: { unit: u.id, shownMs } };
}

// ───────────────────────── runner ─────────────────────────
if (import.meta.main) {
  const file = process.argv[2];
  const outDir = process.argv[3] && !process.argv[3].startsWith("-") ? process.argv[3] : undefined;
  const solves = (JSON.parse(readFileSync(file, "utf8")).nact_solves as Rec[]).sort((a, b) => a.endedAt - b.endedAt);
  const facts = solves.map(computeFacts);
  const show = (n: number, earlier: SolveFacts[], tag: string) => {
    const rec = solves[n - 1], f = facts[n - 1];
    const b = buildBaselines(f.population, earlier.filter((e) => e.endedAt < f.endedAt || tag === "LOO"));
    const v = tag === "LOO"
      ? buildVerdict({ rec, facts: { ...f, endedAt: Number.MAX_SAFE_INTEGER }, earlier: earlier.map((e) => ({ ...e, endedAt: 0 })) })
      : buildVerdict({ rec, facts: f, earlier });
    return { b, v };
  };
  const verbose = process.argv.includes("-v");
  let normal = 0;
  for (let n = 1; n <= solves.length; n++) {
    const f = facts[n - 1];
    const { v, b } = show(n, facts.slice(0, n - 1), "prior");
    if (v.state === "normal") normal++;
    const sum = f.budget.turningMs + f.budget.mistakesMs + Object.values(f.budget.idle).reduce((a, x) => a + x, 0);
    console.log(`#${n} ${sec(f.timeMs)} [${v.state}] ${v.headline}  (${v.subline ?? "-"})${sum !== f.timeMs ? "  SUM MISMATCH " + sum : ""}`);
    for (const x of v.good) console.log(`     ✓ ${x.title}  ${MINUS}${sec(x.ms)}  | ${x.evidence}`);
    for (const x of v.bad) console.log(`     ✗ ${x.title}  +${sec(x.ms)} [${x.show}${x.streak > 1 ? " streak " + x.streak : ""}] | ${x.evidence}`);
    if (v.moreGood || v.moreBad || v.focus) console.log(`     more ✓${v.moreGood} ✗${v.moreBad} focus ${v.focus ? v.focus.id + "×" + v.focus.streak : "-"}`);
    if (verbose) {
      console.log("     budget", JSON.stringify(f.budget), "mistakes", JSON.stringify(f.mistakes));
      console.log("     units", f.units.map((u) => `${u.id}:${u.totalMs}=${u.lookMs}+${u.pauseMs}+${u.turnMs}+${u.mistakeMs}/${u.moves}mv${u.broken ? " BROKEN" : ""}`).join(" "));
      console.log("     tones", stageTones(f, b).map((s) => `${s.group}:${s.tone}${s.deltaMs !== null ? signed(s.deltaMs) : ""}`).join(" "), "axis", JSON.stringify(axis(f, b)), "ghost", JSON.stringify(ghostTicks(b, ["cross", "f2l", "oll", "pll"]).map((x) => x.ms)));
    }
  }
  console.log("normal solves:", normal, "of", solves.length - 5, "with a baseline");
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    const strip = (r: Rec) => ({ id: r.id, sessionId: r.sessionId, method: r.method, startMethod: r.startMethod, stopMethod: r.stopMethod, timerStartedAt: r.timerStartedAt, firstMoveAt: r.firstMoveAt, timeToFirstMoveMs: r.timeToFirstMoveMs, endedAt: r.endedAt, timeMs: r.timeMs, scramble: r.scramble, scrambleMoves: r.scramble.trim().split(/\s+/), moves: r.moves.map((m: any) => ({ move: m.move, timestamp: m.timestamp ?? m.relativeMs, relativeMs: m.relativeMs })), reducedMoves: [], moveCount: r.moveCount, tps: r.tps, cfop: r.cfop, roux: r.roux, lbl: r.lbl, rouxDetailVersion: r.rouxDetailVersion, stagesVersion: r.stagesVersion, isDNF: r.isDNF });
    const pick = [1, 2, 4, 7, 9, 13, 16];
    writeFileSync(`${outDir}/solves.json`, JSON.stringify(Object.fromEntries(pick.map((n) => [`s${n}`, strip(solves[n - 1])])), null, 1));
    writeFileSync(`${outDir}/facts.json`, "[\n" + facts.map((f) => JSON.stringify(f)).join(",\n") + "\n]\n");
    const expected: any = {};
    for (const n of pick) {
      const f = facts[n - 1];
      const prior = show(n, facts.slice(0, n - 1), "prior");
      const others = facts.filter((_, i) => i !== n - 1);
      const loo = show(n, others, "LOO");
      const pack = (x: { b: Baselines; v: Verdict }) => ({ baselines: x.b, verdict: x.v, tones: stageTones(f, x.b), axis: axis(f, x.b), ghost: ghostTicks(x.b, ["cross", "f2l", "oll", "pll"]) });
      expected[`s${n}`] = { facts: f, idleSpans: idleSpans(solves[n - 1], f), asRecorded: pack(prior), asLatest: pack(loo) };
    }
    writeFileSync(`${outDir}/expected.json`, JSON.stringify(expected, null, 1));
    console.log("written to", outDir);
  }
}
