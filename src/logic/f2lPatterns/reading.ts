/**
 * The work behind services/f2lPatterns, to be done away from the page
 * (services/f2lPatterns.worker): one F2L takes a few ms, some with many ways
 * to compare 80, and on a slow computer five times that. The page would stand
 * still for it. Where there is no worker the service calls the same functions.
 *
 * Pure; what goes in and out can be sent to a worker.
 */

import { formatAlg, simplify, toFaceTurns } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../../types/solve";
import type { TrainerAttempt } from "../../types/trainer";
import { pairText } from "../insights/f2lAlgs";
import type { Span } from "../lookahead/turns";
import type { StageBoundary } from "../stageDetection/types";
import { turnedBy } from "./good";
import { type Report, patterns } from "./patterns";
import { type F2lRow, type RawF2l, rawOfAttempt, rawOfSolve, rowOf } from "./rows";

/** A record, and what of the page's own knowledge it is read with. */
export type ToRead = { src: "drill"; record: TrainerAttempt } | { src: "solve"; record: SolveRecord; boundaries: StageBoundary[]; spans: Span[] | null | undefined };

/** Longer ones are no F2L algorithm but a joke, or a mistyped one. */
const LONGEST = 14;
/** The turns a cube reports for an algorithm. Throws on what is none. */
export const turnsOfAlg = (alg: string): string[] => formatAlg(simplify(toFaceTurns(alg.replace(/[()]/g, " ")).moves)).split(" ").filter(Boolean);
/** Algorithms as text (insights/f2lAlgs pairText), from every side: letters are the cross frame's, held another way round it is the same algorithm. */
export function waysOf(algs: readonly string[]): Set<string> {
  const ways = new Set<string>();
  for (const alg of algs)
    try {
      const turns = turnsOfAlg(alg);
      if (turns.length <= LONGEST) for (let y = 0; y < 4; y++) ways.add(pairText(turnedBy(turns, y)));
    } catch {
      // not an algorithm
    }
  return ways;
}

export const rawOf = (i: ToRead): RawF2l | null => (i.src === "drill" ? rawOfAttempt(i.record) : rawOfSolve(i.record, i.boundaries, i.spans));
/** Null: nothing in it that can be read. */
export function readRow(i: ToRead, ways: ReadonlySet<string>): F2lRow | null {
  try {
    const raw = rawOf(i);
    return raw && rowOf(raw, ways);
  } catch {
    return null;
  }
}

export type Asked =
  /** `algs`: with the first question, and when they have changed. */
  | { id: number; algs?: string[]; read: ToRead[] }
  | { id: number; report: F2lRow[] };
export interface Answer {
  id: number;
  /** In answer to `algs`. */
  ways?: string[];
  rows?: (F2lRow | null)[];
  report?: Report;
}
/** Answers one question after the other. */
export function reader(): (a: Asked) => Answer {
  let ways: ReadonlySet<string> = new Set();
  return (a) => {
    if ("report" in a) return { id: a.id, report: patterns(a.report) };
    if (a.algs) ways = waysOf(a.algs);
    return { id: a.id, ...(a.algs && { ways: [...ways] }), rows: a.read.map((i) => readRow(i, ways)) };
  };
}
