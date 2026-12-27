/**
 * What today's session shows before its drill, when the drill is new or a week
 * has passed (logic/coach/session lessonDue): two moments of the user's own
 * newest solves with the weakness in them, and, if nothing has got better that
 * the numbers prove, one thing that went well.
 *
 * Looked for from the start of the session on, behind the warm-up, so that
 * nobody waits for it: about a second the first time. Never while a clock runs:
 * a solve calls it off, and it begins again after it.
 *
 * Two moments, not three: each is about 20 turns to its position and some more
 * to see it, and the whole of it has to stay under two minutes.
 */

import { type Weakness, hasMoments } from "../logic/example/wanted";
import type { StoredBlock } from "../logic/coach/types";
import { howOf } from "../logic/practice/howTo";
import { attemptRunning } from "./attemptState";
import { coachSolves } from "./coachData";
import { today } from "./coachPlan";
import type { Moment } from "./exampleSolve";

export interface Lesson {
  /** Empty: the newest solves do not show it, so there is nothing to look at. */
  moments: Moment[];
  good: Moment | null;
}
export const NO_LESSON: Lesson = { moments: [], good: null };
const SOLVES = 2;
/** Longer than this nobody is kept from the exercise. */
const WAIT_MS = 2500;
const LOOK_MS = 100;

let mine: { of: string; got: Lesson | null; done: Promise<Lesson> } | null = null;

async function find(weakness: Weakness, praise: boolean): Promise<Lesson> {
  const { goodSolve, momentsFor } = await import("./exampleSolve");
  for (;;) {
    while (attemptRunning()) await new Promise((r) => setTimeout(r, LOOK_MS));
    const call = new AbortController();
    const watch = setInterval(() => attemptRunning() && call.abort(), LOOK_MS);
    try {
      const moments = await momentsFor(weakness, { solves: SOLVES, signal: call.signal });
      return { moments, good: praise && moments.length ? await goodSolve(call.signal) : null };
    } catch {
      if (!call.signal.aborted) return NO_LESSON;
    } finally {
      clearInterval(watch);
    }
  }
}

/** `praise`: nothing better is known to begin with. */
export function prepareLesson(b: StoredBlock, praise: boolean): void {
  const of = `${today()} ${b.skill}`;
  if (mine?.of === of) return;
  const weakness = { how: howOf(b), part: b.part };
  if (!hasMoments(weakness) || !coachSolves().length) return void (mine = { of, got: NO_LESSON, done: Promise.resolve(NO_LESSON) });
  const work = { of, got: null as Lesson | null, done: find(weakness, praise) };
  work.done = work.done.then((l) => (work.got = l));
  mine = work;
}
/** At once if it is there, else as soon as it is, but not for long. */
export function lessonFor(b: StoredBlock, praise: boolean): Lesson | Promise<Lesson> {
  prepareLesson(b, praise);
  return mine!.got ?? Promise.race([mine!.done, new Promise<Lesson>((r) => setTimeout(() => r(NO_LESSON), WAIT_MS))]);
}
/** It has been shown: next time from the solves of then. */
export function forgetLesson(): void {
  mine = null;
}
