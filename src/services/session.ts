/**
 * Runs today's session: one start, and each block leads to the next without a
 * mouse (rules and words: logic/coach/session). The blocks are practised on
 * their own pages; when one is done, the moment between two of them
 * (components/coach/SessionMoment) covers whatever page is open.
 *
 * Drill and solves alternate in short rounds where that helps (`roundsOf`).
 * That many full stops would be in the way, so a change of rounds asks for
 * nothing: the next page opens at once and a few words say what it is, until
 * the first turn.
 *
 *   startSession()     from the first block, or on from where it was left
 *   sessionMoment()    what the moment shows; null: practise
 *   goOn(), leave()
 *
 * Everything that must survive a reload is in the plan (StoredPlan.session).
 * The moment itself is not: it follows from a block that has just been
 * finished, and whoever reloads there goes on from the Coach page.
 */

import { useSyncExternalStore } from "react";
import { isDone } from "../logic/coach/progress";
import {
  NEW_TEXT,
  WARM_MS,
  drillOf,
  endText,
  isNew,
  isWarmUp,
  leftInRound,
  lessonDue,
  nextBlock,
  reachedText,
  roundNow,
  roundsOf,
  shortTitle,
  spentMs,
  thinkOf,
  warmUp,
} from "../logic/coach/session";
import { gapOf } from "../logic/coach/goal";
import { MIN_SIDE, bestChange, changeText, practised, weeksText } from "../logic/coach/review";
import { moveText } from "../logic/lookahead/words";
import { exerciseName, midSentence } from "../logic/coach/names";
import { type CoachRow, type StoredBlock, type StoredPlan, isSlowSet, isSmall, isSolves } from "../logic/coach/types";
import { caseSolves, coachSnapshot, coachSolves, rowOfSolve } from "./coachData";
import { changePlan, changedElsewhere, isAway, onBlockTry, onCoachPlanChange, planAfterToday, startBlock, stepAway, stopsToday, storedPlans, todaysPlan, wasRead } from "./coachPlan";
import type { Moment as SolveMoment } from "./exampleSolve";
import { current as setOnShow, stop as putSetAway, subscribe as onSet } from "./focusSet";
import { onPractising, opened, setOpened } from "./practising";
import { type Lesson, NO_LESSON, forgetLesson, lessonFor, prepareLesson } from "./lesson";
import { openTab } from "./tabNav";
import { lookaheadSettings, stepAfterSet } from "./lookahead";
import { getTrainerAttempts } from "./trainerStore";
import { hasVoice, hush, say, setVoiceOn, voiceAsked } from "./voice";

/** Left alone for this long, a finished block is no reason to take over the screen. */
const LIVE_MS = 30 * 60_000;

export type Moment =
  /** Asked once, at the first start: talk while practising? */
  | { kind: "voice" }
  /** Between two blocks: one is over (`last`; null: none was), and what comes next: its name, one sentence, the goal. */
  | { kind: "next"; id: string; last: string | null; name: string; say: string; note: string; goal: string }
  /** Now and then before the day's drill: what got better, and the weakness in solves of the user's own. */
  | { kind: "lesson"; better: string; why: string; title: string; moments: SolveMoment[] }
  /** From one round to the next: it is open already, this only says so. */
  | { kind: "round"; id: string; block: string; last: string; text: string; think: string }
  | { kind: "end"; sentences: string[] };

