/**
 * Runs today's session: one start, and each block leads to the next without a
 * mouse (rules and words: logic/coach/session). The blocks are practised on
 * their own pages; when one is done, the moment between two of them
 * (components/coach/SessionMoment) covers whatever page is open.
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
import { type Choice, WARM_MS, endText, isWarmUp, nextBlock, questionAfter, reachedText, shortTitle, spentMs, thinkOf, verdictText, warmUp } from "../logic/coach/session";
import { type StoredBlock, type StoredPlan, isSolves } from "../logic/coach/types";
import { cueFor, howOf } from "../logic/practice/howTo";
import { coachSolves } from "./coachData";
import { changePlan, onBlockTry, onCoachPlanChange, planAfterToday, startBlock, storedPlans, todaysPlan } from "./coachPlan";
import { stop as putSetAway } from "./focusSet";
import { openTab } from "./tabNav";
import { getTrainerAttempts } from "./trainerStore";
import { hush, say } from "./voice";

/** Left alone for this long, a finished block is no reason to take over the screen. */
const LIVE_MS = 30 * 60_000;

export type Moment =
  /** After a block: what was reached, and what comes next. `said`: the answer to an answer. */
  | { kind: "next"; reached: string; verdict: string; said: string; next: { id: string; title: string; goal: string; think: string } }
  | { kind: "question"; reached: string; verdict: string; choices: Choice[] }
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
  const b = next(todaysPlan()!);
  if (!b) return end();
  await open(b);
}
async function open(b: Pick<StoredBlock, "id">): Promise<void> {
  hush();
  // a finished set still on show belongs to the block before
  putSetAway();
  await startBlock(b.id);
  show(null);
}

function between(p: StoredPlan, last: StoredBlock, said = ""): void {
  const b = next(p);
  if (!b) return end();
  const reached = reachedText(last);
  show({ kind: "next", reached, verdict: verdictText(last), said, next: { id: b.id, title: shortTitle(b), goal: b.goal, think: thinkOf(b) } });
  say(said || reached, "ready", true);
  say(`Next: ${shortTitle(b)}.`, undefined, true);
}
let blockOver: string | null = null;
function finished(p: StoredPlan, b: StoredBlock): void {
  blockOver = b.id;
  const choices = questionAfter(b, p, storedPlans());
  if (!choices) return between(p, b);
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
    if (how && after && isSolves(after.skill) && !isWarmUp(after) && after.startedAt === null) after.why = cueFor(how);
  });
  between(todaysPlan()!, b, choice?.then);
}

/** From the moment to the next block. */
export function goOn(): void {
  if (moment?.kind === "question") return answerQuestion(null);
  if (moment?.kind !== "next") return leave();
  open(moment.next).catch(() => {
    failed = true;
    for (const l of [...listeners]) l();
  });
}

/** That was it for now: by the plan, or because the user says so. What is open can still be gone on with today. */
export function end(): void {
  const p = todaysPlan();
  if (!p?.session) return show(null);
  const ms = spent(p);
  changePlan((x) => {
    if (x.session) x.session.endedAt = Date.now();
  });
  const sentences = endText(p, ms, planAfterToday());
  show({ kind: "end", sentences });
  sentences.forEach((s, k) => say(s, k ? undefined : "passed", true));
}
export function leave(): void {
  putSetAway();
  openTab("coach");
  show(null);
}

/** Blocks known to be done, of which day: only one that has just become done is news. */
let known: { day: string; done: Set<string> } | null = null;
const doneIn = (p: StoredPlan) => new Set(p.blocks.filter(isDone).map((b) => b.id));
function look(): void {
  const p = todaysPlan();
  if (!p) return void (known = null);
  const done = doneIn(p);
  const was = known;
  known = { day: p.day, done };
  if (was?.day !== p.day || !p.session || p.session.endedAt !== undefined || moment) return;
  const b = p.blocks.find((x) => done.has(x.id) && !was.done.has(x.id));
  if (b && lastDone(p) > Date.now() - LIVE_MS) finished(p, b);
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
  moment = null;
  known = null;
  blockOver = null;
  look();
}
