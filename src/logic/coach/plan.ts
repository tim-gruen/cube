/**
 * Today's practice. Rules of thumb throughout ([P] in docs/coach/01-research.md):
 * how much a week of practice moves is not known, so the plan ranks, it does
 * not promise.
 *
 * ONE WEAKNESS A DAY, in two steps: a drill that has nothing else in it, then
 * timed solves that ask for the same thing (their mark, logic/focusSet). A
 * drill counts when it shows in a solve, and one thing to think of is as much
 * as a solve has room for. More time makes the two longer, not more; only 45
 * minutes leave room for a short second drill, of another stage. Where no mark
 * fits (a single case, the speed of turning), or the solver is already where
 * it stops tightening, the solves are normal ones with something to keep in
 * mind. Mistakes are trained by what they were (practice/mistakes): the drill
 * for that cause, then solves that count when nothing went wrong.
 *
 * Beside it, a case that takes two algorithms is learned with one, three or
 * four minutes a day, one case at a time (lessons.ts).
 *
 * Which weakness: every part of the solve that is over the goal has a REACH,
 * the seconds you could plausibly get there soon: not more than its gap; what
 * separates your average from your own fastest quarter, or a third of the
 * gap where that is more. A stage within 20 % of its goal counts half. A
 * finding about the same thing lifts it to most of what it costs: that is a
 * habit your own solves prove, while the goal's parts are typical values, and
 * everybody a few seconds above it is over in turning and pauses. OLL and PLL
 * both seen late are one weakness: the same look ahead, the same mark.
 * Seeing the OLL late in general
 * is trained from the last pair on, a few cases seen late are trained alone.
 * F2L has three reasons (pauses, moves, turning speed) and only the largest
 * is trained: three at once is none.
 *
 * What your own solves prove comes before what a typical value suggests. When
 * nothing is proven the day is F2Ls to a beat, and says that it is a default:
 * from 15 to 12 s most of the time is won by stopping less in F2L
 * (01-research.md 2.1). Turning F2Ls faster is only offered to somebody whose
 * solves show slow turning, and only once the pauses are gone or the average
 * is under FAST_MS: before that it teaches fast turns with a stop after them.
 *
 * Which marks: a step from your own average towards the goal, a fifth of the
 * way, and 6 in 10 of the tries. Never at the average the page names beside
 * it, or solving as always would pass (`firstMark`; both are gaps as a cuber
 * counts them). An algorithm alone is measured against itself: the first five
 * tries set its mark, in a solve it takes far longer. Passed on two days: the
 * mark moves on. Not half of it: it comes back. In between: again. With too
 * few solves to go by, half as much again as the goal.
 *
 * A PLL seen late is trained from pictures first. Once those are fast enough
 * for the goal and the solves still are not, what is left is the change from
 * the OLL, and that is trained.
 *
 * Staying with it: the weakness stays for up to two weeks while it is worth at
 * least 60 % of the largest reach. After two weeks it rests for one, however
 * large it still is: a drill that has not moved it by then is not made better
 * by the same again. The second subject changes from day to day.
 *
 * Pure.
 */

import { LEVEL_MOVES, LEVEL_PARTS, type Level } from "../insights/levels";
import { GAP_TARGETS } from "../insights/gapTargets";
import { type Slot, TURN_ALLOWANCE_MS } from "../insights/types";
import { blockTitle, markTarget } from "../focusSet/focusSet";
import { goalById } from "../focusSet/goals";
import type { DrillKind } from "./cases";
import { type CaseItem, type Finding, CASE_WINDOW_SOLVES, HABIT_WINDOW, caseCosts } from "./findings";
import { type Gap, currentRows, dayOf, targetParts, waitBefore } from "./goal";
import type { CoachAttempt } from "./progress";
import type { Limit } from "../checkup/types";
import { type SolveSpec, isF2lTry, isPassed, isTry, solveTry } from "./progress";
import { MAIN_SHARE } from "./f2lFindings";
import { slotNames } from "./rows";
import { type Lesson, lessonOf, lessonSkill, wentWell } from "./lessons";
import { mean, winsor } from "./stats";
import type { Report } from "../f2lPatterns/patterns";
import { drillSetup, drillText, efficiencyText } from "../f2lPatterns/words";
import { GOOD, STEP_HOW, type Step, TRIES } from "../lookahead/steps";
import { type PracticeRef, caseText, howTo, refOf, skillOf } from "../practice/howTo";
import { mistakeCause } from "../practice/mistakes";
import { defaultSets } from "../algDrill/alikes";
import { TRIES as TURN_TRIES } from "../turning/judge";
import { type BlockSpec, type CoachRow, PART_PHRASE, type PartId, type PlanMinutes, type SkillId, isSolves, type StoredBlock, type SolveMark, type StoredPlan } from "./types";

const ALL: Slot[] = ["FR", "FL", "BR", "BL"];
/** The focus stays at most this long, while it is worth this share of the best. */
export const FOCUS_DAYS = 14;
const STAY = 0.6;
/** Then something else, if there is anything, for this long. */
const REST_DAYS = 7;
/** How much of a finding's cost counts as within reach. */
const PROVEN = 0.8;
/** Of the tries: what a block asks for. */
const NEED = 0.6;
/** …and a mark so many pass anyway is none. */
const REACHED = 0.6;
/** The first mark: so much of the way from the average to the goal. */
const STEP = 0.2;
/** A proven weakness worth this much a solve goes before the default. */
const PROVEN_MS = 150;
/** From this average on, faster turning in F2L is worth a day although there are pauses. */
const FAST_MS = 13_000;
/** A drill without a limit: nobody takes a minute for one algorithm. */
const ANY_SPEED_MS = 60_000;
/** Fewer tries say nothing about a mark. */
const FEWEST = 8;

