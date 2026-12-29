/**
 * Which algorithm the solver uses for each case, from how every case was done
 * (read.ts), and how sure that is.
 *
 * The same solves say the same on every computer, in whatever order they came
 * in: they are gone through by date, and nothing here asks what was chosen
 * before.
 *
 * WHEN IT IS A HABIT (`chosen`). Of the case's last RECENT times, two thirds
 * were done this way, and it was done
 *   - twice, a last layer algorithm that is in the set: eight turns and more
 *     that agree in every one are no accident, and there is no other reason to
 *     make them;
 *   - three times, one that is not in the set, and every pair: a pair is short,
 *     and often found on the spot.
 * For one that is in the set a turn made and taken back on the way does not
 * matter, the rest agrees all the same; one that is not has to come clean.
 * It stays the habit until another one is. So one bad day changes nothing, and
 * a new algorithm takes over once it is most of what is seen.
 *
 * WHAT IS NO ALGORITHM. Turns that came once and are in no set (a slip, a
 * rescue) are counted as `messy`. A last layer that went wrong and was then
 * solved from where it was (read.ts `wrong`) is a mistake however often it came
 * the same way: counted as `wrong`, never listed. Two steps on purpose are
 * listed while the case has no way in one, but never chosen: the coach's advice
 * is to learn that case in one; who does have one took the wrong algorithm
 * first. A pair that goes in with the help of another slot that was still open
 * is not chosen either: it only works while it is.
 *
 * Pure.
 */

