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
 * tries set its mark, in a solve it takes far longer. Passed: the next day
 * it is a step harder. Not half of it: it comes back. In between: again. With too
 * few solves to go by, half as much again as the goal.
 *
 * A PLL seen late is trained from pictures first. Once those are fast enough
 * for the goal and the solves still are not, what is left is the change from
 * the OLL, and that is trained.
 *
 * Staying with it: the weakness stays for one to two weeks. In the first week,
 * and until FOCUS_SOLVES timed solves were done with it, only something worth
 * far more takes its place (it has to be under 40 % of the largest reach),
 * then something worth more (60 %). After two weeks and those solves it rests
 * for a week, so that the solves can show whether it holds without the drill
 * (coach/review `later`), and a test whether it is kept (coach/kept). If not,
 * it goes first again. A drill that keeps failing need not wait for the
 * solves; and where the part got better but the solves stayed as they were for
 * 300, it is another part's turn. The second subject changes from day to day.
 * What the solver said stopped them (coach/session) picks the exercise for a
 * week. A weakness with easier exercises in front of it: coach/ladder.
 *
 * Nothing changes: after 4 days and 60 solves without a clear change (review
 * `stuck`) the exercise is made smaller, not repeated (practice/howTo
 * `easier`); after 4 more days without one it is another weakness's turn. Both
 * are said. The numbers are ours: 60 solves on each side show a change of
 * about 0.15 s in one wait, fewer show nothing.
 *
 * Crosses grow before their time shrinks: a longer cross is what a solve asks
 * for, a shorter time only once the length is near a real one (6 moves).
 *
 * From half an hour on there are five minutes for one slow algorithm, if one
 * is proven slow and costs CASE_MS a solve; the two dearest take turns.
 *
 * Pure.
 */

