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
 *   answerQuestion()   and goOn(), leave()
 *
 * Everything that must survive a reload is in the plan (StoredPlan.session).
 * The moment itself is not: it follows from a block that has just been
 * finished, and whoever reloads there goes on from the Coach page.
 */

import { isDone } from "../logic/coach/progress";
import {
  type Choice,
  NEW_TEXT,
  WARM_MS,
  drillOf,
  endText,
  guessAfter,
  guessText,
  isNew,
  isWarmUp,
  leftInRound,
  lessonDue,
  lostIn,
  mostLost,
  nextBlock,
  questionAfter,
  reachedText,
  roundNow,
  roundsOf,
  shortTitle,
  spentMs,
  thinkOf,
  verdictText,
  warmUp,
} from "../logic/coach/session";
import { bestChange, changeText, numbersText, practised } from "../logic/coach/review";
import { type GuessStage, type StoredBlock, type StoredPlan, isSolves } from "../logic/coach/types";
import { cueFor, howOf } from "../logic/practice/howTo";
import { coachSnapshot, coachSolves, rowOfSolve } from "./coachData";
import { changePlan, onBlockTry, onCoachPlanChange, planAfterToday, startBlock, storedPlans, todaysPlan } from "./coachPlan";
import type { Moment as SolveMoment } from "./exampleSolve";
import { stop as putSetAway } from "./focusSet";
import { type Lesson, NO_LESSON, forgetLesson, lessonFor, prepareLesson } from "./lesson";
import { openTab } from "./tabNav";
import { getTrainerAttempts } from "./trainerStore";
import { hush, say } from "./voice";

/** Left alone for this long, a finished block is no reason to take over the screen. */
const LIVE_MS = 30 * 60_000;

export type Moment =
  /** After a block: what was reached, and what comes next. `said`: the answer to an answer. `opening`: before the day's drill. */
  | { kind: "next"; reached: string; verdict: string; said: string; opening: { better: string; why: string; note: string } | null; next: { id: string; title: string; goal: string; think: string } }
  /** Now and then before the day's drill: what got better, and the weakness in solves of the user's own. */
  | { kind: "lesson"; reached: string; better: string; why: string; title: string; moments: SolveMoment[] }
  | { kind: "question"; reached: string; verdict: string; choices: Choice[] }
  /** Before the result of the timed solves. */
  | { kind: "guess"; solves: number }
  /** From one round to the next: it is open already, this only says so. */
  | { kind: "round"; id: string; text: string; think: string }
  | { kind: "end"; said: string; sentences: string[] };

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

/** For the button: not begun, under way, or done for today. */
export function sessionState(p: StoredPlan): "new" | "open" | "done" {
  if (!next(p)) return "done";
  return p.session || p.blocks.some((b) => b.startedAt !== null) ? "open" : "new";
}

/** The hands are warm: at least three solves or tries in the last minutes. */
function isWarm(now = Date.now()): boolean {
  const lately = [...coachSolves().slice(0, 3), ...getTrainerAttempts().slice(-3)].filter((x) => x.endedAt > now - WARM_MS);
  return lately.length >= 3;
}

