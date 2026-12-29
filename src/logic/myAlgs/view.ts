/** What "My algorithms" lists, and in which words. Pure. */

import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { isRotation, tokensOf, turnNumber } from "../algDrill/turns";
import { SLOT_WORDS } from "../f2lPatterns/held";
import { type AlgCost, costId, placeIn } from "./costs";
import type { LearnedCase, Way } from "./learn";
import type { AlgKind } from "./read";

/** "F2L 2" before "F2L 10". */
export const byName = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });

export type TabId = "f2l" | "oll" | "pll";
export const TABS: readonly { id: TabId; label: string; kinds: readonly AlgKind[] }[] = [
  { id: "f2l", label: "F2L", kinds: ["f2l", "af2l"] },
  { id: "oll", label: "OLL", kinds: ["oll"] },
  { id: "pll", label: "PLL", kinds: ["pll"] },
];

export type Filter = "all" | "same" | "open" | "unseen";
export const FILTER_WORDS: Record<Filter, string> = { all: "Seen", same: "Settled", open: "Not settled", unseen: "Never seen" };

const SLOTS: readonly F2LSlot[] = ["FR", "FL", "BR", "BL"];
/** One case; a pair has a line for each slot it was seen in. */
export interface CaseLines {
  kind: AlgKind;
  name: string;
  lines: LearnedCase[];
}

/** `costs`: the most costly first, then what nothing is known of; absent: in the order of the set. */
export function linesOf(cases: Iterable<LearnedCase>, tab: TabId, filter: Filter, costs?: ReadonlyMap<string, AlgCost> | null): CaseLines[] {
  const { kinds } = TABS.find((t) => t.id === tab)!;
  const by = new Map<string, CaseLines>();
  if (filter === "unseen") return [];
  for (const c of cases) {
    if (!kinds.includes(c.kind) || (filter !== "all" && (c.confidence === "sure") !== (filter === "same"))) continue;
    const id = `${c.kind}|${c.name}`;
    const row = by.get(id) ?? { kind: c.kind, name: c.name, lines: [] };
    row.lines.push(c);
    by.set(id, row);
  }
  for (const row of by.values()) row.lines.sort((a, b) => SLOTS.indexOf(a.slot!) - SLOTS.indexOf(b.slot!) || (a.stuck ?? "").localeCompare(b.stuck ?? ""));
  const ranks = new Map([...(costs?.keys() ?? [])].map((id, i) => [id, i]));
  const rank = (r: CaseLines) => ranks.get(`${r.kind}|${r.name}`) ?? ranks.size;
  return [...by.values()].sort((a, b) => rank(a) - rank(b) || kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || byName(a.name, b.name));
}

/** How many lines each filter has. `names`: the whole set; `also`: cases that came up in a slot that is not known. */
export function countsOf(cases: Iterable<LearnedCase>, tab: TabId, names: readonly string[], also?: ReadonlyMap<string, number>): Record<Filter, number> {
  const { kinds } = TABS.find((t) => t.id === tab)!;
  const mine = [...cases].filter((c) => kinds.includes(c.kind));
  const same = mine.filter((c) => c.confidence === "sure").length;
  return { all: mine.length, same, open: mine.length - same, unseen: unseenOf(mine, tab, names, also).length };
}
export function unseenOf(cases: Iterable<LearnedCase>, tab: TabId, names: readonly string[], also?: ReadonlyMap<string, number>): string[] {
  const seen = new Set([...cases].filter((c) => c.kind === tab).map((c) => c.name));
  return names.filter((n) => !seen.has(n) && !(tab === "f2l" && also?.has(n)));
}

/** Where the pair goes, in words. */
export const slotWords = (c: Pick<LearnedCase, "slot">): string => (c.slot ? SLOT_WORDS[c.slot] : "");

/** What has to be known about a way besides its turns; "": nothing. */
export const wayNote = (w: Way): string => (w.two ? "In two steps" : w.open ? "Only works while another slot is open" : "");

