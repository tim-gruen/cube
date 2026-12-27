/**
 * Solvers with one fault who practise it, and whose fault is then cured, cured
 * by half, or not at all: does the review (coach/review) tell the three apart?
 * One fault for every kind of subject the plan can choose. Practice works at
 * once here, from the first evening on, which is the easiest case there is.
 * DEV ONLY.
 */

import { computeFacts } from "../logic/insights/facts";
import { rowOf } from "../logic/coach/rows";
import type { CoachRow, SkillId, StoredBlock, StoredPlan } from "../logic/coach/types";
import type { PracticeRef } from "../logic/practice/howTo";
import type { SolveRecord } from "../types/solve";
import { type HumanSkills, type Nature, humanAt, humanSolve, person, weightOf } from "./human";
import { SLOTS, rng } from "./madeSolve";
import { withHabits } from "./turningHabits";

const DAY = 86_400_000;
/** A Monday, in the evening. */
const START = Date.UTC(2026, 5, 1, 18);

export interface Fault {
  skill: SkillId;
  how: PracticeRef;
  /** The hidden skills that carry it, in equal parts, and what it costs a solve; `each`: that much more of the skill itself. */
  skills?: string[];
  ms?: number;
  each?: number;
  /** Turned this many times as slowly (testing/turningHabits). */
  slow?: Record<string, number>;
  /** Solves before the practice began, where 100 say too little: a case comes up in few of them. */
  before?: number;
}
export const FAULTS: Record<string, Fault> = {
  "stops in the cross": { skill: "cross", how: { id: "cross-stops" }, skills: ["cross-stop"], ms: 800 },
  "too many turns in the cross": { skill: "cross", how: { id: "cross-moves" }, skills: ["cross-moves"], ms: 500 },
  "wait before the first pair": { skill: "first-pair", how: { id: "first-pair" }, skills: ["first-pair"], ms: 800 },
  "the same, one corner first": { skill: "first-corner", how: { id: "first-corner" }, skills: ["first-pair"], ms: 800 },
  "wait before the second pair": { skill: "two-pairs", how: { id: "second-pair" }, skills: ["late:2"], ms: 600 },
  "waits before all pairs": { skill: "lookahead", how: { id: "f2l-pauses" }, skills: SLOTS.map((s) => `look:${s}`), ms: 800 },
  "wait before one slot": { skill: "lookahead", how: { id: "slot-unseen", slots: ["BL"] }, skills: ["look:BL"], ms: 600 },
  "one slot slow": { skill: "slots:BL", how: { id: "slot-slow", slots: ["BL"] }, skills: ["slow:BL"], ms: 500 },
  "both back slots slow": { skill: "slots:BR+BL", how: { id: "slot-slow", slots: ["BR", "BL"] }, skills: ["slow:BR", "slow:BL"], ms: 800 },
  "stops inside pairs": { skill: "slots:moves", how: { id: "pair-stop" }, skills: ["inside"], ms: 800 },
  "stops before the last turns": { skill: "slots:all", how: { id: "pair-end" }, skills: ["inside:late"], ms: 800 },
  "too many turns in F2L": { skill: "slots:moves", how: { id: "f2l-moves" }, skills: ["choice"], ms: 800 },
  "slow turning in F2L": { skill: "slots:all", how: { id: "f2l-speed" }, skills: ["turn:f2l"], ms: 800 },
  "seeing the OLL late": { skill: "ll-flow", how: { id: "oll-before" }, skills: ["see:oll"], ms: 600 },
  "seeing the PLL late": { skill: "recog:pll", how: { id: "pll-see" }, skills: ["see:pll"], ms: 600 },
  mistakes: { skill: "clean", how: { id: "mistakes-mixed" }, skills: ["slips"], ms: 800 },
  "turns taken back in F2L": { skill: "slots:moves", how: { id: "undo-inside" }, skills: ["slips"], ms: 800 },
  "wait before the last turn": { skill: "last-turn", how: { id: "auf-last" }, skills: ["last-u"], ms: 500 },
  "one PLL slow": { skill: "drill:pll:T", how: { id: "case-slow", kind: "pll", name: "T" }, skills: ["pll:T"], each: 1000, before: 400 },
  "one PLL goes wrong": { skill: "fix:pll:T", how: { id: "alg-wrong", kind: "pll", name: "T" }, skills: ["wrong:pll:T"], each: 0.5, before: 400 },
  "a slow sequence": { skill: "turns:R U R'", how: { id: "slow-turns", sequence: ["U", "R'"], within: ["R", "U", "R'"] }, slow: { "U R'": 1.6 } },
};
/** Of the fault, what is left once it is practised. */
export const LEFT = { cured: 0, half: 0.5, same: 1 } as const;
export type Outcome = keyof typeof LEFT;

/** Of practice in a week. */
export const EVENINGS = 5;
export const WEEKS = 4;
const AVERAGES = [12_000, 15_000, 18_000];