import { LEVEL_MOVES, LEVEL_PARTS, type Level } from "../insights/levels";
import { GAP_TARGETS } from "../insights/gapTargets";
import { type Slot, TURN_ALLOWANCE_MS } from "../insights/types";
import { blockTitle, markTarget } from "../focusSet/focusSet";
import { goalById } from "../focusSet/goals";
import type { DrillKind } from "./cases";
import { type CaseItem, type Finding, CASE_WINDOW_SOLVES, HABIT_WINDOW, MIN_CASE_TIMES, caseCosts } from "./findings";
import { type Gap, currentRows, dayOf, targetParts, waitBefore } from "./goal";
import type { CoachAttempt } from "./progress";
import type { Limit } from "../checkup/types";
import type { Says } from "../checkup/verdict";
import { type SolveSpec, isF2lTry, isPassed, isTry, solveTry } from "./progress";
import { MAIN_SHARE } from "./f2lFindings";
import { slotNames } from "./rows";
import { type Lesson, lessonOf, lessonSkill, wentWell } from "./lessons";
import { mean, winsor } from "./stats";
import { familyOf, isPoor, isPractice, stepOf } from "./ladder";
import { lostSkills, testFor } from "./kept";
import { topicOf } from "./review";
import { toldAbout } from "./session";
import type { Report } from "../f2lPatterns/patterns";
import { drillSetup, drillText, efficiencyText } from "../f2lPatterns/words";
import type { ClimbStep } from "../crossTraining/climbNow";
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
/** …and until as many timed solves were done with it: fewer cannot show 0.7 s (06-coaching-evidence). */
const FOCUS_SOLVES = 100;
/** In its first days a focus gives way only to something much larger. */
const FIRST_DAYS = 7;
const STAY_FIRST = 0.4;
/** After FOCUS_DAYS it rests this long, if there is anything else worth OTHER_MS. */
export const REST_DAYS = 7;
const OTHER_MS = 100;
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
/** An algorithm is worth five minutes a day from here on. */
const CASE_MS = 50;
/** Days with the easier exercise before it is something else's turn. */
const EASIER_DAYS = 4;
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
  /** Practised, better, and worse again without the drill (review `later`). */
  slipped?: readonly SkillId[];
  /** The part got better, the solves did not, for a long time (review `flat`). */
  flat?: readonly SkillId[];
  /** Practised long enough to see something, and nothing changed (review `stuck`). */
  stuck?: readonly SkillId[];
  /** Earlier days, any order. */
  history: readonly StoredPlan[];
  /** For marks from the trainers' own numbers. */
  attempts?: readonly CoachAttempt[];
  /** The step the lookahead drill is at; absent: to the beat. */
  step?: Step;
  /** The step before the first pair the solver is at (crossTraining/climbNow); absent: the whole pair. */
  climb?: ClimbStep;
  /** What the last check-up named (services/checkup), while it holds. */
  limit?: Limit;
  /** And what it is sure of between two exercises. */
  says?: Says | null;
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
export function subjectsOf(input: Pick<PlanInput, "gap" | "findings" | "f2l" | "rows" | "level" | "limit" | "says" | "attempts">): Subject[] {
  const { gap, findings, rows, level, says } = input;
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
  // a check-up that measured the hands alone knows whether it is the turning; slow turns in a solve may be a search
  const slow = says?.f2l !== "see" && (says?.f2l === "turn" || gap.averageMs <= FAST_MS || wait.overMs <= 0) ? found("f2l-speed") : undefined;
  const own = turn.nowMs - turn.bestMs;
  // where the pauses are, before how much they add up to
  const late = first ?? found("late:") ?? found("part:f2l_wait", "rotations");
  const waiting = reach(gap.f2l.pausesMs, wait.nowMs - wait.bestMs, "f2l");
  const pauses = late ? lift(waiting, late) : 0;
  const extra = found("turns:case", "turns:stuck", "choice", "f2l-moves");
  const moves = extra ? lift(reach(gap.f2l.movesMs, own, "f2l"), extra) : 0;
  const speed = slots || slow ? lift(reach(gap.f2l.speedMs, own, "f2l"), slots ?? slow) : 0;
  if (!late && !extra && !slots && !slow) {
    if (says?.f2l === "turn") add({ skill: "slots:all", part: "f2l_turn", stage: "f2l", reachMs: reach(gap.f2l.speedMs, own, "f2l"), why: `Your last check-up says it: ${says.why}` });
    else if (says?.f2l === "see" && wait.overMs > 0) add({ skill: "lookahead", part: "f2l_wait", stage: "f2l", reachMs: waiting, why: `Your last check-up says it: ${says.why}` });
    else if (wait.overMs > 0) add({ skill: "lookahead", part: "f2l_wait", stage: "f2l", reachMs: waiting, why: `No single habit costs you much time. On the way to sub-${level} most of the time is won by not stopping in F2L, so that is where we start.` });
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
      // But for a check-up that found the OLLs are not known by sight: then the cases come first. Cases the solves name stay.
      const unknown = kind === "oll" && says?.look === "unknown" && (!f || f.id.startsWith("part:"));
      const skill = unknown ? "recog:oll" : sees !== null ? "ll-flow:pll" : (f?.skill ?? (kind === "oll" ? "ll-flow" : "recog:pll"));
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
    .flatMap((p) => p.blocks.filter((b) => mine(b) && isPractice(b)).reverse());
  if (!all.length) return null;
  const b = all[0];
  return { spec: b.spec, move: isPassed(b) ? "on" : isPoor(b) ? "back" : "stay" };
}

/** The solver's own number × the move of the mark; never easier than now, never past the goal. */
function mark(last: ReturnType<typeof lastMark>, prev: number | undefined, fresh: number, goal: number): number {
  if (!last || prev === undefined) return tenth(fresh);
  const next = last.move === "on" ? firstMark(prev, goal) : last.move === "back" ? prev * 1.1 : prev;
  // a stored tenth has to move by at least one
  const moved = last.move === "on" ? next : last.move === "back" ? Math.max(prev + 100, tenth(next)) : prev;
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

/** Crosses this long are like those of a solve (5.8 moves on average). */
const REAL_CROSS = 6;
/** Two things to make harder, one at a time: first the crosses grow to a real length, then the time comes down to its goal, then they grow on. Back: shorter first. */
function ladder(last: ReturnType<typeof lastMark>, prev: { max: number; level: number } | null, fresh: number, goal: number, levels: { first: number; min: number; max: number }): { max: number; level: number } {
  if (!last || !prev) return { max: mark(null, undefined, fresh, goal), level: levels.first };
  if (last.move === "on" && (prev.level < Math.min(REAL_CROSS, levels.max) || prev.max <= goal)) return { ...prev, level: Math.min(levels.max, prev.level + 1) };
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

type Draft = Omit<StoredBlock, "id" | "skill" | "part" | "why" | "startedAt" | "done" | "passed">;

/** What a block with this mark asks for, in words. */
export function goalText(spec: BlockSpec, x: { need: number; target: number }): string {
  const inOf = `in ${x.need} of ${x.target}`;
  switch (spec.type) {
    case "cross":
      return `No stop over ${s1(spec.maxPauseMs)} and at most ${spec.maxMoves === spec.level + 1 ? "one turn more than the shortest way" : `${spec.maxMoves} turns`}, ${inOf}`;
    case "cross-corner":
      return `You know where the corner is after the cross, ${inOf}`;
    case "cross-edge":
      return `You know where it is after the cross, ${inOf}`;
    case "cross-pair":
      return `No stop over 0.5 s in the cross, first pair within ${s1(spec.maxWaitMs)} of it, ${inOf}`;
    case "cross-pairs":
      return `No stop over 0.5 s in the cross, first pair within ${s1(spec.maxWaitMs)} of it, second within ${s1(spec.maxSecondWaitMs)} of the first, ${inOf}`;
    case "f2l":
      return spec.mark === "moves" ? `At most ${spec.max} turns, ${inOf}. Take your time` : `${spec.slots.length === 4 ? "Cross to last pair in" : "In"} less than ${s1(spec.max)}, ${inOf}`;
    case "recog":
      return `The right algorithm, begun within ${s1(spec.maxMs)}, ${inOf}`;
    case "ll-flow":
      return `No stop over ${s1(spec.maxMs)} between ${spec.into ? "the OLL and the PLL" : "the pair and the OLL"}, ${inOf}`;
    case "drill":
      if (spec.learn) return `From memory without a mistake, ${inOf}`;
      return spec.maxMs >= ANY_SPEED_MS ? `Without a mistake, at any speed, ${inOf}` : `Under ${s1(spec.maxMs)} without a mistake, ${inOf}`;
    default:
      return "";
  }
}

/**
 * The same exercise one step easier or harder, for a block whose mark turns
 * out wrong in the middle (coach/session stepNow), and the change in words.
 * The step is the one the marks take from day to day. Null: there is no step
 * (the lookahead drill moves its own beat; timed solves are the test).
 */
export function stepSpec(spec: BlockSpec, dir: "easier" | "harder", level: Level): { spec: BlockSpec; words: string } | null {
  const P = targetParts(LEVEL_PARTS[level]);
  const last = { spec, move: dir === "harder" ? ("on" as const) : ("back" as const) };
  const longer = dir === "harder" ? "one turn longer" : "one turn shorter";
  const same = (a: BlockSpec) => JSON.stringify(a) === JSON.stringify(spec);
  const step = (): { spec: BlockSpec; words: string } | null => {
    switch (spec.type) {
      case "cross": {
        const x = ladder(last, { max: spec.maxPauseMs, level: spec.level }, 0, 400, { first: 5, min: 3, max: 7 });
        return { spec: { ...spec, level: x.level, maxPauseMs: x.max, maxMoves: spec.maxMoves === spec.level + 1 ? x.level + 1 : spec.maxMoves }, words: x.level !== spec.level ? `the crosses are ${longer}` : `a stop may last ${s1(x.max)}` };
      }
      case "cross-pair": {
        const x = ladder(last, { max: spec.maxWaitMs, level: spec.level }, 0, GAP_TARGETS[level].first, { first: 4, min: 3, max: 7 });
        return { spec: { ...spec, level: x.level, maxWaitMs: x.max }, words: x.level !== spec.level ? `the crosses are ${longer}` : `the first pair has ${s1(x.max)}` };
      }
      case "cross-pairs": {
        const x = ladder(last, { max: spec.maxSecondWaitMs, level: spec.level }, 0, tenth(GAP_TARGETS[level].pair), { first: 2, min: 1, max: 6 });
        return { spec: { ...spec, level: x.level, maxSecondWaitMs: x.max }, words: x.level !== spec.level ? `the crosses are ${longer}` : `the second pair has ${s1(x.max)}` };
      }
      case "f2l": {
        if (spec.mark === "moves") {
          const max = dir === "harder" ? Math.max(Math.min(spec.max, LEVEL_MOVES[level].f2l), spec.max - 2) : spec.max + 2;
          return { spec: { ...spec, max }, words: `you have ${max} turns` };
        }
        const max = mark(last, spec.max, 0, tenth(((P.f2l_turn + P.f2l_wait) / 4) * spec.slots.length));
        return { spec: { ...spec, max }, words: `you have ${s1(max)}` };
      }
      case "recog": {
        const maxMs = mark(last, spec.maxMs, 0, tenth(gapOfWait(P[`${spec.kind}_recog`])));
        return { spec: { ...spec, maxMs }, words: `you have ${s1(maxMs)} to see it` };
      }
      case "ll-flow": {
        const maxMs = Math.min(2500, mark(last, spec.maxMs, 0, tenth(GAP_TARGETS[level].oll)));
        return { spec: { ...spec, maxMs }, words: `a stop may last ${s1(maxMs)}` };
      }
      case "drill": {
        if (spec.maxMs >= ANY_SPEED_MS) return null;
        const goal = spec.kind === "f2l" ? (LEVEL_PARTS[level].f2lTurn + LEVEL_PARTS[level].f2lInside) / 4 : P[`${spec.kind}_exec`];
        const maxMs = mark(last, spec.maxMs, 0, tenth(goal * 0.8));
        return { spec: { ...spec, maxMs }, words: `you have ${s1(maxMs)}` };
      }
      default:
        return null;
    }
  };
  const x = step();
  // at its goal already: nothing gets harder
  return x && !same(x.spec) ? x : null;
}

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

type DraftInput = Pick<PlanInput, "rows" | "level" | "history" | "attempts" | "step" | "climb">;

/** Pauses in F2L and the first pair are trained by the step of the drill the solver is at, and that says how. */
export const atStep = <T extends PracticeRef | null>(how: T, step: Step = "beat", climb?: ClimbStep): T | PracticeRef =>
  how?.id === "f2l-pauses" ? STEP_HOW[step] : how?.id === "first-pair" && climb && climb.type !== "cross-pair" ? { id: climb.type === "cross-corner" ? "first-corner" : "first-edge" } : how;

/** The drill for a skill, with its mark. `long`: from half an hour on. `how`: what the lookahead drill is set up for. */
export function draftBlock(skill: SkillId, input: DraftInput, long = false, how: PracticeRef | null = null): Draft {
  const x = draftOf(skill, input, long, how);
  // the easier exercise: what it asks for is a step easier as well
  const eased = how?.easier ? stepSpec(x.spec, "easier", input.level) : null;
  return eased ? { ...x, spec: eased.spec, goal: goalText(eased.spec, x) } : x;
}
function draftOf(skill: SkillId, input: DraftInput, long: boolean, how: PracticeRef | null): Draft {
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
  // the first pair one step at a time: the cross trainer keeps the rule for moving up and down
  if (skill === "first-pair" && input.climb && input.climb.type !== "cross-pair") return draftOf(input.climb.type === "cross-corner" ? "first-corner" : "first-edge", input, long, how);
  const last = lastMark((b) => b.skill === skill && (skill !== "first-pair" || b.spec.type === "cross-pair"), history);
  const bottom = mostFace(rows);
  const P = targetParts(LEVEL_PARTS[level]);
  /** So many tries in so many minutes: short, long. */
  const n = (few: [tries: number, minutes: number], many: [tries: number, minutes: number], share = NEED) => {
    const [target, minutes] = long ? many : few;
    return { target, need: Math.ceil(target * share - 1e-9), minutes };
  };
  const inOf = (x: { need: number; target: number }) => `in ${x.need} of ${x.target}`;
  const withGoal = <X extends { need: number; target: number }>(x: X, spec: BlockSpec) => ({ goal: goalText(spec, x), ...x, spec });
  const pairs = rows.flatMap((r) => r.pairs.filter((p) => p.ok));
  /** Whoever solves in 15 s has no trouble with a cross of three moves. */
  const quick = kept.length < FEWEST ? 0 : mean(kept.map((r) => r.ms)) <= 13_000 ? 2 : mean(kept.map((r) => r.ms)) <= 17_000 ? 1 : 0;

  if (skill === "cross") {
    const prev = last?.spec.type === "cross" ? { max: last.spec.maxPauseMs, level: last.spec.level } : null;
    // all of a cross's waiting is mostly one stop
    const stops = rows.flatMap((r) => (r.cross.ok ? [gapOfWait(r.cross.pause)] : []));
    const { max, level: moves } = ladder(last, prev, Math.min(800, own(stops, 400)), 400, { first: 5, min: 3, max: 7 });
    const x = n([15, 8], [20, 11]);
    // like the cross trainer's own mark: a fixed number judges nothing where the shortest way is much shorter
    return { title: `${x.target} crosses`, ...withGoal(x, { type: "cross", level: moves, bottom, maxPauseMs: max, maxMoves: moves + 1 }) };
  }
  if (skill === "first-corner" || skill === "first-edge") {
    const type = skill === "first-corner" ? "cross-corner" : "cross-edge";
    // the trainer's own steps (crossTraining/climb): 3 moves, 5, then as in a solve
    const level = input.climb?.type === type ? (input.climb.length ?? 6) : 3;
    const x = n([10, 7], [15, 10]);
    return { title: `${x.target} crosses with one ${skill === "first-corner" ? "corner" : "corner and its edge"}`, ...withGoal(x, { type, level, bottom }) };
  }
  if (skill === "first-pair") {
    const prev = last?.spec.type === "cross-pair" ? { max: last.spec.maxWaitMs, level: last.spec.level } : null;
    const here = attempts.flatMap((a) => (a.type === "cross-pair" && a.firstPair?.waitMs != null ? [a.firstPair.waitMs] : [])).slice(0, 30);
    const goal = GAP_TARGETS[level].first;
    const { max, level: moves } = ladder(last, prev, Math.min(2000, here.length >= FEWEST ? Math.min(own(here, goal), waitMark(0, goal)) : waitMark(0, goal)), goal, { first: Math.max(4, 3 + quick), min: 3, max: 7 });
    const x = n([10, 8], [15, 12]);
    return { title: `${x.target} crosses with the first pair`, ...withGoal(x, { type: "cross-pair", level: moves, bottom, maxPauseMs: 500, maxWaitMs: max }) };
  }
  if (skill === "two-pairs") {
    const prev = last?.spec.type === "cross-pairs" ? { max: last.spec.maxSecondWaitMs, level: last.spec.level } : null;
    const here = attempts.filter((a) => a.type === "cross-pairs").slice(0, 30);
    const waits = (k: 0 | 1, goal: number) => {
      const tried = here.flatMap((a) => (k ? a.secondPair : a.firstPair)?.waitMs ?? []);
      return Math.min(2000, tried.length >= FEWEST ? own(tried, goal) : waitMark(k, goal));
    };
    const { first, pair } = GAP_TARGETS[level];
    const { max, level: moves } = ladder(last, prev, waits(1, pair), tenth(pair), { first: 2 + quick, min: 1, max: 6 });
    // what is tightened is the second wait; the first only has to stay what it is
    const maxWaitMs = tenth(Math.max(first, waits(0, first)));
    const x = n([10, 9], [14, 13], 0.6);
    return { title: `${x.target} crosses with two pairs`, ...withGoal(x, { type: "cross-pairs", level: moves, bottom, maxPauseMs: 500, maxWaitMs, maxSecondWaitMs: max }) };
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
    // fewer turns: the pair that took too many turns is done again after each, so an F2L takes twice as long
    const x = what === "moves" ? n([8, 9], [8, 13]) : whole ? n([8, 9], [12, 13]) : n([12, 8], [18, 12]);
    if (what === "moves") {
      const goal = LEVEL_MOVES[level].f2l;
      const now = kept.length >= FEWEST ? mean(kept.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0))) : goal * 1.5;
      const max = Math.round(prev === undefined ? Math.min(Math.round(now) - 1, now - Math.max(0, now - goal) * STEP) : Math.max(goal, prev + (last!.move === "on" ? -2 : last!.move === "back" ? 2 : 0)));
      return { title: `${x.target} F2Ls in fewer turns`, ...withGoal(x, { type: "f2l", slots, bottom, mark: "moves", max }) };
    }
    const same = attempts.filter((a) => isF2lTry(a, slots)).slice(0, 30).map((a) => a.timeMs);
    const slotOf = slotNames(rows).of;
    const mine = pairs.filter((p) => slots.includes(slotOf(p) as Slot));
    const look = mean(mine.map((p) => p.look));
    const goal = ((P.f2l_turn + P.f2l_wait) / 4) * slots.length;
    const fresh = same.length >= FEWEST ? own(same, goal) : mine.length >= FEWEST ? firstMark(mean(winsor(mine.map((p) => p.pause + p.turn))) * slots.length + look * (slots.length - 1), goal) : goal * 1.5;
    const max = mark(last, prev, fresh, tenth(goal));
    if (whole) return { title: `${x.target} fast F2Ls`, ...withGoal(x, { type: "f2l", slots, bottom, mark: "time", max }) };
    return { title: `${x.target} times ${SLOTS_IN_WORDS[what] ?? what}`, ...withGoal(x, { type: "f2l", slots, bottom, mark: "time", max }) };
  }
  if (skill === "f2l-cases") {
    const x = n([8, 5], [16, 9]);
    return { title: `${x.target} F2L cases, mixed`, goal: `The short way without help, ${inOf(x)}`, ...x, spec: { type: "f2l-cases", bottom } };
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
    return { title: `${x.target} ${kind.toUpperCase()}s to recognise`, ...withGoal(x, { type: "recog", kind, bottom, maxMs }) };
  }
  if (skill === "ll-flow:pll") {
    const prev = last?.spec.type === "ll-flow" ? last.spec.maxMs : undefined;
    const goal = tenth(GAP_TARGETS[level].pll);
    const here = attempts.flatMap((a) => (a.type === "ll-flow-pll" ? (a.pllFlow?.waitMs ?? []) : [])).slice(0, 30);
    const maxMs = mark(last, prev, Math.min(2500, underShown(here, goal, waitBeforeLL("pll", goal))), goal);
    const x = n([12, 7], [18, 11]);
    return { title: `${x.target} OLLs straight into the PLL`, ...withGoal(x, { type: "ll-flow", into: "pll", maxMs }) };
  }
  if (skill === "ll-flow") {
    const prev = last?.spec.type === "ll-flow" ? last.spec.maxMs : undefined;
    const goal = tenth(GAP_TARGETS[level].oll);
    const here = attempts.flatMap((a) => (a.type === "ll-flow" ? (a.flow?.waitMs ?? []) : [])).slice(0, 30);
    const maxMs = mark(last, prev, Math.min(2500, underShown(here, goal, waitBeforeLL("oll", goal))), goal);
    const x = n([12, 7], [18, 11]);
    return { title: `${x.target} last pairs into the OLL`, ...withGoal(x, { type: "ll-flow", maxMs }) };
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
    return { title: `${x.target} times ${caseName(kind, name)}`, ...withGoal(x, { type: "drill", kind, name, maxMs }) };
  }
  if (skill.startsWith("learn:")) {
    const [, kind, ...rest] = skill.split(":") as [string, "oll" | "pll", ...string[]];
    const name = rest.join(":");
    // short: it comes back on other days. New: the first ones are read, and do not count as passed
    const again = wentWell(skill, history);
    const x = again ? { target: 8, need: 6, minutes: 3 } : { target: 12, need: 6, minutes: 4 };
    return { title: again ? `${caseText(kind, name)[0].toUpperCase()}${caseText(kind, name).slice(1)} again, from memory` : `Learn ${caseText(kind, name)}, one algorithm instead of two`, ...withGoal(x, { type: "drill", kind, name, maxMs: ANY_SPEED_MS, learn: again ? "again" : "new" }) };
  }
  if (skill.startsWith("fix:")) {
    // it goes wrong, so it is not timed: a limit would ask for the very hurry that breaks it
    const [, kind, ...rest] = skill.split(":") as [string, DrillKind, ...string[]];
    const name = rest.join(":");
    const x = n([20, 7], [30, 10], 0.85);
    return { title: `${x.target} times ${caseName(kind, name)}, slowly`, ...withGoal(x, { type: "drill", kind, name, maxMs: ANY_SPEED_MS, parts: true }) };
  }
  if (skill.startsWith("alike:")) {
    const [, kind, ...rest] = skill.split(":") as [string, "oll" | "pll", ...string[]];
    const asked = rest.join(":").split("+").filter(Boolean);
    // two of the four G perms: all four, the drill has them as one set
    const cases = [...(defaultSets(kind).find((s) => asked.length > 1 && asked.every((c) => s.includes(c))) ?? asked)];
    const x = n([20, 6], [30, 9], 0.8);
    const names = cases.length > 2 && cases.every((c) => c[0] === "G") ? "the four G perms" : cases.length ? `${cases.join(" or ")}${kind === "pll" ? " perm" : ""}` : `${kind.toUpperCase()}s that look alike`;
    return { title: `${x.target}${cases.length ? " times" : ""} ${names}, mixed`, goal: `The right algorithm at the first go, ${inOf(x)}`, ...x, spec: { type: "alike", kind, cases } };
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
export function markFor(step: SkillId): Exclude<SolveMark, "any" | "time" | "clean"> | null {
  const skill = familyOf(step);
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

/** The focus of the last days and since when. `proven`: enough solves were done with it to judge it by, or the drill itself does not work out. */
function focusBefore(history: readonly StoredPlan[], day: string, rows: readonly CoachRow[]): { skill: SkillId; days: number; proven: boolean; easier: number } | null {
  const drill = (p: StoredPlan) => p.blocks.find((b) => !isSolves(b.skill) && !b.test);
  const main = (p: StoredPlan) => drill(p) && familyOf(drill(p)!.skill);
  const past = [...history].filter((p) => p.day < day && p.blocks.some((b) => b.startedAt !== null) && main(p)).sort((a, b) => (a.day < b.day ? 1 : -1));
  const skill = past[0] && main(past[0]);
  if (!skill) return null;
  let since = past[0].day;
  const mine: StoredBlock[] = [];
  for (const p of past) {
    if (main(p) !== skill) break;
    since = p.day;
    mine.push(drill(p)!);
  }
  const failing = mine.length >= 3 && mine.slice(0, 3).every((b) => isPoor(b));
  const solves = rows.filter((r) => r.at >= Date.parse(since) && r.at < Date.parse(day)).length;
  return { skill, days: Math.round((Date.parse(day) - Date.parse(since)) / 86_400_000), proven: failing || solves >= FOCUS_SOLVES, easier: mine.filter((b) => b.how?.easier && isPractice(b)).length };
}
/** The easier exercise for a weakness; null: there is none. The lookahead drill has its steps (lookahead/steps): the first is the easiest there is. */
function easierOf(skill: SkillId, how: PracticeRef | null, at: Step = "beat"): PracticeRef | null {
  if (skill === "lookahead") return at === "find" ? null : { ...STEP_HOW.find, easier: true };
  // one corner before the pair is the easy way already
  if (how?.id === "first-corner" || how?.id === "first-edge") return null;
  const r = [how, refOf(skill)].find((x) => x && howTo(x).easier && skillOf(x) === skill);
  return r ? { ...r, easier: true } : null;
}

/** Skills that had their time, or did not move with the easier exercise either, and have not rested for REST_DAYS since. */
function resting(history: readonly StoredPlan[], day: string, rows: readonly CoachRow[], stuck: ReadonlySet<SkillId>, at?: Step): Set<SkillId> {
  const out = new Set<SkillId>();
  const days = [...history].filter((p) => p.day < day).sort((a, b) => (a.day < b.day ? 1 : -1));
  const until = [day, ...days.map((p) => p.day)].filter((d) => Date.parse(day) - Date.parse(d) < REST_DAYS * 86_400_000);
  for (const d of until) {
    const f = focusBefore(history, d, rows);
    if (!f) continue;
    const tried = stuck.has(f.skill) && (f.easier >= EASIER_DAYS || !easierOf(f.skill, null, at));
    if (tried || (f.proven && f.days >= FOCUS_DAYS)) out.add(f.skill);
  }
  return out;
}

export function makePlan(input: PlanInput): StoredPlan {
  const { day, minutes, level, gap, history, rows } = input;
  const block = (skill: SkillId, part: PartId | null, why: string, k: number, draft: Draft, how: PracticeRef | null = null): StoredBlock => ({ id: `${day}-${k}-${skill}`, startedAt: null, done: 0, passed: 0, ...draft, skill, part, why, ...(how && { how }) });

  if (!gap) {
    // nothing to go by yet: the solves the coach needs, a dozen at a time
    const target = Math.max(1, Math.min(12, input.minSolves - input.solves));
    return { day, minutes, level, blocks: [block("solves", null, "", 0, { ...normalSolves(target), title: `${target} solves` })] };
  }

  const subjects = subjectsOf(input);
  const before = focusBefore(history, day, rows);
  const stuck = new Set((input.stuck ?? []).map((s) => familyOf(s)));
  const rest = resting(history, day, rows, stuck, input.step);
  for (const s of input.flat ?? []) rest.add(familyOf(s));
  const fresh = subjects.filter((s) => !rest.has(s.skill));
  const open = !rest.size || fresh.some((s) => s.reachMs >= OTHER_MS) ? fresh : subjects;
  const best = open[0];
  const kept = before && (before.days < FOCUS_DAYS || !before.proven) ? open.find((s) => s.skill === before.skill && s.reachMs >= best.reachMs * (before.days < FIRST_DAYS || !before.proven ? STAY_FIRST : STAY)) : undefined;
  const lost = new Map([...lostSkills(history, day)].map(([s, days]) => [familyOf(s), days]));
  const back = open.find((s) => (input.slipped?.some((x) => familyOf(x) === s.skill) || lost.has(s.skill)) && s.reachMs >= best.reachMs * STAY_FIRST);
  const weakest = kept ?? back ?? best;
  // the cube shows that it stops, the solver said why
  const told = weakest && toldAbout(weakest.skill, history, day);
  const meant = told ? { ...weakest, skill: skillOf(told.how!) ?? weakest.skill, how: told.how, why: `You said: "${told.text}."` } : weakest;
  const step = meant && stepOf(meant.skill, history);
  const stepped = meant && (step !== meant.skill ? { ...meant, skill: step, how: refOf(step) } : { ...meant, how: atStep(meant.how, input.step, input.climb) });
  const smaller = stepped && !told && stuck.has(familyOf(stepped.skill)) && familyOf(stepped.skill) === before?.skill ? easierOf(stepped.skill, stepped.how, input.step) : null;
  const focus = smaller ? { ...stepped, how: smaller } : stepped;
  /** Why this one today, where the weakness alone does not say it. */
  const intro = smaller
    ? `${daysWords(before!.days)} on ${topicOf(focus.skill)}, and no clear change yet. We make it smaller: ${howTo(smaller).easier!.say}`
    : before && before.skill !== weakest?.skill && stuck.has(before.skill) && rest.has(before.skill)
      ? `No clear change on ${topicOf(before.skill)}. We leave it for a week and take something else.`
      : !kept && weakest === back
        ? back && (lost.has(back.skill) ? `After ${lost.get(back.skill)} days without practice it no longer worked.` : "It got better with practice and came back without it.")
        : undefined;
  // a few minutes a day beside the weakness: a case is learned by coming back to it, not by a long day
  const lesson = lessonOf(day, input.rows.slice(0, CASE_WINDOW_SOLVES), history.filter((p) => p.day < day));
  const learn = (k: number): StoredBlock[] => {
    if (!lesson) return [];
    const skill = lessonSkill(lesson);
    return [block(skill, `${lesson.kind}_exec`, lessonWhy(lesson, input.rows.slice(0, CASE_WINDOW_SOLVES)), k, draftBlock(skill, input), refOf(skill))];
  };
  // one last-layer case a day is enough beside the weakness
  const slow = focus && !lesson && minutes > 15 && focus.stage !== "oll" && focus.stage !== "pll" && !/^(drill|fix|alike):/.test(focus.skill) ? slowCase(input) : null;
  // (in a quarter of an hour the solves make room for the lesson)
  const count = minutes === 15 ? (lesson ? 5 : 8) : minutes === 30 ? (slow ? 12 : 15) : 20;
  const test = testFor(history, day, focus ? [focus.skill, meant.skill] : []);
  const first = test ? [test] : [];
  if (!focus) return { day, minutes, level, blocks: [...first, block("solves", null, "You are at your goal. Keep solving.", 0, normalSolves(count)), ...learn(first.length + 1)] };

  const after = solvesAfter(focus, input, count);
  const blocks: StoredBlock[] = [...first, { ...block(focus.skill, focus.part, focus.why, 0, draftBlock(focus.skill, input, minutes > 15, focus.how), focus.how), ...(intro && { intro }) }, block(after.skill, focus.part, after.why, 1, after)];
  if (minutes === 45) {
    // of another stage; what was second last time steps back when something is worth nearly as much
    const lastDay = [...history].filter((p) => p.day < day && p.blocks.some((b) => b.startedAt !== null)).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
    const seenLast = new Set(lastDay?.blocks.filter((b) => b.done > 0 && !isSolves(b.skill) && !b.test).slice(1).map((b) => b.skill));
    const worth = (s: Subject) => s.reachMs * (seenLast.has(s.skill) ? 0.5 : 1);
    const second = open.filter((s) => s.stage !== focus.stage && s.skill !== focus.skill).sort((a, b) => worth(b) - worth(a))[0];
    if (second) blocks.push(block(second.skill, second.part, second.why, 2, draftBlock(second.skill, input, false, atStep(second.how, input.step, input.climb)), atStep(second.how, input.step, input.climb)));
  }
  if (slow && !blocks.some((b) => b.part && /^(oll|pll)/.test(b.part))) {
    const skill: SkillId = `drill:${slow.kind}:${slow.name}`;
    const x = draftBlock(skill, input);
    // five minutes: enough to set the mark and to go for it
    const [target, need] = [15, 9];
    blocks.push(block(skill, `${slow.kind as "oll" | "pll"}_exec`, slowWhy(slow), 3, { ...x, target, need, minutes: 5, title: x.title.replace(/^\d+/, String(target)), goal: x.goal.replace(/in \d+ of \d+/, `in ${need} of ${target}`) }, refOf(skill)));
  }
  blocks.push(...learn(blocks.length));
  return { day, minutes, level, blocks };
}

const daysWords = (days: number) => (days === 1 ? "One day" : `${days} days`);
/** The OLL or PLL for today's five minutes: of the two dearest that are proven slow to turn, the one not practised last. */
function slowCase({ findings, history, day }: PlanInput): CaseItem | null {
  const two = findings
    .filter((f) => f.id === "cases:oll" || f.id === "cases:pll")
    .flatMap((f) => f.cases ?? [])
    .filter((c) => c.side === "turn" && c.costMs >= CASE_MS && c.n >= MIN_CASE_TIMES)
    .sort((a, b) => b.costMs - a.costMs)
    .slice(0, 2);
  const lastOn = (c: CaseItem) => history.filter((p) => p.day < day && p.blocks.some((b) => b.skill === `drill:${c.kind}:${c.name}` && b.done > 0)).reduce((m, p) => (p.day > m ? p.day : m), "");
  return two.sort((a, b) => (lastOn(a) < lastOn(b) ? -1 : lastOn(a) > lastOn(b) ? 1 : 0))[0] ?? null;
}
const slowWhy = (c: CaseItem) => `${c.kind === "pll" ? `The ${c.name} perm` : c.name} takes you ${s1(c.meanMs)}, ${s1(c.meanMs - c.expectedMs)} more than your other ${c.kind.toUpperCase()}s of that length.`;

/** Another length or goal in the middle of the day: what was started stays. */
export function replan(old: StoredPlan, next: StoredPlan): StoredPlan {
  const started = old.blocks.filter((b) => b.startedAt !== null);
  const skills = new Set(started.map((b) => b.skill));
  const open = next.blocks.filter((b) => !skills.has(b.skill));
  const blocks = [...started, ...open];
  // ids stay unique whatever was merged
  return { ...next, ...(old.session && { session: old.session }), blocks: blocks.map((b, k) => (b.startedAt !== null ? b : { ...b, id: `${next.day}-${k}-${b.skill}-${next.minutes}` })) };
}

export { dayOf };
