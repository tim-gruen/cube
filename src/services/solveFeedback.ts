/**
 * What the Solve page says about solving, across solves: after a solve at
 * most one sentence about a pattern (logic/solveFeedback/patterns, say), and
 * after a dozen, or when the page is opened again, the session's summary
 * (logic/solveFeedback/session). What was said is kept in localStorage, so a
 * reload does not start the same advice again.
 *
 * Decided once, when the solve ends (`noteSolve`), so nothing changes under
 * the reader's eyes when old solves are still being read in the background.
 *
 * WHAT MATTERS MOST is not decided here. The coach's ranking says it
 * (services/coachSubject, handed over in components/solve/FocusSetPanel), so
 * that this page and today's plan never send somebody two ways:
 *
 *   standsOutFrom(subjectNow)
 *
 * Once it is known, only its own topic comes up as a pattern; of the others
 * only that one said before got rarer or is gone. "nothing": no pattern at
 * all. While it is not known (too few solves), the topics speak for themselves.
 */

import { eligibleFacts, recordBestMs } from "../hooks/useSolveInsights";
import { type CostId, turnsMissing } from "../logic/insights/takeaway";
import type { SolveFacts } from "../logic/insights/types";
import { adviceFor } from "../logic/solveFeedback/advice";
import { type Count, countTopics, type TopicId, topicById } from "../logic/solveFeedback/patterns";
import { forgetGoal, remember, type SaidMemory, type Say, sayWords, whatToSay } from "../logic/solveFeedback/say";
import type { Ranked } from "../logic/solveFeedback/ranked";
import { SUMMARY_AFTER, SUMMARY_MIN, type SessionSummary, sittingLength, standing, summarise } from "../logic/solveFeedback/session";
import { SITTING_GAP_MS } from "../logic/insights/types";
import type { PracticeRef } from "../logic/practice/howTo";
import type { SolveRecord } from "../types/solve";
import { current, recentFacts } from "./focusSet";

const KEY = "nact_solve_feedback";
/** A mistake is about this solve alone, and said, from this much on: in one of some forty solves. */
const BIG_MISTAKE_MS = 3000;
const BIG_MISTAKE_SHARE = 0.2;
/** A best needs this many solves before it. */
const BEST_AFTER = 5;

/** After one solve. "mistake" | "best" | "missing": this solve is out of the ordinary, its own words are the takeaway's. */
export type SolveFeedback = { exception: "mistake" | "best" | "missing" } | { exception: null; what: string; next: string | null; costs: CostId[] };

interface Memory {
  said: SaidMemory;
  /** endedAt of the newest solve the last summary covered. */
  summedUp: number;
  /** What it named: not named again in the same sitting. */
  named: string | null;
}

type Subject = Omit<Ranked, "topics"> & Partial<Pick<Ranked, "topics">>;
let subject: () => Subject | "nothing" | null = () => null;
export function standsOutFrom(fn: () => Subject | "nothing" | null): void {
  subject = fn;
}
/** What to say of the counts, now that the ranking is known. */
function within(ranked: Subject | "nothing", counts: readonly Count[], said: SaidMemory, times: readonly number[]): Say | null {
  const topics = ranked === "nothing" ? [] : (ranked.topics ?? []);
  const mine = whatToSay(counts.filter((c) => topics.includes(c.topic)), said, times);
  // trained the way the plan trains it
  if (mine) return ranked === "nothing" ? mine : { ...mine, how: ranked.how };
  const other = whatToSay(counts.filter((c) => !topics.includes(c.topic)), said, times);
  return other && (other.kind === "less" || other.kind === "gone") ? other : null;
}

const listeners = new Set<() => void>();
let last: { solveId: string; feedback: SolveFeedback | null } | null = null;
let summary: SessionSummary | null = null;
/** What trains what was said last: a focus set, or an exercise. */
export interface Trains {
  goal: string | null;
  how: PracticeRef | null;
  /** The sentence it was said with: the block's reason. */
  why: string;
}
const NOTHING: Trains = { goal: null, how: null, why: "" };
let trains = NOTHING;

function read(): Memory {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Memory> | null;
    return { said: m?.said && typeof m.said === "object" ? m.said : {}, summedUp: Number.isFinite(m?.summedUp) ? m!.summedUp! : 0, named: m?.named ?? null };
  } catch {
    return { said: {}, summedUp: 0, named: null };
  }
}
function write(m: Memory): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    // not kept: something may be said twice
  }
}
function show(next: SessionSummary | null, by: Trains = next?.how ? { goal: next.goal, how: next.how, why: next.why ?? "" } : trains): void {
  if (next === summary && by === trains) return;
  summary = next;
  trains = by;
  listeners.forEach((fn) => fn());
}