export interface Practice {
  /** Newest first. */
  before: CoachRow[];
  after: Record<Outcome, CoachRow[]>;
}

/** Evenings, Monday to Friday; 8 to 15 solves each that count. Time 0 is the first evening of practice. */
function solves(skills: HumanSkills, seed: number, nature: Nature | undefined, slow: Record<string, number> | undefined, evening: (n: number) => number, enough: (day: number, count: number) => boolean): CoachRow[] {
  const r = rng(seed);
  const out: SolveRecord[] = [];
  for (let e = 0; !enough(e, out.length); e++) {
    const form = 1 + r.normal() * 0.02;
    const count = 8 + Math.floor(r.next() * 8);
    for (let i = 0; i < count; i++) out.push(humanSolve(skills, r, { id: `${seed}-${e}-${i}`, sessionId: "human", endedAt: evening(e) + (20 + i) * 60_000, inSitting: i, dayForm: form * (i < 5 ? 1.02 : 1) }, nature));
  }
  const held = slow ? withHabits(out, { slow }).solves : out;
  return held.flatMap((s) => rowOf(computeFacts(s, undefined, null)!, s) ?? []).sort((a, b) => b.at - a.at);
}
const dayOfEvening = (e: number) => Math.floor(e / EVENINGS) * 7 + (e % EVENINGS);

export function practise(fault: Fault, seed: number, solverAt: (ms: number) => HumanSkills = humanAt, nature?: Nature): Practice {
  const calm = person(solverAt(AVERAGES[seed % 3]), rng(seed), 0.15);
  const with_ = (left: number) => {
    const s = { ...calm };
    for (const k of fault.skills ?? []) s[k] = (s[k] ?? 0) + (left * (fault.each ?? fault.ms! / fault.skills!.length / weightOf(k, calm)));
    return s;
  };
  const slow = (left: number) => fault.slow && Object.fromEntries(Object.entries(fault.slow).map(([k, v]) => [k, 1 + (v - 1) * left]));
  const after = (left: number, at: number) => solves(with_(left), seed * 7919 + at, nature, slow(left), (e) => START + dayOfEvening(e) * DAY, (e) => e >= EVENINGS * WEEKS);
  return {
    before: solves(with_(1), seed * 7919, nature, slow(1), (e) => START - (dayOfEvening(e) + 3) * DAY, (_, n) => n >= (fault.before ?? 100)),
    after: { cured: after(0, 1), half: after(0.5, 2), same: after(1, 3) },
  };
}

/** People who do not change: 36 evenings, then 28 on which they practise and look at the review. Newest first. `form`: how far a day is off, as a share. */
export function unchanged(seed: number, form: number, solverAt: (ms: number) => HumanSkills = humanAt, nature?: Nature): CoachRow[] {
  const r = rng(seed * 104_729 + form * 100);
  const skills = person(solverAt(AVERAGES[seed % 3]), rng(seed), 0.15);
  const out: SolveRecord[] = [];
  for (let d = -36; d < 28; d++) {
    const day = 1 + r.normal() * form;
    const count = 8 + Math.floor(r.next() * 8);
    for (let i = 0; i < count; i++) out.push(humanSolve(skills, r, { id: `${seed}-${d}-${i}`, sessionId: "human", endedAt: START + d * DAY + (20 + i) * 60_000, inSitting: i, dayForm: day * (i < 5 ? 1.02 : 1) }, nature));
  }
  return withHabits(out, {}).solves.flatMap((s) => rowOf(computeFacts(s, undefined, null)!, s) ?? []).sort((a, b) => b.at - a.at);
}
export const everyDay = (e: number) => e;

/** Its block on so many evenings, begun before the solves. `day`: which day the evening is on. */
export function plansOf({ skill, how }: Pick<Fault, "skill" | "how">, evenings: number, day = dayOfEvening): StoredPlan[] {
  return Array.from({ length: evenings }, (_, e): StoredPlan => {
    const at = START + day(e) * DAY;
    const block = { id: `${e}`, skill, how, part: null, title: "", why: "", goal: "", target: 10, need: 6, minutes: 9, spec: { type: "solves", mark: "any", maxMs: 0 }, startedAt: at, done: 10, passed: 6 } as StoredBlock;
    return { day: new Date(at).toISOString().slice(0, 10), minutes: 30, level: 12, blocks: [block] };
  });
}
/** Late on the last of so many evenings, and the solves there are by then. */
export function lookAfter(p: Practice, outcome: Outcome, evenings: number): { rows: CoachRow[]; now: number } {
  return lateOn([...p.after[outcome], ...p.before], evenings);
}
export function lateOn(rows: readonly CoachRow[], evenings: number, day = dayOfEvening): { rows: CoachRow[]; now: number } {
  const now = START + day(evenings - 1) * DAY + 5 * 3_600_000;
  return { now, rows: rows.filter((r) => r.at < now) };
}
