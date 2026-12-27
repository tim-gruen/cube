/**
 * What keeps happening over the last solves. One solve is noise: a long wait
 * before one OLL says nothing, the same wait in eight of twelve solves is
 * something to train. So nothing here is about a single solve.
 *
 * Each topic asks one yes / no question of a solve ("did you wait over 1.0 s
 * before the OLL?"). The mark is twice what a solver of this average takes
 * (levels.ts), so it is a question even for someone without that weakness
 * now and then: BASE_RATE is how often. A pattern is a count over the last
 * WINDOW solves that luck at that rate would reach less than once in
 * 1 / LUCK looks. Solves in which the question cannot be asked (a skip) count
 * as "no": "in 8 of your last 12 solves" is then true as it stands.
 *
 * Which slots, where in F2L and which cases are another module's to find
 * (services/f2lPatterns); see services/solveFeedback for where its finding
 * joins these.
 *
 * Pure.
 */

import { slipsOf } from "../coach/rows";
import type { DrillKind } from "../coach/cases";
import type { PracticeRef } from "../practice/howTo";
import { mistakeCause } from "../practice/mistakes";
import { adviceFor } from "./advice";
import { median } from "../insights/baselines";
import { gapBefore, pairUnits } from "../insights/f2lFlow";
import { type LevelParts, typicalAt } from "../insights/levels";
import type { CostId } from "../insights/takeaway";
import { type SolveFacts, TURN_ALLOWANCE_MS } from "../insights/types";

/** Solves a pattern is counted over. */
export const WINDOW = 12;
/** What luck may do to one count. A session looks at every topic after every solve. */
const LUCK = 0.0005;
/** Never less than this many of WINDOW: under half is no habit, however rare the event. */
const MIN_COUNT = 6;
/** Solves before the window that say how often it came until then, and the fewest. */
const USUAL_OF = 36;
const USUAL_MIN = 20;
/** The solves the average is taken from, the window among them. */
const AVERAGE_OF = 50;

/** Stopped inside an algorithm. */
const STOPPED_MS = 400;

export type TopicId = "cross_wait" | "first_pair" | "oll_look" | "pll_look" | "alg_stop" | "final_auf" | "mistake";

interface Topic {
  id: TopicId;
  /** The solve line marks these costs. */
  costs: CostId[];
  /** ms, null: this solve cannot say. */
  value: (f: SolveFacts) => number | null;
  /** The longest a wait may be, from what is typical. */
  mark: (typical: LevelParts) => number;
  /** How often a solver without the weakness is over the mark (syntheticHistory, measured; patterns.test.ts). */
  base: number;
  /** "You waited over 1.1 s before the OLL": {mark} is put in. */
  did: string;
  /** As a subject: "The wait before the OLL". */
  name: string;
}

const unit = (f: SolveFacts, id: string) => {
  const u = f.units.find((x) => x.id === id);
  return u && u.startMove !== null && u.case?.name !== "skip" ? u : null;
};
const gap = (waiting: number) => 2 * waiting + TURN_ALLOWANCE_MS;
const look = (id: "oll" | "pll") => (f: SolveFacts) => {
  const u = unit(f, id);
  return u && gapBefore(u);
};

export const TOPICS: readonly Topic[] = [
  {
    id: "cross_wait",
    costs: ["cross_wait"],
    value: (f) => unit(f, "cross")?.pauseMs ?? null,
    // twice what is usual (insights/normal), as a share of the cross
    mark: (t) => Math.max(600, 0.57 * t.cross),
    base: 0.1,
    did: "You waited over {mark} inside the cross",
    name: "Waiting inside the cross",
  },
  {
    id: "first_pair",
    costs: ["first_pair"],
    value: (f) => (pairUnits(f)[0] ? gapBefore(pairUnits(f)[0]) : null),
    mark: (t) => gap(t.f2lBetween / 4),
    base: 0.1,
    did: "You waited over {mark} between the cross and the first pair",
    name: "The wait before the first pair",
  },
  {
    id: "oll_look",
    costs: ["oll_look"],
    value: look("oll"),
    mark: (t) => gap(t.ollRecog),
    base: 0.05,
    did: "You waited over {mark} before the OLL",
    name: "The wait before the OLL",
  },
  {
    id: "pll_look",
    costs: ["pll_look"],
    value: look("pll"),
    mark: (t) => gap(t.pllRecog),
    base: 0.05,
    did: "You waited over {mark} before the PLL",
    name: "The wait before the PLL",
  },
  {
    id: "alg_stop",
    costs: ["oll_stop", "pll_stop"],
    value: (f) => (unit(f, "oll")?.pauseMs ?? 0) + (unit(f, "pll")?.pauseMs ?? 0),
    mark: () => 400,
    base: 0.05,
    did: "You stopped in the middle of an OLL or PLL",
    name: "Stopping inside an OLL or PLL",
  },
  {
    id: "final_auf",
    costs: ["final_auf"],
    value: (f) => unit(f, "pll")?.auf?.post?.costMs ?? 0,
    mark: () => 400,
    base: 0.05,
    did: "You stopped before the last turn of the top",
    name: "The stop before the last turn",
  },
  {
    id: "mistake",
    costs: ["mistake"],
    value: (f) => f.budget.mistakesMs,
    mark: () => 500,
    base: 0.4,
    did: "You had to undo something",
    name: "Undoing turns",
  },
];
export const topicById = (id: string) => TOPICS.find((t) => t.id === id);