/** Starts today's session, or goes on with it. */
export async function startSession(): Promise<void> {
  asks++;
  const plan = todaysPlan();
  if (!plan) return;
  changePlan((p) => {
    if (p.session) delete p.session.endedAt;
    else {
      p.session = { startedAt: Date.now() };
      // before there is anything to go by the plan is solves alone, and needs none
      if (p.blocks.some((b) => !isSolves(b.skill)) && p.blocks.every((b) => b.startedAt === null) && !isWarm()) p.blocks = [warmUp(p), ...p.blocks];
    }
  });
  const now = todaysPlan()!;
  const b = next(now);
  if (!b) return end();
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
async function open(b: Pick<StoredBlock, "id">, then: Moment | null = null): Promise<void> {
  hush();
  // a finished set still on show belongs to the block before
  putSetAway();
  if (todaysPlan()?.session?.on !== b.id)
    changePlan((p) => {
      if (p.session) p.session.on = b.id;
    });
  await startBlock(b.id);
  show(then);
}

const some = (n: number, b: StoredBlock) => (isSolves(b.skill) ? `${n} timed ${n === 1 ? "solve" : "solves"}` : shortTitle({ title: b.title.replace(/^\d+/, String(n)) }));
/** The other one's turn. */
function nextRound(b: StoredBlock, pair: readonly [StoredBlock, StoredBlock]): void {
  const n = leftInRound(pair, b);
  // made easier or harder at its last try: said now, when it is that one's turn again
  const changed = b.changed?.done === b.done ? b.changed.said : "";
  const think = changed || thinkOf(b);
  const text = `Now ${some(n, b)}.`;
  void open(b, { kind: "round", id: `${b.id}-${b.done}`, text, think }).then(
    () => say(`${text}${(changed || isSolves(b.skill)) && think ? ` ${think}` : ""}`, "ready", true),
    // it could not be opened: the full moment has a button to try again
    () => between(todaysPlan()!, pair[0].id === b.id ? pair[1] : pair[0])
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
  return best ? changeText(best, p.level) : "";
}
const whyOf = (b: StoredBlock) => [b.intro, b.why].filter(Boolean).join(" ");
const lessonHeld = (b: StoredBlock) =>
  changePlan((p) => {
    if (p.session) p.session.lesson = b.skill;
  });

/** As a lesson begins. Afterwards, or skipped, what comes next as always. */
function showLesson(p: StoredPlan, b: StoredBlock, { moments, good }: Lesson, reached: string): void {
  show({ kind: "lesson", reached, better: better(p) || (good ? `This went well: ${good.title} ${good.text}` : ""), why: whyOf(b), title: `${moments.length === 2 ? "Two" : "Three"} of your newest solves show it.`, moments });
  lessonHeld(b);
  forgetLesson();
  if (reached) say(reached, "ready", true);
  say(`${moments.length === 2 ? "Two" : "Three"} of your newest solves show today's subject.`, undefined, true);
}
/** What was waited for is no longer wanted once the session went on another way. */
let asks = 0;
function between(p: StoredPlan, last: StoredBlock, said = ""): void {
  const b = next(p);
  if (!b) return end(said);
  const due = isDue(p, b);
  const lesson = due ? lessonFor(b, !better(p)) : NO_LESSON;
  const go = ({ moments, good }: Lesson) => (moments.length ? showLesson(p, b, { moments, good }, reachedText(last)) : comesNext(p, b, { reached: reachedText(last), verdict: verdictText(last), said }, due));
  if (!(lesson instanceof Promise)) return go(lesson);
  // a second at most, over the page of the block before
  const ask = ++asks;
  void lesson.then((l) => {
    const now = todaysPlan();
    if (ask === asks && !moment && now?.session?.endedAt === undefined && now && next(now)?.id === b.id) go(l);
  });
}
/** `due`: what got better is said here, for there was nothing to show it with; null: it has been said, and why as well. */
function comesNext(p: StoredPlan, b: StoredBlock, told: { reached: string; verdict: string; said: string }, due: boolean | null): void {
  const first = b.id === drillOf(p)?.id && b.done === 0;
  const best = due ? better(p) : "";
  const note = first && isNew(b, before(p), p.day) ? NEW_TEXT : "";
  show({ kind: "next", ...told, opening: first ? { better: best, why: due === null ? "" : whyOf(b), note } : null, next: { id: b.id, title: shortTitle(b), goal: b.goal, think: thinkOf(b) } });
  if (best) lessonHeld(b);
  if (told.said || told.reached) say(told.said || told.reached, "ready", true);
  say(`Next: ${shortTitle(b)}.`, undefined, true);
}
let blockOver: string | null = null;
function finished(p: StoredPlan, b: StoredBlock): void {
  blockOver = b.id;
  const choices = questionAfter(b, p, storedPlans());
  if (!choices) {
    const pair = roundsOf(p);
    const now = pair?.some((x) => x.id === b.id) ? roundNow(pair) : null;
    if (pair && now) return nextRound(now, pair);
    if (guessAfter(b, p, storedPlans(), lostNow(p))) {
      show({ kind: "guess", solves: b.done });
      return say("Before you see the result: which part cost you most?", "ready", true);
    }
    return between(p, b);
  }
  show({ kind: "question", reached: reachedText(b), verdict: verdictText(b), choices });
  say(reachedText(b), "ready", true);
  say("What stopped you most?", undefined, true);
}

/** Null: skipped, which changes nothing. */
export function answerQuestion(choice: Choice | null): void {
  const plan = todaysPlan();
  const b = plan?.blocks.find((x) => x.id === blockOver);
  if (!plan || !b?.done || moment?.kind !== "question") return;
  changePlan((p) => {
    if (!p.session) return;
    p.session.asked = b.id;
    if (!choice) return;
    p.session.answer = { skill: b.skill, id: choice.id };
    // the solves that follow ask for what was the matter
    const how = choice.how ?? howOf(b);
    const after = p.blocks[p.blocks.indexOf(p.blocks.find((x) => x.id === b.id)!) + 1];
    if (how && after && isSolves(after.skill) && !isWarmUp(after) && !isDone(after)) after.why = cueFor(how);
  });
  between(todaysPlan()!, b, choice?.then);
}

/** What the timed solves of this session took over the goal, stage by stage. */
function lostNow(p: StoredPlan) {
  const since = p.blocks.find((b) => isSolves(b.skill) && !isWarmUp(b))?.startedAt;
  if (!since) return null;
  return lostIn(coachSolves().filter((s) => s.endedAt >= since).flatMap((s) => rowOfSolve(s) ?? []), p.level);
}
/** Null: skipped. Then the measured answer, on the next screen. */
export function answerGuess(said: GuessStage | null): void {
  const plan = todaysPlan();
  const b = plan?.blocks.find((x) => x.id === blockOver);
  const lost = plan && lostNow(plan);
  if (!plan || !b || !lost || moment?.kind !== "guess") return;
  changePlan((p) => {
    if (p.session) p.session.guess = { said, was: mostLost(lost) };
  });
  between(todaysPlan()!, b, said ? guessText(said, lost, plan.level) : "");
}

/** From the moment to the next block. */
export function goOn(): void {
  if (moment?.kind === "question") return answerQuestion(null);
  if (moment?.kind === "guess") return answerGuess(null);
  if (moment?.kind === "lesson") {
    const p = todaysPlan();
    const b = p && next(p);
    return b ? comesNext(p, b, { reached: "", verdict: "", said: "" }, null) : leave();
  }
  if (moment?.kind !== "next") return leave();
  open(moment.next).catch(() => {
    failed = true;
    for (const l of [...listeners]) l();
  });
}

/** What the day was about, in today's solves and in those of the week before. */
function numbersNow(p: StoredPlan): string {
  const drill = drillOf(p);
  const since = p.blocks.find((b) => isSolves(b.skill) && !isWarmUp(b))?.startedAt;
  if (!drill || !since) return "";
  const rowsOf = (from: number, to: number) => coachSolves().filter((s) => s.endedAt >= from && s.endedAt < to).slice(0, 100).flatMap((s) => rowOfSolve(s) ?? []);
  return numbersText(drill.skill, rowsOf(since, Infinity), rowsOf(p.session!.startedAt - WEEK_MS, p.session!.startedAt));
}
const WEEK_MS = 7 * 86_400_000;

/** That was it for now: by the plan, or because the user says so. What is open can still be gone on with today. */
export function end(said = ""): void {
  const p = todaysPlan();
  if (!p?.session) return show(null);
  // stopped before the first try: there is nothing to sum up
  if (!p.blocks.some((b) => b.done > 0)) return leave();
  const ms = spent(p);
  changePlan((x) => {
    if (x.session) x.session.endedAt = Date.now();
  });
  const sentences = endText(p, ms, planAfterToday(), numbersNow(p));
  show({ kind: "end", said, sentences });
  say(said, "ready", true);
  sentences.forEach((s, k) => say(s, k ? undefined : "passed", true));
}
export function leave(): void {
  putSetAway();
  openTab("coach");
  show(null);
}

/** The solves are to warm up: nothing about their times is said. */
export const warmingUp = (): boolean => {
  const p = todaysPlan();
  return !!p?.blocks.some((b) => isWarmUp(b) && b.id === p.session?.on);
};

/** Blocks known to be done, of which day: only one that has just become done is news. */
let known: { day: string; done: Set<string> } | null = null;
const doneIn = (p: StoredPlan) => new Set(p.blocks.filter(isDone).map((b) => b.id));
function look(): void {
  const p = todaysPlan();
  if (!p) return void (known = null);
  const done = doneIn(p);
  const was = known;
  known = { day: p.day, done };
  if (was?.day !== p.day || !p.session || p.session.endedAt !== undefined || (moment && moment.kind !== "round")) return;
  if (lastDone(p) <= Date.now() - LIVE_MS) return;
  const b = p.blocks.find((x) => done.has(x.id) && !was.done.has(x.id));
  if (b) return finished(p, b);
  // the share of this round is done: the other one's turn, but only from the one whose turn it was
  const pair = roundsOf(p);
  const now = pair && roundNow(pair);
  const on = p.session.on;
  if (pair && now && on !== now.id && pair.some((x) => x.id === on)) nextRound(now, pair);
}
onCoachPlanChange(look);
/** Exercises whose page says nothing itself (the cross, the lookahead drill and the timer have their own sentence). */
onBlockTry((b, passed) => {
  const t = b.spec.type;
  if (t !== "solves" && t !== "cross" && t !== "cross-pair" && t !== "cross-pairs" && t !== "lookahead" && !isDone(b)) say(passed ? "Passed." : "Not passed.");
});
if (typeof window !== "undefined") queueMicrotask(look);

/** For the tests: what a reload does. */
export function resetSession(): void {
  asks++;
  moment = null;
  known = null;
  blockOver = null;
  look();
}
