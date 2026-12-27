/**
 * Today's session, run the way a coach runs one: warm-up, the drill, the timed
 * solves that ask for the same thing, a second drill only when there is time.
 * One start, then the cube is enough (services/session, SessionMoment).
 *
 * The blocks are the plan's (coach/plan); here is what lies between them: what
 * comes next, what was reached, when an exercise changes in the middle, the
 * one question the cube cannot answer, and the three sentences at the end.
 *
 * CHANGING THE EXERCISE. One step, at most once a block, and only when the
 * mark is clearly wrong. A block asks for 7 in 10. Easier: from 8 tries on, a
 * quarter or fewer passed. Harder: the first 10 or more all passed. For someone
 * the mark fits (7 in 10) that happens in about 1 of 60 and 1 of 35 blocks; a
 * mark passed 2 times in 10 is made easier in 9 of 10 (session.test.ts). Not
 * in the last 4 tries: there is nothing left to try it on. Not for the
 * lookahead drill, whose beat moves by itself, nor for timed solves: they are
 * the test of the drill, and a test does not move. Rules of thumb;
 * docs/coach/07-session.md says what is behind them.
 *
 * THE QUESTION. The cube sees a stop, never why: looking for a piece and
 * changing one's grip are the same to it. So after a drill about stops it
 * asks, but only where the answer changes the exercise.
 *
 * Pure.
 */

import { type PracticeRef, cueFor, howOf } from "../practice/howTo";
import { blockTitle } from "../focusSet/focusSet";
import type { StopAnswer, StoredBlock, StoredPlan } from "./types";
import { type SkillId, isSolves } from "./types";
import { isDone, isPassed } from "./progress";