import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { recognizeF2L, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { checks, invert, parseAlg, solvedState, applyMoves } from "@wodzik/cubecore/core";
import { SLOT_SUBGROUP, recognizeAdvanced } from "../solveCases";
import type { AlgKind, AlgUse } from "./read";
import { keyOfAlg, sideTurns, turnsIn } from "./turns";
import { type Listed, type Writing, writingOf } from "./writing";

/** So many of the last times count. */
export const RECENT = 6;
export const SHARE = 2 / 3;
/** Times it takes. */
export const NEEDED = { listed: 2, own: 3, pair: 3 };
/** A pair of its own making longer than this was not one algorithm. */
const LONGEST_PAIR = 16;

export interface DatedUse extends AlgUse {
  /** When the solve ended (ms). */
  at: number;
  /** Its id. */
  solve: string;
}

export interface Way extends Writing {
  key: string;
  uses: number;
  /** Of all times the case was seen. */
  share: number;
  /** Times without a turn taken back. */
  clean: number;
  first: number;
  last: number;
  /** Two algorithms, one after the other. */
  two?: true;
  /** Only while another slot is open. */
  open?: true;
}

/**
 * sure:   this is how it is done (`main`)
 * few:    always the same so far, but not often enough
 * varies: no fixed way
 * once:   seen once
 */
export type Confidence = "sure" | "few" | "varies" | "once";

export interface LearnedCase {
  id: string;
  kind: AlgKind;
  name: string;
  slot?: F2LSlot;
  /** Advanced F2L: the set's subgroup. */
  stuck?: string;
  seen: number;
  last: number;
  /** The ones used, most used first; those in no set only if they came twice. */
  ways: Way[];
  /** Times it was none of them. */
  messy: number;
  /** Last layer: times something went wrong, and what was left was solved. */
  wrong: number;
  confidence: Confidence;
  /** What is used now; null: nothing can be said. */
  main: Way | null;
  /** Enough to choose it in the sets. */
  chosen: Way | null;
}

const LAST: readonly AlgKind[] = ["oll", "pll"];
const isLast = (kind: AlgKind) => LAST.includes(kind);

/** The set the case is in. */
export function setOf(c: Pick<LearnedCase, "kind" | "slot" | "stuck">): { group: string; subgroup?: string } {
  return c.kind === "af2l" ? { group: "advanced-f2l", subgroup: c.stuck } : c.kind === "f2l" ? { group: "f2l", subgroup: SLOT_SUBGROUP[c.slot!] } : { group: c.kind };
}

/** Cases that are learnt by themselves; null: a pair whose slot is not known. */
export function caseIdOf(u: Pick<AlgUse, "kind" | "name" | "slot" | "stuck">): string | null {
  if (isLast(u.kind)) return `${u.kind}|${u.name}`;
  if (!u.slot) return null;
  return u.kind === "af2l" ? `af2l|${u.name}|${u.stuck}` : `f2l|${u.name}|${u.slot}`;
}

/** The cube this algorithm solves is this case, and nothing else is touched. */
export function solvesCase(alg: string, c: Pick<LearnedCase, "kind" | "name" | "slot" | "stuck">): "yes" | "open" | "no" {
  const turns = sideTurns(alg);
  if (!turns?.length) return "no";
  try {
    const s = applyMoves(solvedState(), invert(parseAlg(turns.join(" "))));
    if (isLast(c.kind)) {
      if (!checks.f2lSolved(s)) return "no";
      return (c.kind === "oll" ? recognizeOll(s) : recognizePll(s))?.id === c.name ? "yes" : "no";
    }
    if (!checks.crossSolved(s)) return "no";
    const pairs = checks.solvedPairs(s).length;
    if (c.kind === "af2l") {
      const found = recognizeAdvanced(s, c.slot!);
      return found?.name === c.name && found.subgroup === c.stuck ? (pairs >= 2 ? "yes" : "open") : pairs < 3 ? "open" : "no";
    }
    if (pairs < 3) return "open";
    const m = recognizeF2L(s, c.slot!);
    return m && m !== "solved" && m.id === c.name ? "yes" : "no";
  } catch {
    return "no";
  }
}

/** `uses`: of one case. `listed`: what its set has, the built-in default first. */
export function learnCase(id: string, uses: readonly DatedUse[], listed: readonly Listed[]): LearnedCase {
  const sorted = [...uses].sort((a, b) => a.at - b.at || (a.solve < b.solve ? -1 : 1));
  const { kind, name, slot, stuck } = sorted[0];
  const last = isLast(kind);
  const inSet = new Map<string, Listed[]>();
  for (const l of listed) {
    const key = keyOfAlg(l.alg, slot);
    if (key) inSet.set(key, [...(inSet.get(key) ?? []), l]);
  }
  const byKey = new Map<string, DatedUse[]>();
  for (const u of sorted) byKey.set(u.key, [...(byKey.get(u.key) ?? []), u]);

  const ways = new Map<string, Way>();
  let wrong = 0;
  for (const [key, us] of byKey) {
    const same = inSet.get(key) ?? [];
    if (!same.length && us.some((u) => u.wrong)) {
      wrong += us.length;
      continue;
    }
    if (!same.length && us.length < 2) continue;
    const written = writingOf(key, us, same, kind, slot);
    if (!written) continue;
    const fits = same.length ? "yes" : solvesCase(written.alg, { kind, name, slot, stuck });
    const way: Way = { ...written, key, uses: us.length, share: us.length / sorted.length, clean: us.filter((u) => !u.slip).length, first: us[0].at, last: us.at(-1)!.at };
    if (!same.length && last && us.some((u) => u.two)) way.two = true;
    if (!same.length && !last && (fits === "open" || turnsIn(key) > LONGEST_PAIR)) way.open = true;
    // It cannot be written so that it does what was done: nothing to show anybody.
    if (fits === "no") continue;
    ways.set(key, way);
  }

  if ([...ways.values()].some((w) => !w.two)) {
    for (const [key, w] of ways) if (w.two) ways.delete(key);
    wrong += sorted.filter((u) => u.two && !inSet.has(u.key)).length;
  }

  // Turn by turn of the calendar. A messy last layer says nothing about the algorithm; a messy pair says there is no fixed way.
  const counted = sorted.filter((u) => ways.has(u.key) || !last);
  const clean = new Map<string, number>();
  let chosen: Way | null = null;
  counted.forEach((u, i) => {
    if (!u.slip || inSet.has(u.key)) clean.set(u.key, (clean.get(u.key) ?? 0) + 1);
    const way = ways.get(u.key);
    if (!way || way.two || way.open) return;
    const needed = !last ? NEEDED.pair : inSet.has(u.key) ? NEEDED.listed : NEEDED.own;
    const recent = counted.slice(Math.max(0, i + 1 - RECENT), i + 1);
    if ((clean.get(u.key) ?? 0) >= needed && recent.filter((r) => r.key === u.key).length >= recent.length * SHARE - 1e-9) chosen = way;
  });

  const list = [...ways.values()].sort((a, b) => b.uses - a.uses || b.last - a.last || (a.key < b.key ? -1 : 1));
  const recent = counted.slice(-RECENT);
  const now = (w: Way) => recent.filter((u) => u.key === w.key).length / (recent.length || 1);
  const top = (chosen as Way | null) ?? list[0] ?? null;
  const holds = !!top && now(top) > (chosen ? 0.5 : SHARE - 1e-9);
  const confidence: Confidence = sorted.length === 1 ? "once" : !holds ? "varies" : chosen ? "sure" : "few";
  return {
    id,
    kind,
    name,
    ...(slot && { slot }),
    ...(stuck && { stuck }),
    seen: sorted.length,
    last: sorted.at(-1)!.at,
    ways: list,
    messy: sorted.length - wrong - list.reduce((n, w) => n + w.uses, 0),
    wrong,
    confidence,
    main: top,
    chosen,
  };
}

/** By case. */
export function groupUses(uses: Iterable<DatedUse>): Map<string, DatedUse[]> {
  const out = new Map<string, DatedUse[]>();
  for (const u of uses) {
    const id = caseIdOf(u);
    if (!id) continue;
    const list = out.get(id);
    if (list) list.push(u);
    else out.set(id, [u]);
  }
  return out;
}

/** One case a step, so that a page can do something else in between. */
export function* learnSteps(uses: Iterable<DatedUse>, listedOf: (c: Pick<LearnedCase, "kind" | "name" | "slot" | "stuck">) => readonly Listed[]): Generator<void, Map<string, LearnedCase>> {
  const out = new Map<string, LearnedCase>();
  for (const [id, us] of groupUses(uses)) {
    out.set(id, learnCase(id, us, listedOf(us[0])));
    yield;
  }
  return out;
}
export function learn(uses: Iterable<DatedUse>, listedOf: Parameters<typeof learnSteps>[1]): Map<string, LearnedCase> {
  const steps = learnSteps(uses, listedOf);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}
