/** What "My algorithms" lists, and in which words. Pure. */

import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { SLOT_WORDS } from "../f2lPatterns/held";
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

export function linesOf(cases: Iterable<LearnedCase>, tab: TabId, filter: Filter): CaseLines[] {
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
  return [...by.values()].sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || byName(a.name, b.name));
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
export const wayNote = (w: Way): string => (w.two ? "Two algorithms in a row" : w.open ? "Only works while another slot is open" : "");

/** How sure it is; "": it is, and the numbers say so. */
export function settledWords(c: LearnedCase): string {
  if (c.confidence === "varies") return "No fixed way";
  if (c.confidence === "few" && !c.main?.two && !c.main?.open) return "Too few to be sure";
  return "";
}
