/**
 * F2L cases the solver has no good way for come back over the days, until
 * they are put in well without help.
 *
 *   in       a weak case of the patterns (too long, many ways, turns taken
 *            back), a pair two lessons were about, or a case that failed here
 *   asked    without a word, among others that are no trouble. The first time
 *            of a day counts
 *   well     again after GAPS[0] days, then GAPS[1], and then it is kept
 *   not well shown, done three times, and asked again the next day
 *   kept     only asked again when the patterns still show it a month later
 *
 * The gaps are a rule of thumb (docs/coach/03-advice.md): what is certain is
 * that days between tries, being asked instead of shown, and other cases in
 * between make it stay better than thirty times in a row.
 *
 * Nothing is stored for it: the tries say it all (type "f2l-case"; one with
 * `retry` was a lesson or a second time, and does not count).
 *
 * Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import { dayOf } from "../coach/goal";
import type { WeakCase } from "../f2lPatterns/patterns";
import type { PairSlot } from "../lookahead/turns";

/** Days until it is asked again, after the first and the second time it went well. */
export const GAPS = [3, 7] as const;
/** Cases to work on in one day: more would push out what is due. */
export const A_DAY = 6;
/** So many lessons about one case are no accident. */
const LESSONS = 2;
/** Kept: not asked again for this long. */
const KEPT_DAYS = 30;
const DAY = 86_400_000;

export interface CaseItem {
  caseId: string;
  /** As held. */
  slot: PairSlot;
}
export const itemKey = (i: CaseItem) => `${i.caseId}|${i.slot}`;
export type CaseTry = Pick<TrainerAttempt, "type" | "endedAt" | "caseName" | "slots" | "passed" | "retry">;

export interface CaseState extends CaseItem {
  /** Practice days until it is asked; 0: today. */
  inDays: number;
  /** Times it went well since it last did not. */
  well: number;
  /** Asked at all. */
  asked: boolean;
}
export interface Schedule {
  /** Asked today, the longest overdue first. */
  due: CaseState[];
  /** Asked later. */
  coming: CaseState[];
  /** Put in well three times without help. */
  kept: CaseState[];
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

export function schedule(tries: readonly CaseTry[], weak: readonly Pick<WeakCase, "caseId" | "slot" | "why">[], now: number): Schedule {
  const today = dayOf(now);
  const by = new Map<string, { item: CaseItem; tests: Map<string, boolean>; lessons: number }>();
  const of = (item: CaseItem) => {
    const k = itemKey(item);
    let x = by.get(k);
    if (!x) by.set(k, (x = { item: { caseId: item.caseId, slot: item.slot }, tests: new Map(), lessons: 0 }));
    return x;
  };
  // the dearest weak case first, so it is asked first
  const listed = new Set(weak.filter((w) => w.why !== "late").map((w) => itemKey(of(w).item)));
  for (const t of [...tries].sort((a, b) => a.endedAt - b.endedAt)) {
    const slot = t.slots?.[0] as PairSlot | undefined;
    if (t.type !== "f2l-case" || !t.caseName || !slot) continue;
    const x = of({ caseId: t.caseName, slot });
    if (t.retry) x.lessons++;
    // made while the computer's clock was ahead: by it the case would not come back for as long as that was
    else if (dayOf(t.endedAt) > today) continue;
    else if (!x.tests.has(dayOf(t.endedAt))) x.tests.set(dayOf(t.endedAt), t.passed === true);
  }
  const out: Schedule = { due: [], coming: [], kept: [] };
  for (const [k, { item, tests, lessons }] of by) {
    const days = [...tests];
    let well = 0;
    let failed = false;
    for (const [, ok] of days) {
      well = ok ? well + 1 : 0;
      failed ||= !ok;
    }
    // asked in between the others, and never a problem: nothing to keep an eye on
    if (!listed.has(k) && !failed && lessons < LESSONS) continue;
    const last = days.at(-1)?.[0];
    const since = last === undefined ? 0 : daysBetween(last, today);
    const kept = well > GAPS.length;
    const gap = last === undefined ? 0 : well === 0 ? 1 : kept ? KEPT_DAYS : GAPS[well - 1];
    const state: CaseState = { ...item, inDays: Math.max(0, gap - since), well, asked: last !== undefined };
    if (kept && !(listed.has(k) && state.inDays === 0)) out.kept.push(state);
    else if (state.inDays > 0) out.coming.push(state);
    else out.due.push(state);
  }
  // what was begun goes before what is new
  out.due.sort((a, b) => Number(b.asked) - Number(a.asked));
  out.coming.sort((a, b) => a.inDays - b.inDays);
  // too many at once: tomorrow
  const doneToday = [...by.values()].filter((x) => x.tests.has(today)).filter((x) => listed.has(itemKey(x.item)) || x.lessons >= LESSONS || [...x.tests.values()].includes(false)).length;
  const room = Math.max(0, A_DAY - doneToday);
  out.coming.unshift(...out.due.splice(room).map((x) => ({ ...x, inDays: 1 })));
  return out;
}

/** A case of this session, in the order they came. */
export interface Asked extends CaseItem {
  ok: boolean;
}
/** So many others before one that went wrong comes once more. Once only: missed again, it waits for tomorrow, or three hard ones would go round for ever and nothing new would count. */
const BETWEEN = 2;

/**
 * What comes next: one that went wrong a little while ago, then one that is
 * due, and in between others that are no trouble, so that which case it is
 * has to be seen each time. Never the same twice in a row.
 */
export function nextCase(session: readonly Asked[], due: readonly CaseItem[], others: readonly CaseItem[], random: () => number = Math.random): { item: CaseItem; again: boolean } | null {
  const last = session.at(-1);
  const seen = new Set(session.map(itemKey));
  const back = session.findIndex((a, i) => !a.ok && i < session.length - BETWEEN && !session.some((b, j) => j !== i && itemKey(b) === itemKey(a)));
  if (back >= 0) return { item: session[back], again: true };
  const open = due.filter((d) => !seen.has(itemKey(d)));
  const wasDue = !!last && due.some((d) => itemKey(d) === itemKey(last));
  if (open.length && !wasDue) return { item: open[0], again: false };
  const free = others.filter((o) => !seen.has(itemKey(o)) && o.caseId !== last?.caseId);
  if (free.length) return { item: free[Math.floor(random() * free.length)], again: false };
  return open.length ? { item: open[0], again: false } : null;
}