/** How sure it is; "": it is, and the numbers say so. */
export function settledWords(c: LearnedCase): string {
  if (goesWrong(c)) return "Goes wrong. This is the right one";
  if (c.confidence === "varies") return "No fixed way";
  if (c.confidence === "few" && !c.main?.two && !c.main?.open) return "Too few to be sure";
  return "";
}

/** Nothing of theirs to show, because it went wrong again and again: the set's algorithm is shown instead. */
export const goesWrong = (c: LearnedCase): boolean => !c.main && c.wrong >= 2;

// ─── what it costs ───

const seconds = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;
export interface CostCells {
  usual: string;
  fair: string;
  wrong: string;
  /** "seen 0.25 s late" */
  late: string;
  slow: boolean;
  failing: boolean;
}
/** "": nothing to say. `main`: the algorithm the row shows; the time of another one is not its time. */
export function costCells(cost: AlgCost | undefined, main: Pick<Way, "key"> | null): CostCells | null {
  if (!cost) return null;
  const timed = cost.timed >= 2 && cost.usualMs !== null && cost.fairMs !== null && (cost.kind === "f2l" || cost.key === main?.key);
  return {
    usual: timed ? seconds(cost.usualMs!) : "",
    fair: timed ? seconds(cost.fairMs!) : "",
    wrong: cost.n >= 2 && cost.failures ? `${cost.failures} of ${cost.n}` : "",
    late: cost.late ? `seen ${seconds(cost.lateMs)} late` : "",
    slow: timed && cost.slow,
    failing: cost.failing,
  };
}

/** The dearest cases there is something certain to say about. */
export const dearest = (costs: ReadonlyMap<string, AlgCost>, n = 3): AlgCost[] => [...costs.values()].filter((c) => c.most).slice(0, n);
/** The line of a case in the list; of a pair the slot it came up in most. */
export const lineOfCost = (cases: ReadonlyMap<string, LearnedCase>, cost: AlgCost): LearnedCase | undefined =>
  cost.kind !== "f2l" ? cases.get(costId(cost)) : [...cases.values()].filter((c) => c.kind === "f2l" && c.name === cost.name).sort((a, b) => b.seen - a.seen)[0];

/** "R U' R'": up to three turns before this one. */
const before = (tokens: readonly string[], at: number): string => tokens.slice(0, at).filter((t) => !isRotation(t)).slice(-3).join(" ");
/**
 * What costs the time, in one sentence, and the turn of `alg` (the algorithm
 * that is practised for it) it happens at, if that is known.
 */
export function costSentence(cost: AlgCost, alg: string): { text: string; at?: number } {
  const title = cost.kind === "pll" ? `PLL ${cost.name}` : cost.name;
  const place = cost.most === "failing" ? cost.wrongAt : cost.most === "slow" ? cost.stopAt : undefined;
  const at = (place && placeIn(alg, place)) ?? undefined;
  const tokens = tokensOf(alg);
  const lead = at === undefined ? "" : before(tokens, at);
  if (cost.most === "failing") {
    const often = `${title} went wrong ${cost.failures} of ${cost.n} times`;
    if (at === undefined) return { text: cost.undone ? `${often}, mostly with turns you made and took back.` : `${often}.` };
    return { at, text: lead ? `${often}, mostly at turn ${turnNumber(tokens, at)}: after ${lead} comes ${tokens[at]}.` : `${often}, mostly at the first turn, ${tokens[at]}.` };
  }
  if (cost.most === "late") return { text: `You see ${title} ${seconds(cost.lateMs)} later than your other ${cost.kind === "f2l" ? "pairs" : `${cost.kind.toUpperCase()}s`}.` };
  const slow = `${title} usually takes you ${seconds(cost.usualMs!)}, ${seconds(cost.fairMs!)} would be fair`;
  return at === undefined || !lead ? { text: `${slow}.` } : { at, text: `${slow}: you stop after ${lead}, before ${tokens[at]}.` };
}
