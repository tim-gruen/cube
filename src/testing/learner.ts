/**
 * A made-up solver who learns: the hidden skills of `human.ts`, each getting
 * better with practice that fits it, worse again when left alone. For running
 * the coach over weeks and seeing whether following it pays
 * (docs/coach/07-simulated-learners.md). DEV ONLY.
 *
 * HOW FAST PEOPLE LEARN IS NOT KNOWN. Every number about learning here is an
 * assumption: that a skill closes a fixed share of what is left to its floor
 * with each minute (diminishing returns), which drill reaches which skill, and
 * how much. Only the rate of plain solving has something real behind it: one
 * solver's 3,500 solves from 23.4 s to 18.7 s. So the rates are drawn anew,
 * and widely, for every learner (`ratesOf`), some drills do nothing at all for
 * some, and only what holds across them may be believed.
 *
 * The sizes are in seconds a solve through `weightOf`, so what a learner is
 * really losing most on is known. The coach is never told.
 */

import { TURN_ALLOWANCE_MS } from "../logic/insights/types";
import { F2L_CASES } from "@wodzik/cubecore/cfop";
import type { Slot } from "../logic/insights/types";
import { FLOW_MS } from "../logic/algDrill/lastTurn";
import { casesOf } from "../logic/coach/cases";
import type { CoachAttempt, DrillTry } from "../logic/coach/progress";
import { type SkillId, type SolveMark, type StoredBlock } from "../logic/coach/types";
import { type HumanSkills, type Nature, gapFor, humanAt, weightOf } from "./human";
import { SLOTS, type Rng } from "./madeSolve";

export interface Rates {
  /** Share of what is left that one timed solve closes, of every skill. */
  solve: number;
  /** … that a minute of a fitting drill closes. */
  drill: number;
  /** Share of what is not yet settled that is lost in a day without practice. */
  forget: number;
  /** By family of drills: how well this learner takes to it; 0: does nothing. */
  fits: Record<string, number>;
}

const FAMILIES = ["cross", "first-pair", "two-pairs", "lookahead", "slots", "drill", "fix", "recog", "alike", "last-turn", "clean"];
export const familyOf = (skill: SkillId) => skill.split(":")[0];
const between = (r: Rng, lo: number, hi: number) => lo * (hi / lo) ** r.next();

/** One learner's rates, spread over more than a power of ten where nothing is known. */
export function ratesOf(r: Rng, dead = 0.15): Rates {
  return {
    solve: between(r, 0.00008, 0.0004),
    drill: between(r, 0.002, 0.03),
    forget: between(r, 0.01, 0.08),
    fits: Object.fromEntries(FAMILIES.map((f) => [f, r.next() < dead ? 0 : between(r, 0.4, 2.5)])),
  };
}

