/**
 * Does the drill help where it counts: in timed solves? The trap of turning
 * slowly is that the pauses go because everything got slower ("no pause" is
 * easy at a crawl). So two numbers, side by side, since the drill was begun:
 * the waiting in F2L, and the F2L as a whole. Only the second one is a win.
 *
 * Solves of the WEEKS before the first try against the newest ones since.
 * It says something only from MIN_SOLVES on each side and DAYS after the
 * start; what is not clearly different is called that, by the one rule for
 * everything that is read again each evening (coach/stats, `clearly`). The F2L
 * is half the solve and moves with the day like it. What else changed in
 * those weeks (other practice, simply solving more) nobody can take out, so
 * the text says "since", never "because".
 *
 * Pure.
 */

import type { CoachRow } from "../coach/types";
import { clearly, compare } from "../coach/stats";

export const MIN_SOLVES = 30;
/** Newer ones are another solver than the one of the first days. */
const NEWEST = 120;
const DAY = 86_400_000;
const WEEKS = 8;
export const DAYS = 14;
/** ms an F2L: less is no difference to speak of. */
const MATTERS = 150;

export interface Check {
  /** ms, before and since. */
  f2l: { before: number; since: number };
  wait: { before: number; since: number };
  solves: { before: number; since: number };
  verdict: "faster" | "waits" | "slower" | "none";
}
const f2lMs = (r: CoachRow) => r.parts.f2l_wait + r.parts.f2l_turn + r.wrongIn.f2l;

/** `began`: the first try of the drill. Null: too little for a word. */
export function drillCheck(rows: readonly CoachRow[], began: number, now: number): Check | null {
  if (now - began < DAYS * DAY) return null;
  const before = rows.filter((r) => r.at < began && r.at >= began - WEEKS * 7 * DAY);
  const since = rows.filter((r) => r.at >= began).sort((a, b) => b.at - a.at).slice(0, NEWEST);
  if (before.length < MIN_SOLVES || since.length < MIN_SOLVES) return null;
  const judge = (of: (r: CoachRow) => number, kind: "part" | "whole") => {
    const c = compare(before.map(of), since.map(of));
    return { before: c.before, since: c.after, way: Math.abs(c.after - c.before) >= MATTERS ? clearly(c.change, kind) : null };
  };
  const f2l = judge(f2lMs, "whole");
  const wait = judge((r) => r.parts.f2l_wait, "part");
  return {
    f2l: { before: f2l.before, since: f2l.since },
    wait: { before: wait.before, since: wait.since },
    solves: { before: before.length, since: since.length },
    verdict: f2l.way === "better" ? "faster" : f2l.way === "worse" ? "slower" : wait.way === "better" ? "waits" : "none",
  };
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)}\u00a0s`;
export function checkText(c: Check): { title: string; line: string } {
  const numbers = `F2L ${s1(c.f2l.before)} before, ${s1(c.f2l.since)} since. Waiting in it ${s1(c.wait.before)} before, ${s1(c.wait.since)} since. ${c.solves.before} and ${c.solves.since} solves.`;
  switch (c.verdict) {
    case "faster":
      return { title: "Your F2L got faster in your solves.", line: numbers };
    case "waits":
      return { title: "You wait less in your solves, but your F2L is not clearly faster yet: turn at your usual speed there.", line: numbers };
    case "slower":
      return { title: "Your F2L got slower in your solves. Turn slowly only in the drill, not when the clock runs.", line: numbers };
    default:
      return { title: "No clear change in the F2L of your solves yet.", line: numbers };
  }
}