export const isWarmUp = (b: Pick<StoredBlock, "skill">) => b.skill === "solves:warm-up";
/** What the day is about: the first block that is no solves. */
export const drillOf = (p: Pick<StoredPlan, "blocks">): StoredBlock | undefined => p.blocks.find((b) => !isSolves(b.skill));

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
  if (running) return running;
  return plan.blocks.find((b, k) => !isDone(b) && (!isSecondDrill(plan, k) || spentMs <= (plan.minutes - b.minutes / 2) * MINUTE)) ?? null;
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
export function stepNow(x: { done: number; passed: number; left: number }): "easier" | "harder" | null {
  if (x.left < LEFT) return null;
  if (x.done >= EASIER_FROM && x.passed <= x.done / 4) return "easier";
  if (x.done >= HARDER_FROM && x.passed === x.done) return "harder";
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
      return `crosses without a stop over ${s1(x.maxPauseMs)}, in at most ${x.maxMoves} moves`;
    case "cross-pair":
      return `times the first pair came within ${s1(x.maxWaitMs)} of the cross`;
    case "cross-pairs":
      return "times both pairs came in time";
    case "f2l":
      return x.mark === "moves" ? `F2Ls in at most ${x.max} moves` : x.slots.length === 4 ? `F2Ls in less than ${s1(x.max)}` : `times in less than ${s1(x.max)}`;
    case "lookahead":
      return "F2Ls without a stop between pairs and without turns for nothing";
    case "recog":
      return `${x.kind.toUpperCase()}s started within ${s1(x.maxMs)}`;
    case "drill":
      return x.maxMs >= MINUTE ? `times ${caseName(x.kind, x.name)} without a mistake` : `times ${caseName(x.kind, x.name)} under ${s1(x.maxMs)}, without a mistake`;
    case "alike":
      return "times the right algorithm at the first go";
    case "last-turn":
      return "PLLs with the last turn in one go";
    case "solves": {
      // the mark as the set shows it (a wait is the whole gap there)
      const max = blockTitle(x)?.match(/[\d.]+ s/)?.[0];
      if (x.mark === "clean") return "solves without a mistake";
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
  const done = b.done - (b.changed?.done ?? 0);
  const passed = b.passed - (b.changed?.passed ?? 0);
  return `${passed} of ${done} ${tried(b)}.`;
}
/** Was that enough? After reachedText. */
export function verdictText(b: StoredBlock): string {
  if (b.spec.type === "solves" && b.spec.mark === "any") return "";
  if (isPassed(b)) return "That is what was asked.";
  return b.passed >= b.need - 2 ? "Almost what was asked." : "That is still hard. It is meant to be.";
}

/** The one thing to think of in this block. */
export const thinkOf = (b: StoredBlock): string => {
  if (isSolves(b.skill)) return b.why;
  const how = howOf(b);
  return how ? cueFor(how) : "";
};

// ─── the question ───

export interface Choice {
  id: StopAnswer;
  text: string;
  /** What it leads to: this from the next plan on; null: it stays with what it was. */
  how: PracticeRef | null;
  /** Said once it was given. */
  then: string;
}
/** Fewer misses, and nothing stopped them often enough to ask about. */
const MISSES = 3;
/** Answered within these days: not asked again. */
const ASKED_DAYS = 3;
/** An answer decides which exercise it is for this long. */
export const ANSWER_DAYS = 7;
const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Skills whose misses can have a reason the cube does not see, with the answers. Null: nothing to ask. */
export function choicesFor(skill: SkillId): Choice[] | null {
  if (skill === "lookahead" || skill === "first-pair" || skill === "two-pairs")
    return [
      { id: "search", text: "I had to look for the next pair", how: null, then: "Then this stays your exercise." },
      { id: "way", text: "I saw it, but not how to solve it", how: { id: "f2l-moves" }, then: "Next time you practise deciding the whole way before the first turn." },
      { id: "hands", text: "I knew it, but my hands were not ready", how: { id: "f2l-speed" }, then: "Next time you practise keeping both hands on the cube." },
    ];
  if (skill === "cross")
    return [
      { id: "forgot", text: "I forgot the plan on the way", how: { id: "cross-stops" }, then: "Then going through it with closed eyes is the right exercise." },
      { id: "unfinished", text: "My plan was not finished", how: { id: "plan-longer" }, then: "Take longer to plan. Speed comes back by itself." },
    ];
  if (skill === "recog:oll" || skill === "recog:pll") {
    const kind = skill === "recog:oll" ? "oll" : "pll";
    return [
      { id: "case", text: "I did not see which case it was", how: null, then: "Then this stays your exercise." },
      { id: "top", text: "I knew it, but not where the top has to go", how: { id: "auf-before", kind }, then: "Next time look at where the top has to go, before it turns." },
    ];
  }
  return null;
}
/** What to ask after this block; null: nothing. At most once a session, and only when enough went wrong. */
export function questionAfter(b: StoredBlock, plan: StoredPlan, history: readonly StoredPlan[]): Choice[] | null {
  if (plan.session?.asked || isSolves(b.skill) || b.id !== drillOf(plan)?.id) return null;
  if (b.done - b.passed < MISSES) return null;
  const lately = history.some((p) => p.day < plan.day && daysBetween(p.day, plan.day) <= ASKED_DAYS && p.session?.answer?.skill === b.skill);
  return lately ? null : choicesFor(b.skill);
}
/** What the solver said lately about this skill, as the exercise it leads to; null: nothing that changes it. */
export function toldAbout(skill: SkillId, history: readonly StoredPlan[], day: string): Choice | null {
  const last = [...history]
    .filter((p) => p.day < day && daysBetween(p.day, day) <= ANSWER_DAYS && p.session?.answer?.skill === skill)
    .sort((a, b) => (a.day < b.day ? 1 : -1))[0]?.session?.answer;
  const c = last && choicesFor(skill)?.find((x) => x.id === last.id);
  return c?.how ? c : null;
}

// ─── the end ───

const list = (xs: readonly string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
/** "20 crosses"; without the subordinate part of a title. */
export const shortTitle = (b: Pick<StoredBlock, "title">) => b.title.split(",")[0];

function doneText(plan: StoredPlan, ms: number): string {
  const did = plan.blocks.filter((b) => b.done > 0 && !isWarmUp(b)).map((b) => (isDone(b) ? shortTitle(b) : `${b.done} of ${shortTitle(b)}`));
  if (!did.length) return "That was only the warm-up.";
  const min = Math.round(ms / MINUTE);
  return `You did ${list(did)}${min >= 5 ? ` in ${min} minutes` : ""}.`;
}
/** Fewer tries say nothing worth taking home. */
const ENOUGH = 8;
function learnedText(plan: StoredPlan): string {
  const drill = drillOf(plan);
  if (!drill || drill.done < ENOUGH) return "";
  const k = plan.blocks.indexOf(drill);
  const solves = plan.blocks.slice(k + 1).find((b) => b.spec.type === "solves" && b.spec.mark !== "any" && b.done >= ENOUGH);
  if (!solves) return isPassed(drill) ? `The drill works now: ${lower(reachedText(drill))}` : `The drill is still hard: ${lower(reachedText(drill))}`;
  if (isPassed(solves)) return `It showed in your solves too: ${lower(reachedText(solves))}`;
  return isPassed(drill) ? `In the drill it works, in a solve not yet: ${lower(reachedText(solves))}` : `Neither the drill nor the solves are there yet: ${lower(reachedText(solves))}`;
}
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
function tomorrowText(next: StoredPlan | null): string {
  const main = next && (drillOf(next) ?? next.blocks[0]);
  if (!main) return "";
  const solves = next.blocks[next.blocks.indexOf(main) + 1];
  return `Next time: ${shortTitle(main)}${solves ? `, then ${shortTitle(solves)}` : ""}.`;
}
/** At most three sentences: what was done, the one thing it showed, what comes next time. `next`: the plan as it would be made tomorrow. */
export const endText = (plan: StoredPlan, ms: number, next: StoredPlan | null): string[] => [doneText(plan, ms), learnedText(plan), tomorrowText(next)].filter(Boolean);
