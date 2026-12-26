/**
 * When a pattern is worth saying after a solve. Said once, it stays quiet:
 * reading the same advice after every solve is noise too. It speaks again
 * when things have changed: it comes more often, clearly less often, or is
 * gone. A long habit wobbles between 7 and 11 of 12 all by itself; that is no
 * news. So a change is a count that luck would hardly give at the rate of the
 * solves before.
 *
 * The solve just done is always the newest evidence of what is said: a
 * pattern comes up after a solve that shows it, "gone" after one that does
 * not.
 *
 * What was said is kept by the time of the solve it was said after, so
 * deleting solves or a reload does not upset it. Pure.
 */

import type { PracticeRef } from "../practice/howTo";
import { adviceFor, cueOf } from "./advice";
import { atLeast, type Count, type TopicId, topicById, WINDOW } from "./patterns";

/** Said is said for this many solves, whatever the topic: two pieces of advice in a row are none. */
const QUIET_FOR = 3;
/** What luck may do to a count said to have changed. */
const LUCK = 0.001;
/** At most this often of WINDOW: gone, and then a little less certainty will do. */
const GONE = 2;
const LUCK_GONE = 0.005;

export type SayKind = "new" | "more" | "less" | "gone";
export interface Said {
  /** It was said to be gone. */
  gone: boolean;
  /** endedAt of the solve it was said after. */
  at: number;
}
export type SaidMemory = Partial<Record<TopicId, Said>>;

export interface Say {
  topic: TopicId;
  how: PracticeRef;
  detail?: string;
  kind: SayKind;
  count: number;
  /** Of WINDOW, in the solves before. */
  before: number | null;
  mark: number;
}

/** `times`: endedAt of the solves, newest first. */
export function whatToSay(counts: readonly Count[], memory: SaidMemory, times: readonly number[]): Say | null {
  const since = (at: number) => times.filter((t) => t > at).length;
  if (Object.values(memory).some((s) => s && since(s.at) < QUIET_FOR)) return null;
  const says = counts.flatMap((c): Say[] => {
    const said = memory[c.topic];
    const before = c.usual === null ? null : Math.round(c.usual);
    const say = (kind: SayKind): Say[] => [{ topic: c.topic, how: c.how, detail: c.detail, kind, count: c.count, before, mark: c.mark }];
    if (said && since(said.at) < WINDOW) return [];
    if (!said || said.gone) return c.isPattern && c.inNewest ? say("new") : [];
    if (c.usual === null) return [];
    const rate = Math.min(0.95, Math.max(0.05, c.usual / WINDOW));
    if (c.inNewest) return atLeast(c.count, WINDOW, rate) < LUCK ? say("more") : [];
    const low = 1 - atLeast(c.count + 1, WINDOW, rate);
    if (c.count <= GONE) return low < LUCK_GONE ? say("gone") : [];
    return low < LUCK ? say("less") : [];
  });
  const rank: SayKind[] = ["new", "more", "gone", "less"];
  return says.sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind) || b.count - a.count)[0] ?? null;
}

export const remember = (memory: SaidMemory, topic: TopicId, at: number, gone = false): SaidMemory => ({ ...memory, [topic]: { gone, at } });

/** After a focus set about it, a topic may be said again. */
export function forgetGoal(memory: SaidMemory, goal: string): SaidMemory {
  return Object.fromEntries(Object.entries(memory).filter(([id]) => adviceFor(id as TopicId).set !== goal));
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** "You waited over 1.1 s before the OLL in 8 of your last 12 solves" */
export const patternWords = (topic: TopicId, count: number, mark: number, detail?: string): string => `${topicById(topic)!.did.replace("{mark}", s1(mark))} in ${count} of your last ${WINDOW} solves${detail ? `, ${detail}` : ""}`;

export function sayWords(s: Say): { what: string; next: string | null } {
  const t = topicById(s.topic)!;
  const next = cueOf(s.how);
  if (s.kind === "new") return { what: `${patternWords(s.topic, s.count, s.mark, s.detail)}.`, next };
  if (s.kind === "more") return { what: `${t.name} comes more often: in ${s.count} of your last ${WINDOW} solves, up from about ${s.before}.`, next };
  if (s.kind === "less") return { what: `${t.name} comes less often: in ${s.count} of your last ${WINDOW} solves, down from about ${s.before}.`, next: null };
  return { what: `${t.name} is gone: in ${s.count || "none"} of your last ${WINDOW} solves, down from about ${s.before}.`, next: null };
}