/** Which hidden skills a drill reaches, and how well (1: it is what the drill is for). An assumption. */
export function reaches(skill: SkillId): Record<string, number> {
  const [a, b, ...c] = skill.split(":");
  const all = (kind: "oll" | "pll", by: number) => Object.fromEntries(casesOf(kind).map((x) => [`see:${kind}:${x.name}`, by]));
  const looks = (by: number) => Object.fromEntries(SLOTS.map((s) => [`look:${s}`, by]));
  const pairs = (by: number) => Object.fromEntries(F2L_CASES.map((x) => [`f2l:${x.id}`, by]));
  if (skill === "cross") return { "cross-stop": 1, "cross-moves": 0.5, "turn:cross": 0.15 };
  if (skill === "first-pair") return { "first-pair": 1, "cross-stop": 0.3 };
  if (skill === "first-corner" || skill === "first-edge") return { "first-pair": skill === "first-edge" ? 0.8 : 0.6, "cross-stop": 0.3 };
  if (skill === "two-pairs") return { ...looks(0.5), "first-pair": 0.4, "cross-stop": 0.2 };
  if (skill === "lookahead") return { ...looks(0.8), inside: 0.4 };
  if (skill === "slots:moves") return { choice: 1, inside: 0.4, ...pairs(0.15) };
  if (skill === "slots:all") return { "turn:f2l": 0.3, inside: 0.4, ...pairs(0.1) };
  if (a === "slots") return { ...Object.fromEntries((b.split("+") as Slot[]).map((s) => [`look:${s}`, 0.6])), "turn:f2l": 0.1, ...pairs(0.1) };
  if (a === "drill") return b === "f2l" ? { [`f2l:${c.join(":")}`]: 3 } : { [`${b}:${c.join(":")}`]: 3, [`see:${b}:${c.join(":")}`]: 1, "turn:ll": 0.03 };
  if (a === "fix") return { [`wrong:${b}:${c.join(":")}`]: 3, [`${b}:${c.join(":")}`]: 1 };
  if (a === "recog") return { [`see:${b}`]: 1, ...all(b as "oll" | "pll", 0.4) };
  if (a === "alike") return Object.fromEntries(c.join(":").split("+").filter(Boolean).flatMap((n) => [[`wrong:${b}:${n}`, 1], [`see:${b}:${n}`, 1]]));
  if (skill === "last-turn") return { "last-u": 1, auf: 0.4 };
  if (skill === "clean") return { slips: 0.4, big: 0.4 };
  // drills other branches are building, by the names they have there: ready for the comparison of plans once they are in
  if (a === "ll-flow") return b === "pll" ? { "see:pll": 1, ...all("pll", 0.4) } : { "see:oll": 1, ...all("oll", 0.4) };
  if (a === "turns") return { "turn:f2l": 0.3, "turn:ll": 0.2 };
  return {};
}

export interface Learner {
  /** Now. */
  skills: HumanSkills;
  /** What stays without practice: follows slowly. */
  settled: HumanSkills;
  floor: HumanSkills;
  rates: Rates;
  practised: Set<string>;
  /** How this one waits and turns; none: as human.ts has it. */
  nature?: Nature;
}

export function learner(skills: HumanSkills, rates: Rates, nature?: Nature): Learner {
  const best = humanAt(9_000);
  const floor = Object.fromEntries(Object.entries(skills).map(([k, v]) => [k, best[k] === undefined || k === "tired" || k === "slip-ms" ? (k === "slip-ms" ? v : 0) : Math.min(best[k], v * 0.9)]));
  return { skills: { ...skills }, settled: { ...skills }, floor, rates, practised: new Set(), nature };
}

const close = (l: Learner, k: string, dose: number) => {
  if (!(k in l.skills) || dose <= 0) return;
  l.skills[k] = l.floor[k] + (l.skills[k] - l.floor[k]) * Math.exp(-dose);
};
const doseOf = (l: Learner, skill: SkillId) => l.rates.drill * (l.rates.fits[familyOf(skill)] ?? 1);

export function drillFor(l: Learner, skill: SkillId, minutes: number): void {
  for (const [k, by] of Object.entries(reaches(skill))) {
    close(l, k, doseOf(l, skill) * by * minutes);
    l.practised.add(k);
  }
}
/** Which drill a mark in a timed solve stands for; solves without one train nothing in particular. */
const MARK_TRAINS: Partial<Record<SolveMark | "f2l_inside" | "f2l_turns", SkillId>> = { cross_flow: "cross", first_pair: "first-pair", f2l_flow: "lookahead", f2l_stops: "lookahead", f2l_inside: "lookahead", f2l_turns: "slots:moves", clean: "clean" };
/** `drilled`: what was practised just before; the last layer has one mark for several drills. */
export const trainedBy = (mark: SolveMark, drilled: SkillId | null): SkillId | null => (mark === "last_layer" ? (drilled && /^(recog|alike|ll-flow)/.test(drilled) ? drilled : "recog:oll") : (MARK_TRAINS[mark] ?? null));
/** Solves that ask for one thing (their mark) train it on: a quarter as well as the drill. */
const ASKED = 0.25;
const SOLVE_MINUTES = 0.85;
export function solveOnce(l: Learner, focus: SkillId | null): void {
  for (const k of Object.keys(l.skills)) close(l, k, l.rates.solve * (k.startsWith("turn:") ? 0.6 : 1));
  if (focus) drillFor(l, focus, SOLVE_MINUTES * ASKED);
}
/** A night: what was not practised goes back a little to what is settled, and that follows. */
export function night(l: Learner): void {
  for (const k of Object.keys(l.skills)) {
    if (!l.practised.has(k)) l.skills[k] += (l.settled[k] - l.skills[k]) * l.rates.forget;
    l.settled[k] += (l.skills[k] - l.settled[k]) * 0.1;
  }
  l.practised.clear();
}

