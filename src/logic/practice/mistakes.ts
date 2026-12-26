/**
 * "Mistakes" is not a weakness anybody can practise: a turn taken back, a
 * pair in the wrong slot and a T perm that breaks need different things. So
 * before any advice: what were they, in the solver's own solves?
 *
 * One cause is named only when it stands out: at least MIN_TIMES times and
 * MIN_SHARE of the time mistakes took, more than any other. An algorithm is
 * named when that case went wrong MIN_CASE times, and in a quarter of the
 * times it came up; as the cause only when it is half of what goes wrong in
 * algorithms, else as the one to start with. Otherwise the answer is that no cause stands out, with
 * the way to find out (mistakes-mixed), not a guess. The limits are rules of
 * thumb.
 *
 * Why a turn was taken back is not in the data. Where in the pair it happened
 * is: right at the start, before the way in can have been clear, or inside.
 *
 * Pure.
 */

import type { CoachRow, Slip } from "../coach/types";
import { type PracticeId, type PracticeRef, caseText } from "./howTo";

export const MIN_TIMES = 5;
export const MIN_SHARE = 0.35;
export const MIN_CASE = 3;
const MIN_CASE_RATE = 0.25;

export interface MistakeCause {
  how: PracticeRef;
  /** "mostly turns for nothing at the start of a pair"; for the middle of a sentence. */
  words: string;
  /** How often, and its share of the time mistakes took. */
  n: number;
  share: number;
}

type Group = Extract<PracticeId, "cross-undo" | "undo-start" | "undo-inside" | "wrong-slot" | "wrong-way-round" | "pair-broken" | "alg-wrong" | "auf-before">;

export const GROUP_WORDS: Record<Group, string> = {
  "cross-undo": "turns you take back in the cross",
  "undo-start": "turns for nothing at the start of a pair",
  "undo-inside": "turns for nothing in the middle of a pair",
  "wrong-slot": "pairs put into the wrong slot",
  "wrong-way-round": "pairs put in the wrong way round",
  "pair-broken": "finished pairs you take out again",
  "alg-wrong": "OLLs and PLLs that go wrong",
  "auf-before": "the top turned back and forth before an OLL or PLL",
};

export function groupOf(s: Slip): Group {
  if (s.kind === "undo") return s.stage === "cross" ? "cross-undo" : s.stage !== "f2l" ? "alg-wrong" : s.atStart ? "undo-start" : "undo-inside";
  if (s.kind === "slot") return "wrong-slot";
  if (s.kind === "twist") return "wrong-way-round";
  if (s.kind === "out") return "pair-broken";
  return s.kind === "auf" ? "auf-before" : "alg-wrong";
}

/** What is asked of a solve here. */
export type WithSlips = Pick<CoachRow, "slips"> & Record<"oll" | "pll", { case: string | null }>;

export function mistakesBy(rows: readonly Pick<WithSlips, "slips">[]): { id: Group; n: number; ms: number; slips: Slip[] }[] {
  const by = new Map<Group, Slip[]>();
  for (const s of rows.flatMap((r) => r.slips)) by.set(groupOf(s), [...(by.get(groupOf(s)) ?? []), s]);
  return [...by].map(([id, slips]) => ({ id, slips, n: slips.length, ms: slips.reduce((a, s) => a + s.ms, 0) })).sort((a, b) => b.ms - a.ms);
}

/** The algorithm that goes wrong most, or is done for another case; null: none in particular. */
function worstCase(slips: readonly Slip[], rows: readonly WithSlips[]): { how: PracticeRef; words: string; n: number } | null {
  const by = new Map<string, Slip[]>();
  for (const s of slips) if (s.case && (s.stage === "oll" || s.stage === "pll")) by.set(`${s.stage}:${s.case}`, [...(by.get(`${s.stage}:${s.case}`) ?? []), s]);
  const worst = [...by.values()].sort((a, b) => b.length - a.length || sumMs(b) - sumMs(a))[0];
  if (!worst || worst.length < MIN_CASE) return null;
  const { stage, case: name } = worst[0];
  const kind = stage as "oll" | "pll";
  const seen = rows.filter((r) => r[kind].case === name).length;
  if (worst.length < seen * MIN_CASE_RATE) return null;
  const mixed = new Map<string, number>();
  for (const s of worst) if (s.did) mixed.set(s.did, (mixed.get(s.did) ?? 0) + 1);
  const [did, times] = [...mixed].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (did && times! * 2 > worst.length) return { how: { id: "misread", kind, name, did }, words: `${caseText(kind, did)} done where ${caseText(kind, name!)} was needed`, n: worst.length };
  return { how: { id: "alg-wrong", kind, name }, words: `${caseText(kind, name!)} going wrong`, n: worst.length };
}
const sumMs = (xs: readonly Slip[]) => xs.reduce((a, s) => a + s.ms, 0);

/** What to practise against the mistakes in these solves. */
export function mistakeCause(rows: readonly WithSlips[]): MistakeCause {
  const groups = mistakesBy(rows);
  const total = groups.reduce((a, g) => a + g.ms, 0);
  const top = groups[0];
  if (!top || top.n < MIN_TIMES || top.ms < total * MIN_SHARE) return { how: { id: "mistakes-mixed" }, words: "of different kinds", n: 0, share: 0 };
  const share = top.ms / total;
  const mostly = share > 0.5 ? "mostly" : "most of all";
  const one = top.id === "alg-wrong" ? worstCase(top.slips, rows) : null;
  // where many go wrong, the worst one is where to start, not what it is
  if (one) return { how: one.how, words: one.n * 2 >= top.n ? `most often ${one.words}` : `${mostly} ${GROUP_WORDS[top.id]}, most often ${one.words.replace(/ going wrong$/, "")}`, n: one.n, share: sumMs(top.slips.filter((s) => s.case === one.how.name)) / total };
  return { how: { id: top.id }, words: `${mostly} ${GROUP_WORDS[top.id]}`, n: top.n, share };
}
