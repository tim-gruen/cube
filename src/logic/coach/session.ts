/**
 * Today's session, run the way a coach runs one: warm-up, the drill, the timed
 * solves that ask for the same thing, a second drill only when there is time.
 * One start, then the cube is enough (services/session, SessionMoment).
 *
 * The blocks are the plan's (coach/plan); here is what lies between them: what
 * comes next, what was reached, when an exercise changes in the middle, and
 * the three sentences at the end.
 *
 * CHANGING THE EXERCISE. One step, at most once a block, and only when the
 * mark is clearly wrong. A block asks for 6 in 10. Easier: from 8 tries on, a
 * quarter or fewer passed. Harder: the first 10 or more all passed. For someone
 * the mark fits (6 in 10) that happens in about 1 of 20 and 1 of 160 blocks; a
 * mark passed 2 times in 10 is made easier in 9 of 10 (session.test.ts). Short
 * crosses only grow, so there 8 in 10 of ten tries or more are enough. Not
 * in the last 4 tries: there is nothing left to try it on. Not for the
 * lookahead drill, whose beat moves by itself, nor for timed solves: they are
 * the test of the drill, and a test does not move. Rules of thumb;
 * docs/coach/13-session.md says what is behind them.
 *
 * NO QUESTIONS. The cube sees a stop, never why, and asking did not help: with
 * the cube in the hands an answer is a guess, and one careless answer changed
 * a week of practice (docs/coach/14-critique-2.md, 1).
 *
 * Pure.
 */

import { exerciseName, midSentence } from "./names";
import { cueFor, howOf } from "../practice/howTo";
import { blockTitle } from "../focusSet/focusSet";
import { IN_OF } from "./kept";
import type { Step } from "../lookahead/steps";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import type { CoachRow, StoredBlock, StoredPlan } from "./types";
import { type SkillId, isSlowSet, isSmall, isSolves } from "./types";
import { isDone, isPassed } from "./progress";

export const isWarmUp = (b: Pick<StoredBlock, "skill">) => b.skill === "solves:warm-up";
/** What the day is about: the first block that is neither solves nor a test nor the five minutes for one algorithm (unless there is nothing else). */
export const drillOf = (p: Pick<StoredPlan, "blocks">): StoredBlock | undefined => {
  const drills = p.blocks.filter((b) => !isSolves(b.skill) && !b.test);
  return drills.find((b) => !isSmall(b.skill)) ?? drills[0];
};

// ─── what comes next ───

const MINUTE = 60_000;
/** Practised this shortly before: the hands are warm. */
export const WARM_MS = 20 * MINUTE;

/** Three solves that ask for nothing (two when there is little time). */
export function warmUp(plan: Pick<StoredPlan, "day" | "minutes">): StoredBlock {
  const target = plan.minutes === 15 ? 2 : 3;
  return {
    id: `${plan.day}-warm-up`,
    skill: "solves:warm-up",
    part: null,
    title: `${target} solves to warm up`,
    why: "Loose and easy. The time does not matter.",
    goal: "Nothing to pass",
    target,
    need: target,
    minutes: target,
    spec: { type: "solves", mark: "any", maxMs: 0 },
    startedAt: null,
    done: 0,
    passed: 0,
  };
}

/** The block to go on with; null: that was today's session. `spentMs`: practised so far, breaks left out. */
export function nextBlock(plan: StoredPlan, spentMs: number): StoredBlock | null {
  const running = plan.blocks.filter((b) => b.startedAt !== null && !isDone(b)).sort((a, b) => b.startedAt! - a.startedAt!)[0];
  const pair = roundsOf(plan);
  if (pair && (!running || pair.includes(running))) {
    // the one whose share of a round is still open; before the drill whatever comes first
    const before = plan.blocks.slice(0, plan.blocks.indexOf(pair[0])).find((b) => !isDone(b));
    const now = before ?? roundNow(pair);
    if (now) return now;
  }
  if (running) return running;
  return plan.blocks.find((b, k) => !isDone(b) && (!isSecondDrill(plan, k) || spentMs <= (plan.minutes - b.minutes / 2) * MINUTE)) ?? null;
}

