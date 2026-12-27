/**
 * How to recognise a last-layer case from what is in front of you: the top,
 * and the top row of the front and of the right side. The back is never spoken
 * of, since looking there is what costs the time.
 *
 * Why computed and not written down: a PLL looks different from each of its
 * four sides, an OLL too. That is 71 pictures for PLL (colours turned round do
 * not count) and 215 for OLL, and tables like that hold mistakes. Here a cue
 * is a set of statements that are true of the picture and, together, of no
 * picture of any other case. The fewest win: one is better than two, two are
 * better than three. Of as many, those an eye catches first (a bar, headlights,
 * a checkerboard). So a cue is true and singles its case out by construction,
 * and cues.test.ts holds every one of them against the cube.
 *
 * The words are those cubers use for two sides: 3-bar, 2-bar, headlights,
 * bookends, checkerboard, opposite and adjacent colours (Sarah Strong's guide,
 * docs/coach/10-last-layer.md). A side is described as a whole, left and right
 * as seen; no sticker of one side is compared with one of the other. For OLL
 * the shape on top comes first, then the stickers at the side that settle it.
 *
 * Pure. Worked out at the first use, a few ms.
 */

import { type Frame, IDENTITY_FRAME, type State, applyMoves, invert, reframe, solvedState, toFaceTurns, toFaceletString } from "@wodzik/cubecore/core";
import { OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";

export type LastLayer = "oll" | "pll";

/**
 * Which sticker is meant: 0 … 8 the top, row by row from the back left;
 * 9 … 11 the front's top row, 12 … 14 the right side's, each from left to
 * right as seen. 11 and 12 are on the corner between the two sides.
 */
export type Sticker = number;
export interface View {
  /** The 15 stickers as held: a face letter each. */
  stickers: string;
}
export interface Cue {
  /** What to look for, in the order to look: true of this picture, and all together of this case only. */
  says: { text: string; at: Sticker[] }[];
  /** OLL: the cases whose top looks just the same from here; empty: the top alone says it. */
  sameTop: string[];
}

const AUFS = ["", "U", "U2", "U'"];
const OPPOSITE: Record<string, string> = { F: "B", B: "F", R: "L", L: "R", U: "D", D: "U" };
/** One step round: which colours are on the sides matters to nobody, only how they lie to each other. */
const ROUND: Record<string, string> = { F: "R", R: "B", B: "L", L: "F", U: "U", D: "D" };

/** The cube as it is, seen by whoever holds it in `frame`. */
export function viewOf(state: State, frame: Frame = IDENTITY_FRAME): View {
  const f = toFaceletString(frame.id === IDENTITY_FRAME.id ? state : reframe(state, frame));
  return { stickers: f.slice(0, 9) + f.slice(18, 21) + f.slice(9, 12) };
}
const keyOf = (kind: LastLayer, v: View): string => {
  if (kind === "oll") return v.stickers.replace(/[^U]/g, ".");
  let s = v.stickers.slice(9);
  let least = s;
  for (let i = 0; i < 3; i++) if ((s = [...s].map((c) => ROUND[c]).join("")) < least) least = s;
  return least;
};

interface Statement {
  text: string;
  at: Sticker[];
  /** How long it takes to see: a rule of thumb. */
  weight: number;
}

// ─── PLL ───

/** What can be said of the three stickers of one side, from left to right: roughly, and then with how the colours lie to each other. */
function sideStatements([l, m, r]: string): { text: string; weight: number }[] {
  const kin = (a: string, b: string) => (OPPOSITE[a] === b ? "opposite" : "adjacent");
  if (l === m && m === r) return [{ text: "3-bar", weight: 1 }];
  if (l === r)
    return [
      { text: "headlights", weight: 1 },
      { text: `headlights, ${kin(l, m)} colour between`, weight: 1.6 },
    ];
  if (l === m || m === r) {
    const bar = `2-bar on the ${l === m ? "left" : "right"}`;
    return [
      { text: bar, weight: 1.2 },
      { text: `${bar}, ${kin(m, l === m ? r : l)} colour beside it`, weight: 1.6 },
    ];
  }
  // of three colours two are always opposite ones
  const [opposite, weight] = kin(l, r) === "opposite" ? (["corners", 1.9] as const) : ([`${kin(l, m) === "opposite" ? "left" : "right"} two`, 2.2] as const);
  return [
    { text: "no two equal", weight: 1.5 },
    { text: `no two equal, ${opposite} opposite`, weight },
  ];
}

const FRONT = [0, 1, 2];
const RIGHT = [3, 4, 5];
const SIX = [...FRONT, ...RIGHT];
const CHECKERBOARD: Record<string, string> = {
  "0,3": "Checkerboard: the four on the left",
  "1,4": "Checkerboard: the four in the middle",
  "2,5": "Checkerboard: the four on the right",
  "0,4": "Checkerboard: five, all but the far right one",
  "1,5": "Checkerboard: five, all but the far left one",
  "0,5": "Checkerboard: all six",
};

/** Everything that can be said of the six side stickers. */
function pllStatements(stickers: string): Statement[] {
  const s = stickers.slice(9);
  const out: Statement[] = [];
  const say = (weight: number, at: number[], text: string) => out.push({ text, weight, at: at.map((i) => i + 9) });
  const front = sideStatements(s.slice(0, 3));
  const right = sideStatements(s.slice(3));
  for (const f of front) {
    say(f.weight, FRONT, `Front: ${f.text}`);
    if (right.some((r) => r.text === f.text)) say(f.weight + 0.2, SIX, `Both sides: ${f.text}`);
  }
  for (const r of right) say(r.weight, RIGHT, `Right side: ${r.text}`);

  // two colours in turn, as far as it goes
  const run = SIX.map((from) => {
    let to = from + 1;
    while (to < 5 && s[to + 1] === s[to - 1]) to++;
    return { from, to };
  }).sort((a, b) => b.to - b.from - (a.to - a.from))[0];
  if (run.to - run.from >= 3) say(1.6, SIX.slice(run.from, run.to + 1), CHECKERBOARD[`${run.from},${run.to}`]);
  else if (s[1] === s[3]) say(2.4, [1, 2, 3], "Checkerboard: only three, round the corner");
  else if (s[2] === s[4]) say(2.4, [2, 3, 4], "Checkerboard: only three, round the corner");

  if (s[0] === s[5]) say(1.7, [0, 5], "Bookends");
  else say(1.95, [0, 5], "No bookends");
  if (s[0] === s[4] && s[1] === s[5]) say(2.3, [0, 1, 4, 5], "The two on the far left again on the far right");
  const n = new Set(s).size;
  if (n === 3) say(1.9, SIX, "Only three colours");
  if (n === 4) say(2, SIX, "All four colours");
  return out;
}

// ─── OLL ───

const EDGES: Record<string, string> = {
  "": "Dot: no {top} edge",
  "1,7": "{Top} line, front to back",
  "3,5": "{Top} line, left to right",
  "1,3": "{Top} L, back left",
  "1,5": "{Top} L, back right",
  "3,7": "{Top} L, front left",
  "5,7": "{Top} L, front right",
  "1,3,5,7": "{Top} cross",
};
const CORNER: Record<number, string> = { 0: "back left", 2: "back right", 6: "front left", 8: "front right" };
const CORNER_PAIR: Record<string, string> = { "0,2": "both at the back", "6,8": "both in front", "0,6": "both on the left", "2,8": "both on the right", "0,8": "front right and back left", "2,6": "front left and back right" };

/** The top as one looks at it: its edges, then its corners. */
function ollTop(stickers: string): Cue["says"] {
  const up = (at: number[]) => at.filter((i) => stickers[i] === "U");
  const edges = up([1, 3, 5, 7]);
  const corners = up([0, 2, 6, 8]);
  const text = !corners.length ? "No {top} corner on top" : corners.length === 1 ? `One {top} corner on top, ${CORNER[corners[0]]}` : corners.length === 2 ? `Two {top} corners on top, ${CORNER_PAIR[corners.join()]}` : "All four corners {top}";
  return [
    { text: EDGES[edges.join()], at: edges.length ? [4, ...edges] : [1, 3, 5, 7] },
    { text, at: corners.length ? corners : [0, 2, 6, 8] },
  ];
}
function ollStatements(stickers: string): Statement[] {
  const out: Statement[] = [];
  const say = (is: boolean, weight: number, at: number[], text: string) => is && out.push({ text, weight, at });
  for (const [where, l, r, tl, tr] of [
    ["Front", 9, 11, 6, 8],
    ["Right side", 12, 14, 8, 2],
  ] as const) {
    const [a, b] = [stickers[l] === "U", stickers[r] === "U"];
    say(a && b, 1, [l, r], `${where}: {top} headlights`);
    // the other corner has to be looked at too, unless its colour is seen on top
    say(a && !b, 1.5, stickers[tr] === "U" ? [l] : [l, r], `${where}: {top} on the left corner${stickers[tr] === "U" ? "" : ", not on the right one"}`);
    say(b && !a, 1.5, stickers[tl] === "U" ? [r] : [l, r], `${where}: {top} on the right corner${stickers[tl] === "U" ? "" : ", not on the left one"}`);
    say(!a && !b, 1.6, [l, r], `${where}: no {top} corner`);
  }
  return out;
}

// ─── the shortest cue ───

interface Picture {
  name: string;
  /** Turned this much from how the algorithm is written (U turns before it). */
  auf: string;
  view: View;
  says: Statement[];
  top: string;
}
interface Table {
  /** Every picture once, by its key. */
  byKey: Map<string, Picture>;
  byName: Map<string, Picture[]>;
}

const tables: Partial<Record<LastLayer, Table>> = {};
function tableOf(kind: LastLayer): Table {
  const have = tables[kind];
  if (have) return have;
  const t: Table = { byKey: new Map(), byName: new Map() };
  for (const c of kind === "oll" ? OLL_CASES : PLL_CASES)
    for (const auf of AUFS) {
      const view = viewOf(applyMoves(solvedState(), invert(toFaceTurns(`${auf} ${c.alg}`).moves)));
      const key = keyOf(kind, view);
      if (t.byKey.has(key)) continue; // the case looks the same from this side
      const says = kind === "oll" ? ollStatements(view.stickers) : pllStatements(view.stickers);
      const p = { name: c.id, auf, view, says, top: kind === "oll" ? key.slice(0, 9) : "" };
      t.byKey.set(key, p);
      t.byName.set(c.id, [...(t.byName.get(c.id) ?? []), p]);
    }
  return (tables[kind] = t);
}

const holds = (p: Picture, texts: readonly string[]) => texts.every((x) => p.says.some((s) => s.text === x));

/** One statement more is worse than any weight. */
const ONE_MORE = 10;
/** The fewest of the picture's statements, and of those the lightest, that none of `others` has altogether, the most telling first; null: there are none. */
function shortest(p: Picture, others: readonly Picture[]): Statement[] | null {
  let best: Statement[] | null = null;
  let weight = Infinity;
  /** Of `others`, those all chosen statements are true of too. */
  const search = (from: number, chosen: Statement[], sum: number, left: readonly Picture[]) => {
    if (!left.length) {
      if (sum < weight - 1e-9) [best, weight] = [chosen, sum];
      return;
    }
    if (chosen.length === 4) return;
    for (let i = from; i < p.says.length; i++) {
      const s = p.says[i];
      const next = sum + s.weight + ONE_MORE;
      if (next >= weight) continue;
      const rest = left.filter((q) => holds(q, [s.text]));
      if (rest.length < left.length) search(i + 1, [...chosen, s], next, rest);
    }
  };
  search(0, [], 0, others);
  const fits = (s: Statement) => others.filter((q) => holds(q, [s.text])).length;
  return best && [...(best as Statement[])].sort((a, b) => fits(a) - fits(b));
}

const cueCache = new Map<Picture, Cue>();
function cueOfPicture(kind: LastLayer, p: Picture): Cue {
  const have = cueCache.get(p);
  if (have) return have;
  const others = [...tableOf(kind).byKey.values()].filter((q) => q.name !== p.name && q.top === p.top);
  const says = shortest(p, others)!.map(({ text, at }) => ({ text, at }));
  const cue: Cue = { says: kind === "oll" ? [...ollTop(p.view.stickers), ...says] : says, sameTop: kind === "oll" ? [...new Set(others.map((q) => q.name))] : [] };
  cueCache.set(p, cue);
  return cue;
}

/** The words with the colour that is on top: "yellow". */
const painted = (says: Cue["says"], top: string): Cue["says"] => says.map((s) => ({ ...s, text: s.text.replaceAll("{top}", top).replace("{Top}", top[0].toUpperCase() + top.slice(1)) }));

/** The case in this picture, and how one knows; null: no case (solved, or no last layer). */
export function recognise(kind: LastLayer, view: View, top = "yellow"): { name: string; cue: Cue } | null {
  const p = tableOf(kind).byKey.get(keyOf(kind, view));
  if (!p) return null;
  const cue = cueOfPicture(kind, p);
  return { name: p.name, cue: { ...cue, says: painted(cue.says, top) } };
}

/** A case from each side it looks different from, with the cue for each. */
export function sidesOf(kind: LastLayer, name: string, top = "yellow"): { auf: string; view: View; cue: Cue }[] {
  return (tableOf(kind).byName.get(name) ?? []).map((p) => {
    const cue = cueOfPicture(kind, p);
    return { auf: p.auf, view: p.view, cue: { ...cue, says: painted(cue.says, top) } };
  });
}

/** What this picture has that the case `other` has from no side (of an OLL: from no side its top looks the same from): what to check before taking one for the other. Null: `other` is no case. */
export function notThe(kind: LastLayer, view: View, other: string, top = "yellow"): Cue["says"] | null {
  const t = tableOf(kind);
  const p = t.byKey.get(keyOf(kind, view));
  const theirs = t.byName.get(other);
  if (!p || !theirs || p.name === other) return null;
  const same = theirs.filter((q) => q.top === p.top);
  if (same.length) return painted(shortest(p, same)!, top);
  // of an OLL with another top the top says it: its edges alone, else its corners alone, else both
  const mine = ollTop(p.view.stickers);
  const alone = mine.find((s) => !theirs.some((q) => ollTop(q.view.stickers).some((x) => x.text === s.text)));
  return painted(alone ? [alone] : mine, top);
}
