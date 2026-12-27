/**
 * The session in two sentences: the average of the solves since the last
 * summary, and what changed or stands out, with the focus set that trains it.
 *
 * "Changed" is asked of the solves before them, part by part, by the one rule
 * for what is read again and again (coach/stats, `compare` and `clearly`), and
 * corrected for asking several questions. A few solves on one day
 * share the form of that day, which such a comparison does not know, so a
 * part has to move by more than a day's form does (FLOOR) before the
 * question is asked at all. Most sessions change nothing, and then it says so.
 *
 * Pure.
 */

import { clearly, compare, holm, trimmed } from "../coach/stats";
import { SITTING_GAP_MS, type SolveFacts } from "../insights/types";
import type { CostId } from "../insights/takeaway";
import type { PracticeRef } from "../practice/howTo";
import { adviceFor, cueOf, type Weakness } from "./advice";
import { countTopics, WINDOW } from "./patterns";
import { patternWords } from "./say";

/** Solves a summary needs: after this many in one go, and at least so many when the page is opened again. */
export const SUMMARY_AFTER = WINDOW;
export const SUMMARY_MIN = 10;
/** Solves before them they are compared with, and the fewest. */
const BEFORE = 50;
const BEFORE_MIN = 25;
/** What a day's form alone may do: this share of the part, and never under 100 ms. */
const FLOOR = 0.04;
const FLOOR_MS = 100;

type PartId = "solve" | "cross" | "f2l_wait" | "f2l_turn" | "ll_look" | "ll_turn";
interface Part {
  id: PartId;
  value: (f: SolveFacts) => number;
  /** "you waited 0.9 s less in F2L" */
  words: (much: string, less: boolean) => string;
  /** What it is when it got worse; null: no single thing to change. */
  weakness: Weakness | null;
}
const sum = (f: SolveFacts, groups: readonly string[], of: (u: SolveFacts["units"][number]) => number) => f.units.reduce((a, u) => a + (groups.includes(u.group) ? of(u) : 0), 0);
/** Mistakes are not among them: most solves have none and one has 3 s, which this comparison cannot take (patterns.ts counts them). */
const PARTS: readonly Part[] = [
  { id: "solve", value: (f) => f.timeMs, words: (m, less) => `you were ${m} ${less ? "faster" : "slower"}`, weakness: null },
  { id: "cross", value: (f) => sum(f, ["cross"], (u) => u.totalMs - u.mistakeMs), words: (m, less) => `the cross took ${m} ${less ? "less" : "more"}`, weakness: "cross_wait" },
  { id: "f2l_wait", value: (f) => sum(f, ["f2l"], (u) => u.lookMs + u.pauseMs), words: (m, less) => `you waited ${m} ${less ? "less" : "more"} in F2L`, weakness: "f2l_wait" },
  { id: "f2l_turn", value: (f) => sum(f, ["f2l"], (u) => u.turnMs), words: (m, less) => `turning in F2L took ${m} ${less ? "less" : "more"}`, weakness: "f2l_turn" },
  { id: "ll_look", value: (f) => sum(f, ["oll", "pll"], (u) => u.lookMs + u.aufMs), words: (m, less) => `you waited ${m} ${less ? "less" : "more"} before the OLL and PLL`, weakness: "oll_look" },
  { id: "ll_turn", value: (f) => sum(f, ["oll", "pll"], (u) => u.turnMs + u.pauseMs), words: (m, less) => `turning the OLL and PLL took ${m} ${less ? "less" : "more"}`, weakness: "ll_turn" },
];

/** Something that stands out, from here or from another module (services/solveFeedback). */
export interface Finding {
  /** Stable: a TopicId here, a key of its own elsewhere. */
  id: string;
  /** A whole sentence. */
  what: string;
  /** What trains it. */
  how: PracticeRef;
  /** The focus set that does so in timed solves; null: the entry's own exercise. */
  goal: string | null;
  costs?: CostId[];
}

export interface SessionSummary {
  /** Solves it is about, and the newest one's endedAt. */
  n: number;
  at: number;
  /** "Your last 12 solves average 14.71." */
  lead: string;
  what: string | null;
  next: string | null;
  goal: string | null;
  how: PracticeRef | null;
  /** The sentence that is the reason for `how`: what the exercise is started with. */
  why: string | null;
  /** The finding it names. */
  finding: string | null;
}