/** Tries and solves in a round, about. */
const ROUND = { tries: 4, solves: 2 };
/** The marks of solves in which looking and turning happen at once, as in their drill. */
const AT_ONCE = ["cross_flow", "first_pair", "f2l_flow", "f2l_stops", "f2l_inside"];
/**
 * The day's drill and its solves, where they alternate in short rounds instead
 * of one after the other: what happens at the same time in a solve carries
 * over badly when it is trained apart for long (06-coaching-evidence, 6).
 * Null: one after the other, as for an algorithm or a case, which is a step of
 * its own in a solve too.
 */
export function roundsOf(plan: Pick<StoredPlan, "blocks">): [drill: StoredBlock, solves: StoredBlock] | null {
  const drill = drillOf(plan);
  const solves = drill && plan.blocks[plan.blocks.indexOf(drill) + 1];
  return drill && !isSmall(drill.skill) && solves?.spec.type === "solves" && AT_ONCE.includes(solves.spec.mark) ? [drill, solves] : null;
}
/** Whose turn it is, from the counts alone, so that a reload cannot lose the place; null: both are done. */
export function roundNow([drill, solves]: readonly [StoredBlock, StoredBlock]): StoredBlock | null {
  const rounds = Math.max(1, Math.min(Math.round(drill.target / ROUND.tries), Math.floor(solves.target / ROUND.solves)));
  for (let k = 1; k <= rounds; k++) for (const b of [drill, solves]) if (b.done < Math.ceil((b.target * k) / rounds)) return b;
  return null;
}
/** How many of it are still to do before the other one's turn. */
export function leftInRound(pair: readonly [StoredBlock, StoredBlock], b: StoredBlock): number {
  let n = 0;
  for (let done = b.done; done < b.target; done++, n++) if (roundNow([pair[0].id === b.id ? { ...b, done } : pair[0], pair[1].id === b.id ? { ...b, done } : pair[1]])?.id !== b.id) break;
  return n;
}
const isSecondDrill = (plan: StoredPlan, k: number) => !isSolves(plan.blocks[k].skill) && plan.blocks.slice(0, k).some((b) => isSolves(b.skill) && !isWarmUp(b));

/** Asked to rest: a longer gap than this is a break, not practice. */
const BREAK_MS = 5 * MINUTE;
/** Practised since the session began: from each block's start to its last try, a gap over BREAK_MS not counted. */
export function spentMs(plan: Pick<StoredPlan, "blocks">, since: number, now: number): number {
  const spans = plan.blocks.filter((b) => b.startedAt !== null && Math.max(b.startedAt, b.lastAt ?? 0) >= since).map((b) => [Math.max(since, b.startedAt!), Math.max(b.startedAt!, b.lastAt ?? 0)] as const);
  let at = since;
  let sum = 0;
  for (const [from, to] of [...spans, [now, now] as const].sort((a, b) => a[0] - b[0])) {
    if (from - at <= BREAK_MS && from > at) sum += from - at;
    sum += Math.max(0, to - Math.max(at, from));
    at = Math.max(at, to);
  }
  return sum;
}

// ─── changing the exercise ───

export const EASIER_FROM = 8;
export const HARDER_FROM = 10;
const LEFT = 4;
/** What these tries of a block say about its mark. */
export function stepNow(x: { done: number; passed: number; left: number; grows?: boolean }): "easier" | "harder" | null {
  if (x.left < LEFT) return null;
  if (x.done >= EASIER_FROM && x.passed <= x.done / 4) return "easier";
  if (x.done >= HARDER_FROM && x.passed >= x.done * (x.grows ? 0.8 : 1)) return "harder";
  return null;
}

// ─── what was reached ───

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const caseName = (kind: string, name: string) => (kind === "pll" ? `${name} perm` : name);