/** P(at least k of n) when each has chance p. */
export function atLeast(k: number, n: number, p: number): number {
  let sum = 0;
  let c = 1;
  for (let i = 0; i <= n; i++) {
    if (i > 0) c = (c * (n - i + 1)) / i;
    if (i >= k) sum += c * p ** i * (1 - p) ** (n - i);
  }
  return sum;
}
/** The count from which a topic is a pattern. */
export function needed(base: number): number {
  let k = MIN_COUNT;
  while (k < WINDOW && atLeast(k, WINDOW, base) > LUCK) k++;
  return k;
}

/** What went wrong most in these solves, as the coach asks it of more of them: the same answer in the same words. */
function commonMistake(facts: readonly SolveFacts[]): { how: PracticeRef; detail: string } {
  const caseOf = (f: SolveFacts, id: string) => ({ case: f.units.find((u) => u.id === id)?.case?.name ?? null });
  const { how, words } = mistakeCause(facts.map((f) => ({ slips: slipsOf(f), oll: caseOf(f, "oll"), pll: caseOf(f, "pll") })));
  return { how, detail: words };
}
/** The algorithm with more of the stops than any other, where to start; null: not the same one twice. */
function stoppedIn(facts: readonly SolveFacts[]): PracticeRef | null {
  const n = new Map<string, { kind: DrillKind; name: string; times: number }>();
  for (const f of facts)
    for (const kind of ["oll", "pll"] as const) {
      const u = unit(f, kind);
      if (!u?.case || u.case.name === "other" || u.pauseMs <= STOPPED_MS) continue;
      const k = `${kind}:${u.case.name}`;
      n.set(k, { kind, name: u.case.name, times: (n.get(k)?.times ?? 0) + 1 });
    }
  const [top, second] = [...n.values()].sort((a, b) => b.times - a.times);
  return top?.times >= 2 && top.times > (second?.times ?? 0) ? { id: "case-slow", kind: top.kind, name: top.name } : null;
}

export interface Count {
  topic: TopicId;
  /** What trains it. */
  how: PracticeRef;
  /** What it was mostly, for the middle of the sentence. */
  detail?: string;
  /** Of WINDOW. */
  count: number;
  /** ms */
  mark: number;
  isPattern: boolean;
  /** In how many of WINDOW solves it came before these, from up to USUAL_OF solves; null: too few to say. */
  usual: number | null;
  /** The newest solve is one of them. */
  inNewest: boolean;
}

/** Every topic over the newest WINDOW solves. `facts`: newest first, one kind of solving, no DNFs. Empty: too few. */
export function countTopics(facts: readonly SolveFacts[]): Count[] {
  if (facts.length < WINDOW) return [];
  const typical = typicalAt(median(facts.slice(0, AVERAGE_OF).map((f) => f.timeMs))).parts;
  const recent = facts.slice(0, WINDOW);
  return TOPICS.map((t) => {
    const mark = Math.round(t.mark(typical) / 100) * 100;
    const isOver = (f: SolveFacts) => (t.value(f) ?? 0) > mark;
    const over = recent.map(isOver);
    const before = facts.slice(WINDOW, WINDOW + USUAL_OF);
    const count = over.filter(Boolean).length;
    return { topic: t.id, ...(t.id === "mistake" ? commonMistake(recent) : { how: (t.id === "alg_stop" && stoppedIn(recent)) || adviceFor(t.id).how }), count, mark, isPattern: count >= needed(t.base), inNewest: over[0], usual: before.length < USUAL_MIN ? null : (before.filter(isOver).length / before.length) * WINDOW };
  });
}