export const feedbackOf = (solveId: string): SolveFeedback | null => (last?.solveId === solveId ? last.feedback : null);
export const sessionSummary = (): SessionSummary | null => summary;
let asRanked: { from: Subject; trains: Trains } | null = null;
/** What to offer first: the subject once it is known, else what was said last. */
export function saidTrains(): Trains {
  const s = subject();
  if (s === null || s === "nothing") return trains;
  if (asRanked?.from !== s) asRanked = { from: s, trains: { goal: s.goal, how: s.how, why: s.what } };
  return asRanked.trains;
}
/** …and when `saidTrains` changes. */
export function onSessionSummary(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function exceptionOf(rec: SolveRecord, f: SolveFacts | null): "mistake" | "best" | "missing" | null {
  if (rec.method !== "CFOP" || !f) return null;
  if (turnsMissing(rec)) return "missing";
  const best = recordBestMs(f.population, f.endedAt);
  const known = eligibleFacts().filter((e) => e.population === f.population && e.endedAt < f.endedAt).length;
  if (best !== null && known >= BEST_AFTER && f.timeMs < best) return "best";
  return f.mistakes.some((m) => m.ms >= Math.max(BIG_MISTAKE_MS, BIG_MISTAKE_SHARE * f.timeMs)) ? "mistake" : null;
}

/** The summary of the newest solves not summed up yet, once there are enough of them. */
function sumUp(facts: readonly SolveFacts[], reopened: boolean): SessionSummary | null {
  const m = read();
  const sitting = sittingLength(facts);
  const n = facts.slice(0, sitting).filter((f) => f.endedAt > m.summedUp).length;
  if (n < (reopened ? SUMMARY_MIN : SUMMARY_AFTER)) return null;
  // named already since this sitting began?
  const named = m.named !== null && n < sitting ? m.named : null;
  // …or said after one of its solves
  const began = facts[sitting - 1].endedAt;
  const known = Object.entries(m.said).flatMap(([id, s]) => (s && s.at >= began ? [id] : []));
  if (named) known.push(named);
  const ranked = subject();
  // nothing but the ranking says what to work on: named once in a sitting, then the solves are only counted
  const finding = ranked === null ? standing(facts, known) : ranked === "nothing" || known.includes(ranked.id) ? null : ranked;
  const s = summarise(facts, n, finding, reopened, ranked !== null);
  // a pattern it names has been said: not again after the next solve
  const said = finding && topicById(finding.id) ? remember(m.said, finding.id as TopicId, s.at) : m.said;
  write({ said: s.finding ? said : m.said, summedUp: s.at, named: s.finding ?? named });
  return s;
}

/** A solve ended (after its facts are known and a focus set has counted it). */
export function noteSolve(rec: SolveRecord, facts: SolveFacts | null): void {
  const exception = exceptionOf(rec, facts);
  last = { solveId: rec.id, feedback: exception ? { exception } : null };
  const set = current();
  if (set) {
    // the set speaks; once it is over its topic may come up again
    if (set.endedAt !== null) {
      const m = read();
      write({ ...m, said: forgetGoal(m.said, set.goal) });
    }
    return show(null);
  }
  const recent = recentFacts();
  // a solve that does not count (a scramble of one's own, another way of timing) is no evidence
  if (!facts || recent[0]?.id !== facts.id) return show(null);
  const s = sumUp(recent, false);
  show(s);
  if (s || exception) return;
  const m = read();
  const [counts, times, ranked] = [countTopics(recent), recent.map((f) => f.endedAt), subject()];
  const say = ranked === null ? whatToSay(counts, m.said, times) : within(ranked, counts, m.said, times);
  if (!say) return;
  write({ ...m, said: remember(m.said, say.topic, facts.endedAt, say.kind === "gone") });
  const topic = topicById(say.topic)!;
  if (say.kind === "new" || say.kind === "more") show(null, { goal: adviceFor(say.topic).set, how: say.how, why: sayWords(say).what });
  last = { solveId: rec.id, feedback: { exception: null, ...sayWords(say), costs: topic.costs } };
}

/** The Solve page was opened: the last sitting, if it is over and was not summed up. Once its facts are read. */
export function noteOpened(now = Date.now()): void {
  if (summary || current()) return;
  const recent = recentFacts();
  if (!recent.length || now - recent[0].endedAt <= SITTING_GAP_MS) return;
  show(sumUp(recent, true));
}

/** For the tests: what a reload does. */
export function resetSolveFeedback(): void {
  last = null;
  summary = null;
  trains = NOTHING;
}