/** What a try had to be, after "12 of 15 ". */
function tried(b: StoredBlock): string {
  const x = b.spec;
  switch (x.type) {
    case "cross":
      return `crosses without a stop over ${s1(x.maxPauseMs)}, in at most ${x.maxMoves === x.level + 1 ? "one turn more than the shortest way" : `${x.maxMoves} turns`}`;
    case "cross-corner":
      return "times you knew where the corner was after the cross";
    case "cross-edge":
      return "times you knew where the corner or its edge was after the cross";
    case "cross-along":
    case "cross-bottom":
      return "crosses in the fewest turns, or in one more with the idea in it";
    case "cross-pair":
      return `times the first pair came within ${s1(x.maxWaitMs)} of the cross`;
    case "cross-pairs":
      return "times both pairs came in time";
    case "f2l":
      return x.mark === "stops" ? `F2Ls without a stop over ${s1(x.max)} inside a pair` : x.mark === "moves" ? `F2Ls in at most ${x.max} turns` : x.slots.length === 4 ? `F2Ls in less than ${s1(x.max)}` : `times in less than ${s1(x.max)}`;
    case "lookahead":
      // in the words of its goal, which the drill sets (lookahead/words askedOf)
      return `F2Ls with ${lower(goalOf(b))}`;
    case "recog":
      return `${x.kind.toUpperCase()}s started within ${s1(x.maxMs)}`;
    case "f2l-cases":
      return "F2L cases the short way, without help";
    case "ll-flow":
      return x.into ? `times the PLL came within ${s1(x.maxMs)} of the OLL` : `times the OLL came within ${s1(x.maxMs)} of the last pair`;
    case "turns":
      return `times ${x.sequence.join(" ")}, evenly`;
    case "drill":
      if (x.learn) return `times ${caseName(x.kind, x.name)} from memory`;
      return x.maxMs >= MINUTE ? `times ${caseName(x.kind, x.name)} without a mistake` : `times ${caseName(x.kind, x.name)} under ${s1(x.maxMs)}, without a mistake`;
    case "alike":
      return "times the right algorithm at the first go";
    case "last-turn":
      return "PLLs with the last turn in one go";
    case "solves": {
      // the mark as the set shows it (a wait is the whole gap there)
      const max = blockTitle(x)?.match(/[\d.]+ s/)?.[0];
      if (x.mark === "clean") return "solves without a mistake";
      if (x.mark === "f2l_inside") return `${isSlowSet(b) ? "slow " : ""}solves without a stop inside a pair`;
      if (x.mark === "f2l_turns") return `solves with ${blockTitle(x)}`;
      if (x.mark === "f2l_stops") return `solves without a stop over ${max} in F2L`;
      if (x.mark === "f2l_flow") return `solves without a wait over ${max} before a pair`;
      if (x.mark === "first_pair") return `solves with the first pair within ${max} of the cross`;
      if (x.mark === "cross_flow") return `solves with at most ${max} of waiting inside the cross`;
      return x.mark === "last_layer" ? `solves with OLL and PLL each seen within ${max}` : "solves";
    }
    default:
      // an exercise added since: its own words
      return "passed";
  }
}
/** "12 of 15 crosses without a stop over 0.6 s, in at most 8 moves." Of a changed block only what came after the change. */
export function reachedText(b: StoredBlock): string {
  if (isWarmUp(b)) return "Your hands are warm.";
  if (b.spec.type === "solves" && b.spec.mark === "any") return `${b.done} solves done.`;
  const { done, passed } = part(b);
  return `${passed} of ${done} ${tried(b)}.`;
}
/** The one thing to think of in this block. */
export const thinkOf = (b: StoredBlock): string => {
  if (isSolves(b.skill)) return b.why;
  const how = howOf(b);
  return how ? cueFor(how) : "";
};

// ─── the opening ───