export interface Changed {
  part: PartId;
  diffMs: number;
}
/** What differs between the newest `n` and the solves before them, the surest first. */
export function changes(facts: readonly SolveFacts[], n: number): Changed[] {
  const now = facts.slice(0, n);
  const before = facts.slice(n, n + BEFORE);
  if (now.length < SUMMARY_MIN || before.length < BEFORE_MIN) return [];
  const asked = PARTS.map((p) => {
    const [a, b] = [before.map(p.value), now.map(p.value)];
    const c = compare(a, b);
    const diff = c.after - c.before;
    const floor = Math.max(FLOOR_MS, FLOOR * c.before);
    // is it MORE than the floor, not: is it anything
    const more = Math.abs(diff) > floor ? compare(a.map((x) => x + Math.sign(diff) * floor), b).change : null;
    return { part: p.id, diffMs: diff, p: more && more.diff * diff > 0 ? more.p : 1 };
  });
  const ps = holm(asked.map((x) => x.p));
  return asked
    .map((x, i) => ({ ...x, p: ps[i] }))
    .filter((x) => clearly({ diff: x.diffMs, p: x.p }, x.part === "solve" ? "whole" : "part"))
    .sort((x, y) => x.p - y.p)
    .map(({ part, diffMs }) => ({ part, diffMs }));
}

/** How many of the newest solves belong to one sitting. `facts`: newest first. */
export function sittingLength(facts: readonly Pick<SolveFacts, "endedAt" | "timeMs">[]): number {
  if (!facts.length) return 0;
  let n = 1;
  while (n < facts.length && facts[n - 1].endedAt - facts[n - 1].timeMs - facts[n].endedAt <= SITTING_GAP_MS) n++;
  return n;
}

/** The pattern that stands out most, as a finding. */
export function standing(facts: readonly SolveFacts[], known: readonly string[] = []): Finding | null {
  const c = countTopics(facts)
    .filter((x) => x.isPattern && !known.includes(x.topic))
    .sort((a, b) => b.count - a.count)[0];
  if (!c) return null;
  return { id: c.topic, what: `${patternWords(c.topic, c.count, c.mark, c.detail)}.`, how: c.how, goal: adviceFor(c.topic).set };
}

/**
 * `facts`: newest first, one kind of solving, no DNFs; `n`: the newest ones
 * the summary is about. `finding`: what stands out, if anything does. `ranked`:
 * the coach's ranking is known. Then a part that got slower is told, but what to
 * do is not made up from it: a dozen solves do not change what matters most.
 */
export function summarise(facts: readonly SolveFacts[], n: number, finding: Finding | null, reopened: boolean, ranked = false): SessionSummary {
  const now = facts.slice(0, n);
  const average = (trimmed(now, (f) => f.timeMs).average / 1000).toFixed(2);
  const lead = reopened ? `Last time: ${n} solves, average ${average}.` : `Your last ${n} solves average ${average}.`;
  const found = changes(facts, n);
  const base = { n, at: facts[0].endedAt, lead };
  // the part that moved says more than the time that moved with it
  const c = found.find((x) => x.part !== "solve") ?? found[0];
  const before = Math.min(BEFORE, facts.length - n);
  if (c) {
    const p = PARTS.find((x) => x.id === c.part)!;
    const words = p.words(`${(Math.abs(c.diffMs) / 1000).toFixed(1)} s`, c.diffMs < 0);
    if (c.diffMs > 0) {
      if (ranked) return { ...base, what: `Against the ${before} before, ${words}.`, next: finding?.what ?? null, goal: finding?.goal ?? null, how: finding?.how ?? null, why: finding?.what ?? null, finding: finding?.id ?? null };
      const advice = p.weakness && adviceFor(p.weakness);
      const what = `Against the ${before} before, ${words}.`;
      return { ...base, what, next: advice ? cueOf(advice.how) : "No single part of the solve explains it.", goal: advice?.set ?? null, how: advice?.how ?? null, why: advice ? what : null, finding: null };
    }
    return {
      ...base,
      what: `Against the ${before} before, ${words}.`,
      // the good news, and what is next; how to do that comes with its button
      next: finding?.what ?? null,
      goal: finding?.goal ?? null,
      how: finding?.how ?? null,
      why: finding?.what ?? null,
      finding: finding?.id ?? null,
    };
  }
  if (finding) return { ...base, what: finding.what, next: cueOf(finding.how), goal: finding.goal, how: finding.how, why: finding.what, finding: finding.id };
  return { ...base, what: before >= BEFORE_MIN ? `No clear change against the ${before} before.` : null, next: null, goal: null, how: null, why: null, finding: null };
}