export interface PlanInput {
  day: string;
  minutes: PlanMinutes;
  level: Level;
  /** Newest first (mainRows). */
  rows: readonly CoachRow[];
  gap: Gap | null;
  findings: readonly Finding[];
  /** The F2L patterns the findings were made with. */
  f2l?: Report | null;
  /** Earlier days, any order. */
  history: readonly StoredPlan[];
  /** For marks from the trainers' own numbers. */
  attempts?: readonly CoachAttempt[];
  /** The step the lookahead drill is at; absent: to the beat. */
  step?: Step;
  /** What the last check-up named (services/checkup), while it holds. */
  limit?: Limit;
  /** Solves so far, when there is no gap yet. */
  solves: number;
  /** Solves the gap needs. */
  minSolves: number;
}

export interface Subject {
  skill: SkillId;
  part: PartId;
  /** cross, f2l, oll, pll, mistakes: one subject of each at most. */
  stage: string;
  reachMs: number;
  why: string;
  how: PracticeRef | null;
  /** The solver's own solves show it (a finding); else it is over the goal's typical value. */
  proven: boolean;
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** Waiting is stored over the turn allowance; a cuber counts the whole gap between two turns, and so does every sentence. */
const gapOfWait = (ms: number) => ms + TURN_ALLOWANCE_MS;
const quantile = (xs: readonly number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0;
};
/** Up to a tenth of a second. */
const tenth = (ms: number) => Math.ceil(ms / 100 - 1e-9) * 100;

/** Seeing the OLL or the PLL. */
const isSeeing = (skill: SkillId) => skill.startsWith("recog:") || skill.startsWith("ll-flow");
/** A check-up named it: a second, separate reason. It settles close calls and no more. A rule of thumb. */
const TESTED = 1.25;
/** Whether practising this works on what the check-up named. */
function isLimit({ skill, part }: Pick<Subject, "skill" | "part">, limit: Limit): boolean {
  const plan = part === "cross" || skill === "first-pair";
  const pairs = part === "f2l_wait" && !plan;
  const last = part === "auf" || part.endsWith("_recog");
  if (limit === "eyes") return plan || pairs || last;
  if (limit === "hands") return part.endsWith("_exec") || (part === "f2l_turn" && skill !== "slots:moves");
  return limit === "plan" ? plan : limit === "pairs" ? pairs : limit === "last" && last;
}

/** Tries of the picture exercise that say whether the PLLs are known by sight. */
const KNOWN_TRIES = 12;
/**
 * How fast this solver sees a PLL from a picture, when that is fast enough for
 * the goal and mostly right: then a late PLL in a solve is not the case but the
 * change from the OLL. Null: not so, or not known.
 */
function seesPllIn(attempts: readonly CoachAttempt[] = [], level: Level): number | null {
  const mine = attempts.filter((a) => a.type === "ll-see" && a.slot === "pll" && isTry(a)).sort((a, b) => b.endedAt - a.endedAt).slice(0, 2 * KNOWN_TRIES);
  const right = mine.filter((a) => a.passed && a.recognitionMs !== undefined).map((a) => a.recognitionMs!);
  if (mine.length < KNOWN_TRIES || right.length < mine.length * 0.8) return null;
  const ms = mean(winsor(right));
  return ms <= tenth(gapOfWait(targetParts(LEVEL_PARTS[level]).pll_recog)) ? ms : null;
}

/** What could be trained, the most reachable first. */
export function subjectsOf(input: Pick<PlanInput, "gap" | "findings" | "f2l" | "rows" | "level" | "limit" | "attempts">): Subject[] {
  const { gap, findings, rows, level } = input;
  if (!gap) return [];
  const part = (id: PartId) => gap.parts.find((p) => p.id === id)!;
  const near = (id: string) => gap.stages.find((s) => s.id === id)?.near ?? false;
  const found = (...ids: string[]) => findings.find((f) => ids.some((id) => f.id.startsWith(id)));
  const reach = (over: number, own: number, stage: string) => Math.max(0, Math.min(over, Math.max(own, over / 3))) * (near(stage) ? 0.5 : 1);
  const lift = (ms: number, f: Finding | undefined) => (f ? Math.max(ms, f.effectMs * PROVEN) : ms);
  const asGap = (id: PartId, ms: number) => (id.endsWith("_recog") ? gapOfWait(ms) : ms);
  const against = (id: PartId) => `${PART_PHRASE[id][0].toUpperCase()}${PART_PHRASE[id].slice(1)} takes you ${s1(asGap(id, part(id).nowMs))}. Sub-${level} has ${s1(asGap(id, part(id).goalMs))}.`;
  const out: Subject[] = [];
  /** `how` of the finding, where it is trained by the same drill; else what the skill stands for. */
  const add = (s: Omit<Subject, "how" | "proven">, f?: Finding) => out.push({ ...s, proven: !!f, how: f?.how && f.skill === s.skill ? f.how : refOf(s.skill) });

  const cross = part("cross");
  const fc = found("cross-", "planning");
  add({ skill: "cross", part: "cross", stage: "cross", reachMs: lift(reach(cross.overMs, cross.nowMs - cross.bestMs, "cross"), fc), why: fc?.title ?? against("cross") }, fc);

  // F2L: the largest of the three that the solves prove, else the default
  const wait = part("f2l_wait");
  const turn = part("f2l_turn");
  const first = found("first-pair");
  const slots = found("slots:");
  const slow = gap.averageMs <= FAST_MS || wait.overMs <= 0 ? found("f2l-speed") : undefined;
  const own = turn.nowMs - turn.bestMs;
  // where the pauses are, before how much they add up to
  const late = first ?? found("late:") ?? found("part:f2l_wait", "rotations");
  const waiting = reach(gap.f2l.pausesMs, wait.nowMs - wait.bestMs, "f2l");
  const pauses = late ? lift(waiting, late) : 0;
  const extra = found("turns:case", "turns:stuck", "choice", "f2l-moves");
  const moves = extra ? lift(reach(gap.f2l.movesMs, own, "f2l"), extra) : 0;
  const speed = slots || slow ? lift(reach(gap.f2l.speedMs, own, "f2l"), slots ?? slow) : 0;
  if (!late && !extra && !slots && !slow) {
    if (wait.overMs > 0) add({ skill: "lookahead", part: "f2l_wait", stage: "f2l", reachMs: waiting, why: `No single habit stands out in your solves. On the way to sub-${level} most of the time is won by not stopping in F2L, so that is where we start.` });
  } else if (late && pauses >= moves && pauses >= speed) {
    // what the finding names: the first pair, one slot, whole-cube turns, stops inside the pairs; else looking ahead
    add({ skill: late.skill ?? "lookahead", part: "f2l_wait", stage: "f2l", reachMs: pauses, why: late.title }, late);
  } else if (slots && speed >= moves) add({ skill: slots.skill!, part: "f2l_turn", stage: "f2l", reachMs: speed, why: slots.title }, slots);
  else if (moves > speed) {
    // one case is worth a day only where it is a good part of all the turns too many
    const f = extra && (extra.id === "f2l-moves" || extra.effectMs >= moves * MAIN_SHARE) ? extra : undefined;
    const e = input.f2l?.enough ? input.f2l.efficiency.solve : null;
    add({ skill: f?.skill ?? "slots:moves", part: "f2l_turn", stage: "f2l", reachMs: moves, why: f?.title ?? (e ? efficiencyText(e) : `Your F2L takes ${gap.f2l.moves.toFixed(0)} turns. ${gap.f2l.goalMoves} are enough for sub-${level}.`) }, f);
  }
  else add({ skill: "slots:all", part: "f2l_turn", stage: "f2l", reachMs: speed, why: slow!.title }, slow);

  for (const kind of ["oll", "pll"] as const) {
    const see = part(`${kind}_recog`);
    const exec = part(`${kind}_exec`);
    // some cases are slow, or all of them are seen late
    const f = found(`cases:${kind}`, `part:${kind}_recog`);
    const seeing = reach(see.overMs, see.nowMs - see.bestMs, kind);
    const turning = reach(exec.overMs, exec.nowMs - exec.bestMs, kind);
    // a whole set of cases cannot be drilled at once: the dearest three are what a week can reach
    const dear = caseCosts(rows, kind, level).filter((c) => c.n >= 3);
    const top3 = dear.slice(0, 3).reduce((a, c) => a + c.costMs, 0);
    const drill = Math.min(turning, top3);
    if (f || seeing >= drill || !dear.length) {
      // late whichever it is: the eyes come late, not the memory. That is trained where it happens, while the pair goes in.
      const sees = kind === "pll" && f?.how?.name === undefined && (f?.skill ?? "recog:pll") === "recog:pll" ? seesPllIn(input.attempts, level) : null;
      const skill = sees !== null ? "ll-flow:pll" : (f?.skill ?? (kind === "oll" ? "ll-flow" : "recog:pll"));
      const p: PartId = isSeeing(skill) ? `${kind}_recog` : `${kind}_exec`;
      add({ skill, part: p, stage: kind, reachMs: lift(Math.max(seeing, isSeeing(skill) ? 0 : drill), f), why: `${f?.title ?? against(p)}${sees === null ? "" : ` From a picture you need ${s1(sees)}, so it is the change from the OLL that holds you up.`}` }, f);
    } else add({ skill: `drill:${kind}:${dear[0].name}`, part: `${kind}_exec`, stage: kind, reachMs: drill, why: caseWhy(dear[0]) });
  }

  const seen = out.filter((s) => isSeeing(s.skill)).sort((a, b) => b.reachMs - a.reachMs);
  if (seen.length === 2) seen[0].reachMs += seen[1].reachMs;

  // only where the solves show it: the typical value alone is too small to give a day to
  const fa = found("part:auf");
  if (fa?.skill === "last-turn") add({ skill: "last-turn", part: "auf", stage: "auf", reachMs: lift(reach(part("auf").overMs, part("auf").nowMs - part("auf").bestMs, "pll"), fa), why: fa.title }, fa);

  const wrong = part("mistakes");
  const fm = found("mistakes", "turns:waste") ?? findings.find((f) => f.id === "disasters" && f.how?.id === "bad-solves");
  const cause = mistakeCause(rows.slice(0, HABIT_WINDOW));
  const how = fm?.how ?? cause.how;
  // an algorithm that goes wrong, turns taken back in F2L: each has its own drill
  out.push({ skill: skillOf(how) ?? "clean", part: "mistakes", stage: "mistakes", reachMs: lift(reach(wrong.overMs, 0, "mistakes"), fm), why: fm?.title ?? `Mistakes cost you ${s1(wrong.nowMs)} a solve, ${cause.words}.`, how, proven: !!fm });
  const ft = findings.find((f) => f.id.startsWith("fingers:") && f.skill);
  if (ft) add({ skill: ft.skill!, part: ft.part ?? "f2l_turn", stage: "fingers", reachMs: lift(0, ft), why: ft.title }, ft);
  // the tier goes by what the solves show; what a check-up named only sorts within it
  const tier = (s: Subject) => (s.proven && s.reachMs >= PROVEN_MS ? 2 : s.stage === "f2l" && !s.proven ? 1 : 0);
  return out
    .filter((s) => s.reachMs >= 30)
    .map((s) => ({ tier: tier(s), s: isLimit(s, input.limit ?? null) ? { ...s, reachMs: s.reachMs * TESTED } : s }))
    .sort((a, b) => b.tier - a.tier || b.s.reachMs - a.s.reachMs)
    .map((x) => x.s);
}
const caseName = (kind: string, name: string) => (kind === "pll" ? `${name} perm` : name);
const caseWhy = (c: CaseItem) => `${caseName(c.kind, c.name)} takes you ${s1(c.meanMs)}. No other ${c.kind.toUpperCase()} costs you more, for how often it comes up.`;

/** The mark after this history; null: no such block yet. */
function lastMark(mine: (b: StoredBlock) => boolean, history: readonly StoredPlan[]): { spec: BlockSpec; move: "on" | "back" | "stay" } | null {
  const all = [...history]
    .sort((a, b) => (a.day < b.day ? 1 : -1))
    .flatMap((p) => p.blocks.filter((b) => mine(b) && b.startedAt !== null && b.done >= b.target / 2).map((b) => ({ day: p.day, b })));
  if (!all.length) return null;
  const { b } = all[0];
  // how the mark was found makes no other exercise of it
  const plain = (x: BlockSpec) => JSON.stringify({ ...x, first: undefined });
  const same = all.filter((x) => plain(x.b.spec) === plain(b.spec));
  const passedDays = new Set(same.filter((x) => isPassed(x.b)).map((x) => x.day)).size;
  // under half of the passes asked, on a block taken seriously
  const poor = b.passed < (b.need * b.done) / b.target / 2;
  return { spec: b.spec, move: passedDays >= 2 ? "on" : poor ? "back" : "stay" };
}

/** The solver's own number × the move of the mark; never easier than now, never past the goal. */
function mark(last: ReturnType<typeof lastMark>, prev: number | undefined, fresh: number, goal: number): number {
  if (!last || prev === undefined) return tenth(fresh);
  const next = last.move === "on" ? prev * 0.93 : last.move === "back" ? prev * 1.1 : prev;
  // a stored tenth has to move by at least one
  const moved = last.move === "on" ? Math.min(prev - 100, Math.floor(next / 100) * 100) : last.move === "back" ? Math.max(prev + 100, tenth(next)) : prev;
  return Math.max(Math.min(goal, prev), moved);
}

/**
 * The mark of somebody who averages `avg`: a step towards the goal, in tenths,
 * and at least a tenth under the average as it is shown. There already: a
 * tenth under it.
 */
export function firstMark(avg: number, goal: number): number {
  const shown = Math.round(avg / 100) * 100;
  return Math.max(0, Math.min(shown - 100, Math.round((avg - Math.max(0, avg - goal) * STEP) / 100) * 100));
}
/** The same from single tries; too few: half as much again as the goal. */
const own = (xs: readonly number[], goal: number) => (xs.length >= FEWEST ? firstMark(mean(winsor(xs)), goal) : tenth(goal * 1.5));

/** Two things to make harder, one at a time: first the time comes down to its goal, then the crosses get longer. Back the other way round. */
function ladder(last: ReturnType<typeof lastMark>, prev: { max: number; level: number } | null, fresh: number, goal: number, levels: { first: number; min: number; max: number }): { max: number; level: number } {
  if (!last || !prev) return { max: mark(null, undefined, fresh, goal), level: levels.first };
  if (last.move === "on" && prev.max <= goal) return { ...prev, level: Math.min(levels.max, prev.level + 1) };
  if (last.move === "back" && prev.level > levels.min) return { ...prev, level: prev.level - 1 };
  return { ...prev, max: mark(last, prev.max, fresh, goal) };
}

/** Solves without any mistake to ask for: one more than usual. Most solves of most people have a turn taken back somewhere, so 6 in 10 would be a mark nobody reaches. */
function cleanNeed(rows: readonly CoachRow[], count: number): number {
  const most = Math.ceil(count * 0.6 - 1e-9);
  const now = rows.slice(0, 50);
  if (now.length < FEWEST) return most;
  return Math.min(most, Math.max(2, Math.round((count * now.filter((r) => r.parts.mistakes <= 0).length) / now.length) + 1));
}

const SLOTS_IN_WORDS: Record<string, string> = { "BR+BL": "both back slots", FR: "the front right slot", FL: "the front left slot", BR: "the back right slot", BL: "the back left slot" };

/**
 * The first pair one step at a time: when the shortest crosses with a whole
 * pair went badly, a corner and its edge come first, and one corner before
 * that; passed, it goes back up (logic/crossTraining/climb does the same in the
 * trainer itself). Null: the whole pair.
 */
function easierFirst(history: readonly StoredPlan[]): "first-corner" | "first-edge" | null {
  const last = lastMark((b) => ["first-pair", "first-edge", "first-corner"].includes(b.skill), history);
  if (last?.spec.type === "cross-pair") return last.move === "back" && last.spec.level <= 2 ? "first-edge" : null;
  if (last?.spec.type === "cross-edge") return last.move === "on" ? null : last.move === "back" && last.spec.level <= 3 ? "first-corner" : "first-edge";
  if (last?.spec.type === "cross-corner") return last.move === "on" ? "first-edge" : "first-corner";
  return null;
}

type Draft = Omit<StoredBlock, "id" | "skill" | "part" | "why" | "startedAt" | "done" | "passed">;

/** Tries that set the mark of an algorithm. */
const TUNE = 5;
/** Its mark once TUNE of them were right: under their average. Null: not yet, or it has one. `tries`: so far, oldest first. */
export function tuned(b: Pick<StoredBlock, "spec" | "need" | "target">, tries: readonly { ms: number; wrong: boolean }[]): { spec: BlockSpec; goal: string } | null {
  if (b.spec.type !== "drill" || !b.spec.first || b.spec.maxMs < ANY_SPEED_MS) return null;
  const right = tries.filter((t) => !t.wrong).map((t) => t.ms);
  if (right.length < TUNE) return null;
  const avg = mean(right);
  const maxMs = firstMark(avg, avg * 0.8);
  return { spec: { ...b.spec, maxMs, first: tries.length }, goal: `Your first ${TUNE}: ${s1(avg)}. Now under ${s1(maxMs)} without a mistake, in ${b.need} of ${b.target}` };
}

type DraftInput = Pick<PlanInput, "rows" | "level" | "history" | "attempts" | "step">;

/** Pauses in F2L are trained by the step of the drill the solver is at, and that says how. */
export const atStep = <T extends PracticeRef | null>(how: T, step: Step = "beat"): T | PracticeRef => (how?.id === "f2l-pauses" ? STEP_HOW[step] : how);

/** The drill for a skill, with its mark. `long`: from half an hour on. `how`: what the lookahead drill is set up for. */
export function draftBlock(skill: SkillId, input: DraftInput, long = false, how: PracticeRef | null = null): Draft {
  const { level, history } = input;
  const rows = input.rows.slice(0, 50);
  /** The solves the page's averages are made of. */
  const kept = currentRows(input.rows);
  /** The average wait before a pair, as shown; too few solves: half as much again as the goal. */
  const waitMark = (k: number, goal: number) => (kept.length >= FEWEST ? firstMark(gapOfWait(waitBefore(kept, k)), goal) : tenth(goal * 1.5));
  /** The same for the average wait before the OLL or the PLL. */
  const waitBeforeLL = (kind: "oll" | "pll", goal: number) => (kept.length >= FEWEST ? firstMark(gapOfWait(mean(kept.map((r) => r.parts[`${kind}_recog`]))), goal) : tenth(goal * 1.5));
  /** By the exercise's own tries where there are enough, but never easier than what the shown average asks for. */
  const underShown = (here: readonly number[], goal: number, solves: number) => (here.length >= FEWEST ? Math.min(own(here, goal), solves) : solves);
  const attempts = (input.attempts ?? []).filter((a) => isTry(a) && !a.hintUsed && !a.isDNF).sort((a, b) => b.endedAt - a.endedAt);
  if (skill === "first-pair") {
    const before = easierFirst(history);
    if (before) return draftBlock(before, input, long, how);
  }
  const followed = skill === "first-corner" ? "cross-corner" : skill === "first-edge" ? "cross-edge" : null;
  const last = lastMark((b) => followed ? b.spec.type === followed : b.skill === skill && (skill !== "first-pair" || b.spec.type === "cross-pair"), history);
  const bottom = mostFace(rows);
  const P = targetParts(LEVEL_PARTS[level]);
  /** So many tries in so many minutes: short, long. */
  const n = (few: [tries: number, minutes: number], many: [tries: number, minutes: number], share = NEED) => {
    const [target, minutes] = long ? many : few;
    return { target, need: Math.ceil(target * share - 1e-9), minutes };
  };
  const inOf = (x: { need: number; target: number }) => `in ${x.need} of ${x.target}`;
  const pairs = rows.flatMap((r) => r.pairs.filter((p) => p.ok));

  if (skill === "cross") {
    const prev = last?.spec.type === "cross" ? { max: last.spec.maxPauseMs, level: last.spec.level } : null;
    // all of a cross's waiting is mostly one stop
    const stops = rows.flatMap((r) => (r.cross.ok ? [gapOfWait(r.cross.pause)] : []));
    const { max, level: moves } = ladder(last, prev, Math.min(800, own(stops, 400)), 400, { first: 5, min: 3, max: 7 });
    const x = n([15, 8], [20, 11]);
    // like the cross trainer's own mark: a fixed number judges nothing where the shortest way is much shorter
    const maxMoves = moves + 1;
    return { title: `${x.target} crosses`, goal: `No stop over ${s1(max)} and at most one move more than the shortest way, ${inOf(x)}`, ...x, spec: { type: "cross", level: moves, bottom, maxPauseMs: max, maxMoves } };
  }
  if (skill === "first-corner" || skill === "first-edge") {
    const type = followed!;
    // passed on two days: longer crosses; not half of it: shorter ones
    const prev = last?.spec.type === type ? last.spec.level : null;
    const level = Math.min(6, Math.max(3, (prev ?? 3) + (last?.move === "on" ? 1 : last?.move === "back" ? -1 : 0)));
    const x = n([10, 7], [15, 10]);
    return { title: `${x.target} crosses with one ${skill === "first-corner" ? "corner" : "corner and its edge"}`, goal: `You know where ${skill === "first-corner" ? "the corner" : "it"} is after the cross, ${inOf(x)}`, ...x, spec: { type, level, bottom } };
  }
  if (skill === "first-pair") {
    const prev = last?.spec.type === "cross-pair" ? { max: last.spec.maxWaitMs, level: last.spec.level } : null;
    const here = attempts.flatMap((a) => (a.type === "cross-pair" && a.firstPair?.waitMs != null ? [a.firstPair.waitMs] : [])).slice(0, 30);
    const goal = GAP_TARGETS[level].first;
    const { max, level: moves } = ladder(last, prev, Math.min(2000, here.length >= FEWEST ? Math.min(own(here, goal), waitMark(0, goal)) : waitMark(0, goal)), goal, { first: 3, min: 2, max: 7 });
    const x = n([10, 8], [15, 12]);
    return { title: `${x.target} crosses with the first pair`, goal: `No stop over 0.5 s in the cross, first pair within ${s1(max)} of it, ${inOf(x)}`, ...x, spec: { type: "cross-pair", level: moves, bottom, maxPauseMs: 500, maxWaitMs: max } };
  }
  if (skill === "two-pairs") {
    const prev = last?.spec.type === "cross-pairs" ? { max: last.spec.maxSecondWaitMs, level: last.spec.level } : null;
    const here = attempts.filter((a) => a.type === "cross-pairs").slice(0, 30);
    const waits = (k: 0 | 1, goal: number) => {
      const tried = here.flatMap((a) => (k ? a.secondPair : a.firstPair)?.waitMs ?? []);
      return Math.min(2000, tried.length >= FEWEST ? own(tried, goal) : waitMark(k, goal));
    };
    const { first, pair } = GAP_TARGETS[level];
    const { max, level: moves } = ladder(last, prev, waits(1, pair), tenth(pair), { first: 2, min: 1, max: 6 });
    // what is tightened is the second wait; the first only has to stay what it is
    const maxWaitMs = tenth(Math.max(first, waits(0, first)));
    const x = n([10, 9], [14, 13], 0.6);
    return { title: `${x.target} crosses with two pairs`, goal: `No stop over 0.5 s in the cross, first pair within ${s1(maxWaitMs)} of it, second within ${s1(max)} of the first, ${inOf(x)}`, ...x, spec: { type: "cross-pairs", level: moves, bottom, maxPauseMs: 500, maxWaitMs, maxSecondWaitMs: max } };
  }
  if (skill === "lookahead") {
    const step = drillSetup(how).step ?? input.step ?? "beat";
    if (step !== "beat") {
      // without a clock an F2L takes a minute; as many, and as many passed, as a day of the drill is judged by (lookahead/steps)
      const x = { target: TRIES, need: GOOD, minutes: step === "find" ? 10 : 9 };
      return { title: `${x.target} F2Ls${drillText(how, step)}`, goal: `${step === "find" ? "No stop inside a pair" : "No stop from the first pair to the second and from the third to the last"} and no turns for nothing, ${inOf(x)}`, ...x, spec: { type: "lookahead", step } };
    }
    // the drill moves its own beat so that about 7 in 10 pass; a set asks for a little less
    const x = n([8, 9], [12, 13], 0.6);
    return { title: `${x.target} F2Ls${drillText(how)}`, goal: `No stop between pairs and no turns for nothing, ${inOf(x)}`, ...x, spec: { type: "lookahead" } };
  }
  if (skill.startsWith("slots:")) {
    const what = skill.slice(6);
    const whole = what === "moves" || what === "all";
    const slots = whole ? ALL : (what.split("+") as Slot[]);
    const prev = last?.spec.type === "f2l" ? last.spec.max : undefined;
    const x = whole ? n([8, 9], [12, 13]) : n([12, 8], [18, 12]);
    if (what === "moves") {
      const goal = LEVEL_MOVES[level].f2l;
      const now = kept.length >= FEWEST ? mean(kept.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0))) : goal * 1.5;
      const max = Math.round(prev === undefined ? Math.min(Math.round(now) - 1, now - Math.max(0, now - goal) * STEP) : Math.max(goal, prev + (last!.move === "on" ? -2 : last!.move === "back" ? 2 : 0)));
      return { title: `${x.target} F2Ls with fewer moves`, goal: `At most ${max} moves, ${inOf(x)}. Take your time`, ...x, spec: { type: "f2l", slots, bottom, mark: "moves", max } };
    }
    const same = attempts.filter((a) => isF2lTry(a, slots)).slice(0, 30).map((a) => a.timeMs);
    const slotOf = slotNames(rows).of;
    const mine = pairs.filter((p) => slots.includes(slotOf(p) as Slot));
    const look = mean(mine.map((p) => p.look));
    const goal = ((P.f2l_turn + P.f2l_wait) / 4) * slots.length;
    const fresh = same.length >= FEWEST ? own(same, goal) : mine.length >= FEWEST ? firstMark(mean(winsor(mine.map((p) => p.pause + p.turn))) * slots.length + look * (slots.length - 1), goal) : goal * 1.5;
    const max = mark(last, prev, fresh, tenth(goal));
    if (whole) return { title: `${x.target} fast F2Ls`, goal: `Cross to last pair in less than ${s1(max)}, ${inOf(x)}`, ...x, spec: { type: "f2l", slots, bottom, mark: "time", max } };
    return { title: `${x.target} times ${SLOTS_IN_WORDS[what] ?? what}`, goal: `In less than ${s1(max)}, ${inOf(x)}`, ...x, spec: { type: "f2l", slots, bottom, mark: "time", max } };
  }
  if (skill === "recog:oll" || skill === "recog:pll") {
    const kind = skill === "recog:oll" ? "oll" : "pll";
    const prev = last?.spec.type === "recog" ? last.spec.maxMs : undefined;
    const goal = tenth(gapOfWait(P[`${kind}_recog`]));
    const looks = (mine: (a: CoachAttempt) => boolean) => attempts.filter((a) => mine(a) && a.recognitionMs !== undefined).slice(0, 40).map((a) => a.recognitionMs!);
    const seen = looks((a) => a.type === "ll-see" && a.slot === kind && !!a.passed);
    const here = seen.length >= FEWEST ? seen : looks((a) => a.type === kind && !!a.virtual);
    const maxMs = mark(last, prev, underShown(here, goal, waitBeforeLL(kind, goal)), goal);
    // each means a whole algorithm: more than twenty in a row are turned, not looked at
    const x = n([20, 6], [20, 6]);
    return { title: `${x.target} ${kind.toUpperCase()}s to recognise`, goal: `The right algorithm, begun within ${s1(maxMs)}, ${inOf(x)}`, ...x, spec: { type: "recog", kind, bottom, maxMs } };
  }
  if (skill === "ll-flow:pll") {
    const prev = last?.spec.type === "ll-flow" ? last.spec.maxMs : undefined;
    const goal = tenth(GAP_TARGETS[level].pll);
    const here = attempts.flatMap((a) => (a.type === "ll-flow-pll" ? (a.pllFlow?.waitMs ?? []) : [])).slice(0, 30);
    const maxMs = mark(last, prev, Math.min(2500, underShown(here, goal, waitBeforeLL("pll", goal))), goal);
    const x = n([12, 7], [18, 11]);
    return { title: `${x.target} times from the OLL into the PLL`, goal: `No stop over ${s1(maxMs)} between the two, ${inOf(x)}`, ...x, spec: { type: "ll-flow", into: "pll", maxMs } };
  }
  if (skill === "ll-flow") {
    const prev = last?.spec.type === "ll-flow" ? last.spec.maxMs : undefined;
    const goal = tenth(GAP_TARGETS[level].oll);
    const here = attempts.flatMap((a) => (a.type === "ll-flow" ? (a.flow?.waitMs ?? []) : [])).slice(0, 30);
    const maxMs = mark(last, prev, Math.min(2500, underShown(here, goal, waitBeforeLL("oll", goal))), goal);
    const x = n([12, 7], [18, 11]);
    return { title: `${x.target} last pairs into the OLL`, goal: `No stop over ${s1(maxMs)} between the pair and the OLL, ${inOf(x)}`, ...x, spec: { type: "ll-flow", maxMs } };
  }
  if (skill.startsWith("drill:")) {
    const [, kind, ...rest] = skill.split(":") as [string, DrillKind, ...string[]];
    const name = rest.join(":");
    const prev = last?.spec.type === "drill" ? last.spec.maxMs : undefined;
    const goal = kind === "f2l" ? (LEVEL_PARTS[level].f2lTurn + LEVEL_PARTS[level].f2lInside) / 4 : P[`${kind}_exec`];
    const x = n([20, 7], [30, 10]);
    // alone it goes far faster than in a solve: the first tries of today say how fast
    if (prev === undefined || prev >= ANY_SPEED_MS)
      return { title: `${x.target} times ${caseName(kind, name)}`, goal: `The first ${TUNE} show how fast you are, then faster than that without a mistake, ${inOf(x)}`, ...x, spec: { type: "drill", kind, name, maxMs: ANY_SPEED_MS, first: TUNE } };
    const maxMs = mark(last, prev, prev, tenth(goal * 0.8));
    return { title: `${x.target} times ${caseName(kind, name)}`, goal: `Under ${s1(maxMs)} without a mistake, ${inOf(x)}`, ...x, spec: { type: "drill", kind, name, maxMs } };
  }
  if (skill.startsWith("learn:")) {
    const [, kind, ...rest] = skill.split(":") as [string, "oll" | "pll", ...string[]];
    const name = rest.join(":");
    // short: it comes back on other days. New: the first ones are read, and do not count as passed
    const again = wentWell(skill, history);
    const x = again ? { target: 8, need: 6, minutes: 3 } : { target: 12, need: 6, minutes: 4 };
    return { title: again ? `${caseText(kind, name)[0].toUpperCase()}${caseText(kind, name).slice(1)} again, from memory` : `Learn ${caseText(kind, name)}, one algorithm instead of two`, goal: `From memory without a mistake, ${inOf(x)}`, ...x, spec: { type: "drill", kind, name, maxMs: ANY_SPEED_MS, learn: again ? "again" : "new" } };
  }
  if (skill.startsWith("fix:")) {
    // it goes wrong, so it is not timed: a limit would ask for the very hurry that breaks it
    const [, kind, ...rest] = skill.split(":") as [string, DrillKind, ...string[]];
    const name = rest.join(":");
    const x = n([20, 7], [30, 10], 0.85);
    return { title: `${x.target} times ${caseName(kind, name)}, slowly`, goal: `Without a mistake, at any speed, ${inOf(x)}`, ...x, spec: { type: "drill", kind, name, maxMs: ANY_SPEED_MS, parts: true } };
  }
  if (skill.startsWith("alike:")) {
    const [, kind, ...rest] = skill.split(":") as [string, "oll" | "pll", ...string[]];
    const asked = rest.join(":").split("+").filter(Boolean);
    // two of the four G perms: all four, the drill has them as one set
    const cases = [...(defaultSets(kind).find((s) => asked.length > 1 && asked.every((c) => s.includes(c))) ?? asked)];
    const x = n([20, 6], [30, 9], 0.8);
    const names = cases.length > 2 && cases.every((c) => c[0] === "G") ? "the four G perms" : cases.length ? `${cases.join(" or ")}${kind === "pll" ? " perm" : ""}` : `${kind.toUpperCase()}s that look alike`;
    return { title: `${x.target} times ${names}, mixed`, goal: `The right algorithm at the first go, ${inOf(x)}`, ...x, spec: { type: "alike", kind, cases } };
  }
  if (skill === "last-turn") {
    const x = n([15, 5], [25, 8]);
    return { title: `${x.target} PLLs with the last turn`, goal: `The last turn without a stop before it, ${inOf(x)}`, ...x, spec: { type: "last-turn" } };
  }
  if (skill.startsWith("turns:")) {
    // ten slow, fifteen faster, five in an algorithm: the drill has its own order, longer days do not stretch it
    const name = skill.slice(6);
    const target = TURN_TRIES;
    const need = Math.ceil(target * NEED - 1e-9);
    return { title: `${target} times ${name}`, goal: `Evenly, first slowly and then faster, ${inOf({ need, target })}`, target, need, minutes: 5, spec: { type: "turns", sequence: name.split(" ") } };
  }
  // clean: solving is the drill
  const tries = n([8, 7], [12, 10]);
  const x = { ...tries, need: cleanNeed(rows, tries.target) };
  const spec: SolveSpec = { type: "solves", mark: "clean", maxMs: 0 };
  return { title: `${x.target} solves without a mistake, slower is fine`, goal: `${blockTitle(spec)}, ${inOf(x)}`, ...x, spec };
}