/** On the first day of a drill that changes how something is done. */
export const isNew = (drill: StoredBlock, history: readonly StoredPlan[], day: string): boolean => markOf(drill.skill) && !history.some((p) => p.day < day && p.blocks.some((b) => b.skill === drill.skill && b.done > 0));
const markOf = (s: SkillId) => !/^(drill|fix|alike|recog|ll-flow|turns|f2l-cases|solves|clean)/.test(s);
export const NEW_TEXT = "Your times may go up while this is new. That is fine: watch the exercise, not the clock.";

const LESSON_DAYS = 7;
/** What got better, and the weakness in the user's own solves: before the first try, when the subject has not been shown for a week. */
export function lessonDue(b: StoredBlock, plan: StoredPlan, history: readonly StoredPlan[]): boolean {
  if (b.id !== drillOf(plan)?.id || b.done > 0 || isSolves(b.skill) || plan.session?.lesson === b.skill) return false;
  const day = (d: string) => Date.parse(`${d}T12:00Z`) / 86_400_000;
  return !history.some((p) => p.day < plan.day && p.session?.lesson === b.skill && day(plan.day) - day(p.day) < LESSON_DAYS);
}

// ─── the end ───

const list = (xs: readonly string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
/** "20 crosses"; without the subordinate part of a title. */
export const shortTitle = (b: Pick<StoredBlock, "title">) => b.title.split(",")[0];

/** The same once it is done: how it was meant to be is no more than asked for, what came of it is said after it. */
const didTitle = (b: Pick<StoredBlock, "title">) => shortTitle(b).replace(/ (without a mistake|without a stop inside a pair|in fewer turns)$/, "").replace(/^(\d+) fast /, "$1 ");

function doneText(plan: StoredPlan, ms: number): string {
  const did = plan.blocks.filter((b) => b.done > 0 && !isWarmUp(b) && !b.test).map((b) => (isDone(b) ? didTitle(b) : `${b.done} of ${didTitle(b)}`));
  if (!did.length) return "That was only the warm-up.";
  const min = Math.round(ms / MINUTE);
  return `You did ${list(did)}${min >= 5 ? ` in ${min} minutes` : ""}.`;
}
/** Fewer tries say nothing worth taking home, but for a set that is shorter. */
const ENOUGH = 8;
const enough = (b: StoredBlock) => b.done >= Math.min(ENOUGH, b.target);
/** What counts of a block: the part after a change of its mark. Asked for as a share, so that a block stopped early is judged by what was done. */
function part(b: StoredBlock): { done: number; passed: number; well: boolean } {
  const c = b.changed && b.changed.done < b.done ? b.changed : { done: 0, passed: 0 };
  const [done, passed] = [b.done - c.done, b.passed - c.passed];
  return { done, passed, well: passed * (b.target - c.done) >= (b.need - c.passed) * done };
}
function learnedText(plan: StoredPlan): string {
  const drill = drillOf(plan);
  if (!drill || !enough(drill)) return "";
  const k = plan.blocks.indexOf(drill);
  // the last of them: at full speed, where there were slow ones first
  const solves = plan.blocks.slice(k + 1).filter((b) => b.spec.type === "solves" && b.spec.mark !== "any" && enough(b)).at(-1);
  const works = part(drill).well;
  const easier = !!drill.changed && !drill.changed.harder && drill.changed.done < drill.done;
  if (!solves) return `${works ? `The drill works now${easier ? ", one step easier" : ""}` : "The drill is still hard"}: ${lower(reachedText(drill))}`;
  const drillSays = easier ? "One step easier the drill works" : "In the drill it works";
  const [a, b] = works ? [`${drillSays}, and in your solves too`, `${drillSays}, in a solve not yet`] : ["The drill is still hard, your solves were fine", "Neither the drill nor the solves are there yet"];
  return `${part(solves).well ? a : b}: ${lower(reachedText(solves))}`;
}
/** What a block asked for, without the count. */
const goalOf = (b: StoredBlock) => b.goal.split(IN_OF)[0].replace(/, $/, "");
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const NEXT_STEP: Record<Step, string> = { find: "finding the next pair first, as before", two: "two pairs in one go", beat: "F2Ls to the beat" };
function tomorrowText(next: StoredPlan | null, today: StoredPlan, step: string): string {
  const main = next && (drillOf(next) ?? next.blocks[0]);
  if (!main) return "";
  const now = drillOf(today);
  if (now?.done && now.skill === main.skill && !!now.how?.easier === !!main.how?.easier) {
    const [a, b] = [now.spec, main.spec];
    if (a.type === "lookahead" && b.type === "lookahead" && a.step !== b.step) return `Next time: ${NEXT_STEP[b.step ?? "beat"]}.`;
    if (a.type === b.type && "level" in a && "level" in b && a.level !== b.level) return `Next time: the same with ${b.level}-turn crosses.`;
    // one idea of the cross, or back to all crosses: neither is harder
    if (now.skill === "cross" && a.type !== b.type) return `Next time: ${shortTitle(main)}.`;
    // from the pair to the corner before it, or back up: another exercise, so by its title
    if (a.type !== b.type) return `Next time, one step ${isPassed(now) ? "harder" : "easier"}: ${shortTitle(main)}.`;
    return JSON.stringify({ ...a, first: 0 }) === JSON.stringify({ ...b, first: 0 }) ? ["Next time: the same once more.", step].filter(Boolean).join(" ") : `Next time: the same, one step ${isPassed(now) ? "harder" : "easier"}. ${goalOf(main)}.`;
  }
  const solves = next.blocks[next.blocks.indexOf(main) + 1];
  // the name is that of the fewer turns: what it is for this time
  const task = main.how?.id === "pair-stop" ? ": decide the whole pair before its first turn" : "";
  return `Next time: ${exerciseName(main)}${solves ? `, then ${midSentence(exerciseName(solves))}` : ""}${task}.`;
}
/** A share of the solves worth a sentence. */
const OFTEN = 0.25;
/**
 * Where the long stops of a set about the F2L were, once they were inside the
 * pairs in many of its solves: the count of a mark says how many, not where,
 * and the old mark did not count these at all. It describes this evening and
 * claims no change: one evening shows none (coach/review). "" : nothing to add.
 */
export function stopsText(b: Pick<StoredBlock, "spec">, rows: readonly CoachRow[]): string {
  if (b.spec.type !== "solves" || (b.spec.mark !== "f2l_flow" && b.spec.mark !== "f2l_stops") || rows.length < ENOUGH) return "";
  const { maxMs } = b.spec;
  const over = (inside: boolean) => rows.filter((r) => r.pairs.some((p) => p.moves > 0 && (inside ? (p.stop ?? 0) - TURN_ALLOWANCE_MS : p.look) > maxMs)).length;
  const [inside, before] = [over(true), over(false)];
  if (inside < rows.length * OFTEN) return "";
  const long = `over ${s1(maxMs + TURN_ALLOWANCE_MS)}`;
  return inside > before
    ? `Today's long stops were mostly inside the pairs: ${long} in ${inside} of ${rows.length} solves, and before a pair in ${before}.`
    : b.spec.mark === "f2l_flow"
      ? `But in ${inside} of these ${rows.length} solves you stopped ${long} inside a pair.`
      : `The long stops were before a pair in ${before} solves and inside one in ${inside}.`;
}
/** The solves of the day that speak for its drill: the last set, at full speed. */
export const mainSolves = (plan: Pick<StoredPlan, "blocks">): StoredBlock | undefined => plan.blocks.filter((b) => b.spec.type === "solves" && b.spec.mark !== "any" && b.done > 0).at(-1);

/** What was done, the one thing it showed, what comes next time. `next`: the plan as it would be made tomorrow; `numbers`: review weeksText; `step`: what it takes to move on. */
export const endText = (plan: StoredPlan, ms: number, next: StoredPlan | null, numbers = "", step = ""): string[] => [doneText(plan, ms), [learnedText(plan), numbers].filter(Boolean).join(" "), tomorrowText(next, plan, step)].filter(Boolean);
