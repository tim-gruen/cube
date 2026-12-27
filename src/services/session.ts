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
import { changePlan, changedElsewhere, onBlockTry, onCoachPlanChange, planAfterToday, startBlock, storedPlans, todaysPlan } from "./coachPlan";
import { stop as putSetAway } from "./focusSet";
import { openTab } from "./tabNav";
import { getTrainerAttempts } from "./trainerStore";
import { hush, say } from "./voice";

/** Left alone for this long, a finished block is no reason to take over the screen. */
const LIVE_MS = 30 * 60_000;

export type Moment =
  /** After a block: what was reached, and what comes next. `said`: the answer to an answer. `opening`: before the day's drill. */
  | { kind: "next"; reached: string; verdict: string; said: string; opening: { better: string; why: string; note: string } | null; next: { id: string; title: string; goal: string; think: string } }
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
/** What the button opens; null: today's session is done. */
export const comesNext = next;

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
  hush();
  await open(b);
}
async function open(b: Pick<StoredBlock, "id">, then: Moment | null = null): Promise<void> {
  // a finished set still on show belongs to the block before
  putSetAway();
  if (todaysPlan()?.session?.on !== b.id)
    changePlan((p) => {
      if (p.session) p.session.on = b.id;
    });
  await startBlock(b.id);
  show(then);
}

const some = (n: number | string, b: StoredBlock) => {
  const title = shortTitle(b).replace(/^\d+/, String(n));
  return /^1\b/.test(title) && isSolves(b.skill) ? title.replace(/\bsolves\b/, "solve") : title;
};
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

/** Before the day's drill, as a lesson begins: what got better, if the numbers show it, and the one thing for today. */
function openingFor(p: StoredPlan, b: StoredBlock): Extract<Moment, { kind: "next" }>["opening"] {
  if (b.id !== drillOf(p)?.id || b.done > 0) return null;
  const history = storedPlans().filter((x) => x.day < p.day);
  const better = bestChange(practised(history, coachSnapshot().all));
  return { better: better ? changeText(better, p.level) : "", why: [b.intro, b.why].filter(Boolean).join(" "), note: isNew(b, history, p.day) ? NEW_TEXT : "" };
}
function between(p: StoredPlan, last: StoredBlock, said = ""): void {
  const b = next(p);
  if (!b) return end(said);
  const reached = reachedText(last);
  // begun already, in rounds: what is left of it
  const title = b.done ? some(`${b.target - b.done} more`, b) : shortTitle(b);
  show({ kind: "next", reached, verdict: verdictText(last), said, opening: openingFor(p, b), next: { id: b.id, title, goal: b.goal, think: thinkOf(b) } });
  say(said || reached, "ready", true);
  say(`Next: ${title}.`, undefined, true);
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
  hush();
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
  hush();
  changePlan((p) => {
    if (p.session) p.session.guess = { said, was: mostLost(lost) };
  });
  between(todaysPlan()!, b, said ? guessText(said, lost, plan.level) : "");
}

/** From the moment to the next block. */
export function goOn(): void {
  if (moment?.kind === "question") return answerQuestion(null);
  if (moment?.kind === "guess") return answerGuess(null);
  if (moment?.kind !== "next") return leave();
  hush();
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
  const ms = spent(p);
  // stopped here: what comes next is not said any more
  if (moment?.kind === "next") hush();
  changePlan((x) => {
    if (x.session) x.session.endedAt = Date.now();
  });
  const sentences = endText(p, ms, planAfterToday(), numbersNow(p));
  show({ kind: "end", said, sentences });
  say(said, "ready", true);
  sentences.forEach((s, k) => say(s, k ? undefined : "passed", true));
}
export function leave(): void {
  hush();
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
  if (changedElsewhere() || was?.day !== p.day || !p.session || p.session.endedAt !== undefined || (moment && moment.kind !== "round")) return;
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
  moment = null;
  known = null;
  blockOver = null;
  look();
}