let moment: Moment | null = null;
let failed = false;
const listeners = new Set<() => void>();
export function onSessionMoment(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const sessionMoment = (): Moment | null => moment;
/** The next block could not be opened. */
export const sessionFailed = (): boolean => failed;
function show(next: Moment | null): void {
  moment = next;
  failed = false;
  for (const l of [...listeners]) l();
}

const lastDone = (p: StoredPlan) => Math.max(p.session?.startedAt ?? 0, ...p.blocks.map((b) => Math.max(b.startedAt ?? 0, b.lastAt ?? 0)));
const spent = (p: StoredPlan, now = Date.now()) => spentMs(p, p.session?.startedAt ?? now, now);
const next = (p: StoredPlan) => nextBlock(p, spent(p));
/** What the button opens; null: today's session is done. */
export const nextUp = next;

/** For the button: not begun, under way, or done for today. */
export function sessionState(p: StoredPlan): "new" | "open" | "done" {
  if (!next(p)) return "done";
  return p.session || p.blocks.some((b) => b.startedAt !== null) ? "open" : "new";
}

/** The hands are warm: at least three solves or tries in the last minutes. */
function isWarm(now = Date.now()): boolean {
  const lately = [...caseSolves().slice(0, 3), ...getTrainerAttempts().slice(-3)].filter((x) => x.endedAt > now - WARM_MS);
  return lately.length >= 3;
}

/** Whether a start now begins with a warm-up. */
export const beginsWarm = (p: StoredPlan): boolean => !p.session && p.blocks.some((b) => !isSolves(b.skill)) && p.blocks.every((b) => b.startedAt === null) && !isWarm();

/** Starts today's session, or goes on with it. */
export async function startSession(): Promise<void> {
  // only where there is a voice on this computer: the question is about talking
  if (todaysPlan() && !voiceAsked() && hasVoice()) return show({ kind: "voice" });
  return start();
}
/** "Shall I talk to you while you practise?" Then the session begins. */
export function answerVoice(yes: boolean): void {
  setVoiceOn(yes);
  start().catch(() => {
    show(null);
    openTab("coach");
  });
}
async function start(): Promise<void> {
  asks++;
  reading = null;
  const plan = todaysPlan();
  if (!plan) return;
  // before there is anything to go by the plan is solves alone, and needs no warm-up
  const warm = beginsWarm(plan);
  changePlan((p) => {
    if (p.session) delete p.session.endedAt;
    else {
      p.session = { startedAt: Date.now() };
      if (warm) p.blocks = [warmUp(p), ...p.blocks];
    }
  });
  const now = todaysPlan()!;
  const b = next(now);
  if (!b) return end();
  hush();
  const drill = drillOf(now);
  if (drill && isDue(now, drill)) {
    // looked for behind the warm-up; without one, now
    prepareLesson(drill, !better(now));
    if (b.id === drill.id) {
      const lesson = await lessonFor(b, !better(now));
      if (lesson.moments.length) return showLesson(now, b, lesson, "");
    }
  }
  await open(b);
}
/** The block opened last, and how many of it were done then: until the next one is, it has just begun again. */
let begun: { id: string; done: number } | null = null;
/** Nothing of this block was tried since it was opened: what it asks for, and how the cube is held, is still news. */
export const justBegun = (b: { id: string; done: number }): boolean => b.done === (begun?.id === b.id ? begun.done : 0);
async function open(b: Pick<StoredBlock, "id">, then: Moment | null = null): Promise<void> {
  reading = null;
  begun = { id: b.id, done: todaysPlan()?.blocks.find((x) => x.id === b.id)?.done ?? 0 };
  // a finished set still on show belongs to the block before
  putSetAway();
  if (todaysPlan()?.session?.on !== b.id)
    changePlan((p) => {
      if (p.session) p.session.on = b.id;
    });
  await startBlock(b.id);
  show(then);
}

const some = (n: number, b: StoredBlock) => (isSolves(b.skill) ? `${n} ${isSlowSet(b) ? "slow" : "timed"} ${n === 1 ? "solve" : "solves"}` : shortTitle({ title: b.title.replace(/^\d+/, String(n)) }));
/** The other one's turn. */
function nextRound(b: StoredBlock, n: number, last: StoredBlock): void {
  // made easier or harder at its last try: said now, when it is that one's turn again
  const changed = b.changed?.done === b.done ? b.changed.said : "";
  const think = changed || thinkOf(b);
  const text = `Now ${some(n, b)}.`;
  void open(b, { kind: "round", id: `${b.id}-${b.done}`, block: b.id, last: last.id, text, think }).then(
    () => say(`${text}${(changed || isSolves(b.skill)) && think ? ` ${think}` : ""}`, "ready", true),
    // it could not be opened: the full moment has a button to try again
    () => between(todaysPlan()!, last)
  );
}
/** The first turn after a change of rounds, or its time is over. */
export function roundSeen(): void {
  if (moment?.kind === "round") show(null);
}

const before = (p: StoredPlan) => storedPlans().filter((x) => x.day < p.day);
const isDue = (p: StoredPlan, b: StoredBlock) => lessonDue(b, p, before(p));
/** What got better, if the numbers show it. */
function better(p: StoredPlan): string {
  const best = bestChange(practised(before(p), coachSnapshot().all));
  return best ? changeText(best, p.level, gapOf(coachSnapshot().rows, p.level)) : "";
}
const whyOf = (b: StoredBlock) => [b.intro, b.why].filter(Boolean).join(" ");
const lessonHeld = (b: StoredBlock) =>
  changePlan((p) => {
    if (p.session) p.session.lesson = b.skill;
  });

/** As a lesson begins. Afterwards, or skipped, what comes next as always. */
function showLesson(p: StoredPlan, b: StoredBlock, { moments, good }: Lesson, reached: string): void {
  // held only once it was gone through or passed over: a reload in the middle of it brings it again
  show({ kind: "lesson", better: better(p) || (good ? `One of your newest solves went well: ${good.title.replace(/^This F2L/, "its F2L")} ${good.text}` : ""), why: whyOf(b), title: `${moments.length === 2 ? "Two" : "Three"} of your newest solves show it.`, moments });
  forgetLesson();
  if (reached) say(reached, "ready", true);
  say(`${moments.length === 2 ? "Two" : "Three"} of your newest solves show today's subject.`, undefined, true);
}
/** What was waited for is no longer wanted once the session went on another way. */
let asks = 0;
function between(p: StoredPlan, last: StoredBlock): void {
  const b = next(p);
  if (!b) return end();
  const due = isDue(p, b);
  const lesson = due ? lessonFor(b, !better(p)) : NO_LESSON;
  const go = ({ moments, good }: Lesson) => (moments.length ? showLesson(p, b, { moments, good }, reachedText(last)) : comesNext(p, b, reachedText(last), last.id));
  if (!(lesson instanceof Promise)) return go(lesson);
  // a second at most, over the page of the block before
  const ask = ++asks;
  void lesson.then((l) => {
    const now = todaysPlan();
    if (ask === asks && !moment && now?.session?.endedAt === undefined && now && next(now)?.id === b.id) go(l);
  });
}
function comesNext(p: StoredPlan, b: StoredBlock, reached: string, last: string | null = null): void {
  const first = b.id === drillOf(p)?.id && b.done === 0;
  const name = exerciseName(b);
  // which algorithm, which cases: the name alone does not say it
  const exact = b.test || isSmall(b.skill) ? `${b.title}.` : "";
  show({ kind: "next", id: b.id, last, name, say: exact || thinkOf(b) || `${b.title}.`, note: first && isNew(b, before(p), p.day) ? NEW_TEXT : "", goal: /^[A-Z][a-z]/.test(b.goal) ? midSentence(b.goal) : b.goal });
  if (reached) say(reached, "ready", true);
  say(`Next: ${name}.`, undefined, true);
}
function finished(p: StoredPlan, b: StoredBlock): void {
  const pair = roundsOf(p);
  const now = pair?.some((x) => x.id === b.id) ? roundNow(pair) : null;
  if (pair && now) return nextRound(now, leftInRound(pair, now), b);
  // the slow solves are over and those at full speed come: nothing to read, nothing to press
  const then = next(p);
  if (then && isSlowSet(b) && isSolves(then.skill)) return nextRound(then, then.target - then.done, b);
  between(p, b);
}

/** From the moment to the next block. */
export function goOn(): void {
  if (moment?.kind === "lesson") {
    const p = todaysPlan();
    const b = p && next(p);
    if (!b) return leave();
    lessonHeld(b);
    return comesNext(p, b, "");
  }
  if (moment?.kind !== "next") return leave();
  hush();
  open(moment).catch(() => {
    failed = true;
    for (const l of [...listeners]) l();
  });
}

/** The solves the coach has read, with those of this session: he read them when his page was open. */
function allRows(p: StoredPlan): CoachRow[] {
  const from = p.session!.startedAt;
  return [...coachSolves().filter((s) => s.endedAt >= from).flatMap((s) => rowOfSolve(s) ?? []), ...coachSnapshot().all.filter((r) => r.at < from)];
}
/** The opening is passed over: straight to the exercise, whose page says itself what to do. */
export function skipLesson(): void {
  const p = todaysPlan();
  const b = p && next(p);
  if (moment?.kind !== "lesson" || !b) return;
  lessonHeld(b);
  hush();
  // it could not be opened: the full moment has a button to try again
  open(b).catch(() => comesNext(p, b, ""));
}

/** What the solves say about the day's drill, or when they can say something. Judged as everywhere: today's average next to last week's would look like a change on any good day. */
function numbersNow(p: StoredPlan): string {
  const skill = drillOf(p)?.skill;
  const soFar = practised([...before(p), p], allRows(p)).find((x) => x.skill === skill);
  return !soFar || soFar.nBefore < MIN_SIDE ? "" : weeksText(soFar);
}

/** Passed, and still the same tomorrow: what it takes to move on (logic/lookahead/steps). */
function stepNote(p: StoredPlan): string {
  const spec = drillOf(p)?.spec;
  if (spec?.type !== "lookahead" || !spec.step) return "";
  const now = lookaheadSettings();
  const move = stepAfterSet(now);
  return move.notHad ? "It gets harder once you have the next pair 4 times in 5." : move.first ? (moveText(now.step, move) ?? "") : "";
}

/** That was it for now: by the plan, or because the user says so. What is open can still be gone on with today. */
export function end(): void {
  const p = todaysPlan();
  if (!p?.session) return show(null);
  // stopped before the first try: there is nothing to sum up
  if (!p.blocks.some((b) => b.done > 0)) return leave();
  const ms = spent(p);
  // stopped here: what comes next is not said any more
  if (moment?.kind === "next") hush();
  changePlan((x) => {
    if (x.session) x.session.endedAt = Date.now();
  });
  const sentences = endText(p, ms, planAfterToday(), [stopsToday(p), numbersNow(p)].filter(Boolean).join(" "), stepNote(p));
  show({ kind: "end", sentences });
  sentences.forEach((s, k) => say(s, k ? undefined : "passed", true));
}
export function leave(): void {
  // an opening still being looked for does not come up over the plan
  asks++;
  reading = null;
  hush();
  stepAway();
  putSetAway();
  setOpened(null);
  openTab("coach");
  show(null);
}

/** The block whose turn it is. */
const onNow = (): StoredBlock | undefined => {
  const p = todaysPlan();
  return p?.session?.endedAt === undefined ? p?.blocks.find((b) => b.id === p.session?.on) : undefined;
};
/** The solves are to warm up: nothing about their times is said. Not once they are done, or whoever stopped solves on their own. */
export const warmingUp = (): boolean => {
  const b = onNow();
  return !!b && isWarmUp(b) && !isDone(b) && opened() === b.id;
};
/** …or slow on purpose, in a session or not: they have a mark, but no time. Whoever stopped for today, or solves in between, has put their set away and solves as always: those count. */
export const slowSolves = (): boolean => {
  const p = todaysPlan();
  return !!p?.blocks.some((b) => isSlowSet(b) && b.startedAt !== null && !isDone(b) && (!p.session || setOnShow()?.block?.id === b.id));
};
/** What the solves are for now, where a time says the wrong thing: to get warm, or slow on purpose. */
export type Calm = "warm" | "slow" | null;
export const calmNow = (): Calm => (warmingUp() ? "warm" : slowSolves() ? "slow" : null);
const onCalm = (fn: () => void) => {
  const offs = [onCoachPlanChange(fn), onSet(fn), onPractising(fn)];
  return () => offs.forEach((off) => off());
};
export const useCalm = (): Calm => useSyncExternalStore(onCalm, calmNow);

/** The block whose last try, or the last one of its round, was missed: its page says why, and is left only when that has been read. */
let reading: string | null = null;
/** The timer has nothing to go on with by the cube, a few turns in a row have nothing to read, and an F2L case is turned right before it counts. */
const explains = (b: StoredBlock) => !["solves", "turns", "f2l-cases"].includes(b.spec.type);
/** Its page waits for "Go on", as a finished one does. */
export const isHeld = (id: string): boolean => reading === id;
/** What a page's button says and does when its block is done, or its round. */
export const afterWords = (): string => (reading ? "Go on" : "Back to the plan");
export function afterBlock(): void {
  const p = todaysPlan();
  const b = p?.blocks.find((x) => x.id === reading);
  reading = null;
  if (p && b) finished(p, b);
  else leave();
}

/** Blocks known to be done, of which day: only one that has just become done is news. `passed`: of each block. */
let known: { day: string; done: Set<string>; passed: Map<string, number> } | null = null;
const doneIn = (p: StoredPlan) => new Set(p.blocks.filter(isDone).map((b) => b.id));
function look(): void {
  const p = todaysPlan();
  if (!p) return void (known = null);
  const done = doneIn(p);
  const was = known;
  known = { day: p.day, done, passed: new Map(p.blocks.map((b) => [b.id, b.passed])) };
  // Practised in another tab: that one leads on. Two would both speak and open the next block, and what is said here is out of date.
  if (changedElsewhere()) return void (moment && show(null));
  if (was?.day !== p.day || !p.session || p.session.endedAt !== undefined || (moment && moment.kind !== "round")) return;
  if (isAway(p)) return;
  const missed = (x: StoredBlock) => explains(x) && !wasRead() && x.passed === was.passed.get(x.id);
  if (reading) {
    // tried again there instead of going on: a pass goes on by itself
    const held = p.blocks.find((x) => x.id === reading);
    if (held && !missed(held)) {
      reading = null;
      finished(p, held);
    }
    return;
  }
  if (lastDone(p) <= Date.now() - LIVE_MS) return;
  const b = p.blocks.find((x) => done.has(x.id) && !was.done.has(x.id));
  if (b && missed(b)) return void (reading = b.id);
  if (b) return finished(p, b);
  // the share of this round is done: the other one's turn, but only from the one whose turn it was
  const pair = roundsOf(p);
  const now = pair && roundNow(pair);
  const on = p.session.on;
  const last = pair?.find((x) => x.id === on);
  if (!pair || !now || !last || on === now.id) return;
  if (missed(last)) reading = last.id;
  else nextRound(now, leftInRound(pair, now), last);
}
onCoachPlanChange(look);
/** Exercises whose page says nothing itself (the cross and its ideas, the lookahead drill, the timer and the five minutes of an algorithm have their own sentence). */
onBlockTry((b, passed) => {
  const t = b.spec.type;
  if (t === "drill" && (b.spec.alternate || b.spec.learn)) return;
  if (t !== "solves" && t !== "cross" && t !== "cross-along" && t !== "cross-bottom" && t !== "cross-pair" && t !== "cross-pairs" && t !== "lookahead" && !isDone(b) && !passed) say("Not passed.");
});
if (typeof window !== "undefined") queueMicrotask(look);

/** For the tests: what a reload does. */
export function resetSession(): void {
  asks++;
  begun = null;
  reading = null;
  moment = null;
  known = null;
  look();
}