/** The mark that asks a timed solve for what a skill is about; null: there is none. */
export function markFor(skill: SkillId): Exclude<SolveMark, "any" | "time" | "clean"> | null {
  if (skill === "cross") return "cross_flow";
  if (skill === "first-pair" || skill === "first-corner" || skill === "first-edge") return "first_pair";
  if (skill === "lookahead" || skill === "two-pairs") return "f2l_flow";
  return isSeeing(skill) ? "last_layer" : null;
}

const lessonWhy = (l: Lesson, rows: readonly CoachRow[]) => {
  if (l.again) return l.since === null ? "You learned it, but in your last solves it took two algorithms again." : `Last practised ${l.since === 1 ? "yesterday" : `${l.since} days ago`}. What comes back after some days stays.`;
  const c = rows.filter((r) => r[l.kind].case === l.name && r[l.kind].steps);
  const two = c.filter((r) => r[l.kind].steps === 2).length;
  return two ? `It took you two algorithms ${two} of the last ${c.length} times.` : "Once more: it did not go well from memory yet.";
};

const SOLVE_MINUTES = 0.85;
/** The timed solves after a drill: with its mark, or normal ones where that has nothing to ask. */
function solvesAfter(focus: Subject, input: DraftInput, count: number): Draft & { skill: SkillId; why: string } {
  const minutes = Math.round(count * SOLVE_MINUTES);
  const cue = focus.how ? howTo(focus.how).cue : "";
  if (focus.part === "mistakes" && focus.skill !== "clean") {
    // whatever drill it was, what is wanted in the solves is that nothing goes wrong
    const need = cleanNeed(input.rows, count);
    const spec: SolveSpec = { type: "solves", mark: "clean", maxMs: 0 };
    return { skill: "solves:clean", title: `${count} timed solves`, goal: `${blockTitle(spec)}, in ${need} of ${count}`, target: count, need, minutes, spec, why: cue };
  }
  const what = markFor(focus.skill);
  const goal = what && goalById(what);
  if (what && goal) {
    const target = markTarget(goal, input.level);
    const now = input.rows.slice(0, 50).flatMap((r) => solveTry({ type: "solves", mark: what, maxMs: 0 }, r).value ?? []);
    const last = lastMark((b) => b.spec.type === "solves" && b.spec.mark === what, input.history);
    const prev = last?.spec.type === "solves" ? last.spec.maxMs : undefined;
    // there already: a mark everybody passes is none
    if (now.length < FEWEST || quantile(now, REACHED) > target) {
      // the mark is shown as a gap, and stored over the turn allowance where the row is
      const over = goal.target(input.level) - target;
      const fresh = now.length < FEWEST ? target * 1.5 : Math.max(target, firstMark(mean(winsor(now)) + over, target + over) - over);
      const spec: SolveSpec = { type: "solves", mark: what, maxMs: mark(last, prev, fresh, target) };
      const need = Math.ceil(count * NEED - 1e-9);
      return { skill: `solves:${what}`, title: `${count} timed solves`, goal: `${blockTitle(spec)}, in ${need} of ${count}`, target: count, need, minutes, spec, why: cue };
    }
  }
  return { ...normalSolves(count), skill: "solves", why: cue };
}
/** They have no pass mark: a time to beat turns them into another drill, and a dozen solves say nothing about an average. */
const normalSolves = (count: number): Draft => ({ title: `${count} normal solves`, goal: "Every solve counts", target: count, need: count, minutes: Math.round(count * SOLVE_MINUTES), spec: { type: "solves", mark: "any", maxMs: 0 } });