/** Mean ms a solve over the learner's floors: what is left to win, and the measure of progress. */
export const leftOver = (l: Learner): number => Object.keys(l.skills).reduce((a, k) => a + (l.skills[k] - l.floor[k]) * weightOf(k, l.skills), 0);
/** ms a solve that a minute of this drill wins now. */
export const gainOf = (l: Learner, skill: SkillId): number => Object.entries(reaches(skill)).reduce((a, [k, by]) => a + (k in l.skills ? doseOf(l, skill) * by * (l.skills[k] - l.floor[k]) * weightOf(k, l.skills) : 0), 0);

/** Everything there is a drill for: what the oracle and the blind one choose from. */
export const MENU: SkillId[] = ["cross", "first-pair", "two-pairs", "lookahead", "slots:moves", "slots:all", "slots:BR+BL", ...SLOTS.map((s): SkillId => `slots:${s}`), "ll-flow", "recog:oll", "recog:pll", "last-turn", "clean", ...(["oll", "pll"] as const).flatMap((k) => casesOf(k).map((c): SkillId => `drill:${k}:${c.name}`)), ...F2L_CASES.map((c): SkillId => `drill:f2l:${c.id}`)];

// ─── tries of a drill, as the app would have saved them ───

const WAIT = 0.65;
/** Seen on a picture and answered with a turn: slower than in a solve, where the last turns already show it. */
const PICTURE_MS = 200;

/** A block's tries by a solver of these skills. In a drill people are as quick as in a solve (an assumption). */
export function triesFor(block: StoredBlock, s: HumanSkills, r: Rng, at: number): { attempts: CoachAttempt[]; drill: DrillTry[] } {
  const { spec } = block;
  const attempts: CoachAttempt[] = [];
  const drill: DrillTry[] = [];
  const wait = (ms: number) => Math.round(r.spread(gapFor(ms), WAIT));
  /** The longest stop of a cross this long: longer crosses have more to see. */
  const crossStop = (moves: number) => (r.next() < 0.55 * Math.min(1, moves / 6) ? wait(s["cross-stop"] / 0.55) : Math.round(r.spread(260, 0.3)));
  const looks = SLOTS.reduce((a, x) => a + s[`look:${x}`], 0) / 4;
  const pair = () => {
    const c = r.pick(F2L_CASES);
    const moves = Math.max(3, Math.round(8.3 + r.normal() * 2.2)) + (r.next() < s.choice / 4 ? 4 : 0);
    const inside = r.next() < 0.5 ? r.spread(s.inside * 2, 0.8) : 0;
    return { moves, inside, ms: moves * r.spread(s["turn:f2l"], 0.1) * 1.05 + (s[`f2l:${c.id}`] ?? 0) + inside };
  };
  for (let i = 0; i < block.target; i++) {
    const base = { endedAt: at + (i + 1) * 20_000, face: "U", targetLength: 0, timeMs: 5000, moveCount: 8, isDNF: false } as CoachAttempt;
    if (spec.type === "cross") attempts.push({ ...base, type: "cross", targetLength: spec.level, moveCount: spec.level + Math.max(0, Math.round((s["cross-moves"] - 6) * 0.6 + r.normal() * 1.3)), longestPauseMs: crossStop(spec.level) });
    else if (spec.type === "cross-pair" || spec.type === "cross-pairs")
      attempts.push({ ...base, type: spec.type, targetLength: spec.level, longestPauseMs: crossStop(spec.level), firstPair: { waitMs: wait(s["first-pair"]) } as CoachAttempt["firstPair"], ...(spec.type === "cross-pairs" ? { secondPair: { waitMs: wait(looks) } as CoachAttempt["secondPair"] } : {}) });
    else if (spec.type === "cross-corner" || spec.type === "cross-edge") attempts.push({ ...base, type: spec.type, targetLength: spec.level, passed: r.next() < (spec.type === "cross-corner" ? 0.85 : 0.75) - (spec.level - 3) * 0.07 });
    else if (spec.type === "cross-along" || spec.type === "cross-bottom") attempts.push({ ...base, type: spec.type, targetLength: spec.level, passed: r.next() < 0.7 });
    else if (spec.type === "lookahead") attempts.push({ ...base, type: "lookahead", ...(spec.step && spec.step !== "beat" && { step: spec.step }), passed: r.next() < 0.7 });
    else if (spec.type === "f2l") {
      const ps = spec.slots.map((x, k) => ({ ...pair(), look: k ? wait(s[`look:${x}`]) : 0 }));
      attempts.push({ ...base, type: "f2l", slots: spec.slots, moveCount: ps.reduce((a, p) => a + p.moves, 0), timeMs: Math.round(ps.reduce((a, p) => a + p.ms + p.look, 0)), pairStops: { longestMs: Math.round(Math.max(...ps.map((p) => p.inside + TURN_ALLOWANCE_MS))), evenMs: Math.round(s["turn:f2l"]), of: ps.length, stops: [] } });
    } else if (spec.type === "recog") {
      const c = r.pick(casesOf(spec.kind));
      attempts.push({ ...base, type: spec.kind, virtual: true, recognitionMs: PICTURE_MS + wait(s[`see:${spec.kind}`] + (s[`see:${spec.kind}:${c.name}`] ?? 0)) });
    } else if (spec.type === "ll-flow") {
      const kind = spec.into ?? "oll";
      const c = r.pick(casesOf(kind));
      const t = { waitMs: wait(s[`see:${kind}`] + (s[`see:${kind}:${c.name}`] ?? 0)) };
      attempts.push(spec.into ? { ...base, type: "ll-flow-pll", pllFlow: t as CoachAttempt["pllFlow"] } : { ...base, type: "ll-flow", flow: t as CoachAttempt["flow"] });
    } else if (spec.type === "last-turn") attempts.push({ ...base, type: "last-turn", passed: r.spread(gapFor(s["last-u"]), WAIT) <= FLOW_MS });
    else if (spec.type === "alike") attempts.push({ ...base, type: "ll-alike", slot: spec.kind, caseName: r.pick(spec.cases.length ? spec.cases : casesOf(spec.kind).map((c) => c.name)), passed: r.next() < 0.85 });
    else if (spec.type === "drill") {
      const extra = s[`${spec.kind}:${spec.name}`] ?? 0;
      const moves = spec.kind === "f2l" ? 8 : (casesOf(spec.kind).find((c) => c.name === spec.name)?.length ?? 11);
      // a slow one before each that counts
      if (spec.alternate) drill.push({ ms: 9_000, wrong: false });
      drill.push({ ms: Math.round(r.spread(moves * s[spec.kind === "f2l" ? "turn:f2l" : "turn:ll"] * 1.15 + extra, 0.14)), wrong: r.next() < 0.06 + (s[`wrong:${spec.kind}:${spec.name}`] ?? 0) });
    } else if (spec.type !== "solves") {
      // a kind of drill this file does not know yet: like the lookahead drill, 7 in 10
      attempts.push({ ...base, type: (spec as { type: CoachAttempt["type"] }).type, passed: r.next() < 0.7 });
    }
  }
  return { attempts, drill };
}