/** The colour most crosses were on (white when there are none). */
export function mostFace(rows: readonly CoachRow[]): string {
  const count = new Map<string, number>();
  for (const r of rows) if (r.face) count.set(r.face, (count.get(r.face) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "U";
}

/** The focus of the last days, and those that had their two weeks and rest now. */
function focusBefore(history: readonly StoredPlan[], day: string): { skill: SkillId | null; resting: Set<SkillId> } {
  const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
  const runs: { skill: SkillId; since: string; until: string }[] = [];
  for (const p of [...history].filter((x) => x.day < day && x.blocks.some((b) => b.startedAt !== null)).sort((a, b) => (a.day < b.day ? -1 : 1))) {
    const skill = p.blocks.find((b) => !isSolves(b.skill))?.skill;
    if (!skill) continue;
    const last = runs.at(-1);
    if (last?.skill === skill) last.until = p.day;
    else runs.push({ skill, since: p.day, until: p.day });
  }
  const now = runs.at(-1);
  // the run going on is counted up to today, one that ended up to its last day
  const worn = runs.filter((x) => days(x.since, x === now ? day : x.until) >= (x === now ? FOCUS_DAYS : FOCUS_DAYS - 1) && days(x.until, day) <= REST_DAYS);
  return { skill: now?.skill ?? null, resting: new Set(worn.map((x) => x.skill)) };
}

export function makePlan(input: PlanInput): StoredPlan {
  const { day, minutes, level, gap, history } = input;
  const block = (skill: SkillId, part: PartId | null, why: string, k: number, draft: Draft, how: PracticeRef | null = null): StoredBlock => ({ id: `${day}-${k}-${skill}`, startedAt: null, done: 0, passed: 0, ...draft, skill, part, why, ...(how && { how }) });

  if (!gap) {
    // nothing to go by yet: the solves the coach needs, a dozen at a time
    const target = Math.max(1, Math.min(12, input.minSolves - input.solves));
    return { day, minutes, level, blocks: [block("solves", null, "", 0, { ...normalSolves(target), title: `${target} solves` })] };
  }

  const subjects = subjectsOf(input);
  const before = focusBefore(history, day);
  const others = subjects.filter((s) => !before.resting.has(s.skill));
  const open = others.length ? others : subjects;
  const best = open[0];
  const kept = open.find((s) => s.skill === before.skill && s.reachMs >= best.reachMs * STAY);
  const chosen = kept ?? best;
  const focus = chosen && { ...chosen, how: atStep(chosen.how, input.step) };
  // a few minutes a day beside the weakness: a case is learned by coming back to it, not by a long day
  const lesson = lessonOf(day, input.rows.slice(0, CASE_WINDOW_SOLVES), history.filter((p) => p.day < day));
  // (in a quarter of an hour the solves make room for it)
  const count = minutes === 15 ? (lesson ? 5 : 8) : minutes === 30 ? 15 : 20;
  const learn = (k: number): StoredBlock[] => {
    if (!lesson) return [];
    const skill = lessonSkill(lesson);
    return [block(skill, `${lesson.kind}_exec`, lessonWhy(lesson, input.rows.slice(0, CASE_WINDOW_SOLVES)), k, draftBlock(skill, input), refOf(skill))];
  };
  if (!focus) return { day, minutes, level, blocks: [block("solves", null, "You are at your goal. Keep solving.", 0, normalSolves(count)), ...learn(1)] };

  const after = solvesAfter(focus, input, count);
  const blocks = [block(focus.skill, focus.part, focus.why, 0, draftBlock(focus.skill, input, minutes > 15, focus.how), focus.how), block(after.skill, focus.part, after.why, 1, after)];
  if (minutes === 45) {
    // of another stage; what was second last time steps back when something is worth nearly as much
    const lastDay = [...history].filter((p) => p.day < day && p.blocks.some((b) => b.startedAt !== null)).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
    const seenLast = new Set(lastDay?.blocks.slice(1).filter((b) => b.done > 0).map((b) => b.skill));
    const worth = (s: Subject) => s.reachMs * (seenLast.has(s.skill) ? 0.5 : 1);
    const second = subjects.filter((s) => s.stage !== focus.stage && s.skill !== focus.skill).sort((a, b) => worth(b) - worth(a))[0];
    if (second) blocks.push(block(second.skill, second.part, second.why, 2, draftBlock(second.skill, input, false, atStep(second.how, input.step)), atStep(second.how, input.step)));
  }
  blocks.push(...learn(blocks.length));
  return { day, minutes, level, blocks };
}

/** Another length or goal in the middle of the day: what was started stays. */
export function replan(old: StoredPlan, next: StoredPlan): StoredPlan {
  const started = old.blocks.filter((b) => b.startedAt !== null);
  const skills = new Set(started.map((b) => b.skill));
  const open = next.blocks.filter((b) => !skills.has(b.skill));
  const blocks = [...started, ...open];
  // ids stay unique whatever was merged
  return { ...next, blocks: blocks.map((b, k) => (b.startedAt !== null ? b : { ...b, id: `${next.day}-${k}-${b.skill}-${next.minutes}` })) };
}

export { dayOf };
