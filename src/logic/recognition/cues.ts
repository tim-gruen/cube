/**
 * How to recognise a last-layer case from what is in front of you: the top,
 * and the top row of the front and of the right side. The back is never spoken
 * of, since looking there is what costs the time.
 *
 * Why computed and not written down: a PLL looks different from each of its
 * four sides, an OLL too. That is 71 pictures for PLL (colours turned round do
 * not count) and 215 for OLL, and tables like that hold mistakes. Here a cue
 * is a set of statements that are true of the picture and, together, of no
 * picture of any other case: the shortest such set, where what an eye catches
 * at once (a bar, headlights) is short and comparing colours across the corner
 * is long. So a cue is true and singles its case out by construction, and
 * cues.test.ts holds every one of them against the cube.
 *
 * The statements are those two-sided guides are built from (headlights, bars,
 * blocks inside and outside, opposite colours, how many colours): Sarah
 * Strong's guide, docs/coach/10-last-layer.md. For OLL the shape on top comes
 * first, then the stickers at the side that settle it.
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

/** Everything that can be said of the six side stickers. */
function pllStatements(stickers: string): Statement[] {
  const s = [...stickers.slice(9)];
  const out: Statement[] = [];
  const say = (is: boolean, weight: number, at: number[], text: string) => is && out.push({ text, weight, at: at.map((i) => i + 9) });
  const opp = (a: string, b: string) => OPPOSITE[a] === b;
  for (const [where, side, outer, edge, inner] of [
    ["in front", "front", 0, 1, 2],
    ["on the right", "right", 5, 4, 3],
  ] as const) {
    const [o, e, i] = [s[outer], s[edge], s[inner]];
    const all = [outer, edge, inner].sort();
    say(o === e && e === i, 1, all, `A bar of three ${where}`);
    const lights = o === i && e !== o;
    say(lights, 1, [outer, inner], `Headlights ${where}`);
    say(lights && opp(e, o), 1.7, all, `Headlights ${where} with the opposite colour between them`);
    say(lights && !opp(e, o), 1.8, all, `Headlights ${where}, and the colour between them is not the opposite one`);
    say(e === i && o !== e, 1.2, [edge, inner], `A block of two ${where}, on the inside`);
    say(e === o && i !== e, 1.2, [edge, outer], `A block of two ${where}, on the outside`);
    say(e === i && opp(o, e), 1.9, all, `A block of two ${where} on the inside, and the corner beside it has the opposite colour`);
    say(e === i && o !== e && !opp(o, e), 2, all, `A block of two ${where} on the inside, and the corner beside it does not have the opposite colour`);
    say(e === o && opp(i, e), 1.9, all, `A block of two ${where} on the outside, and the corner beside it has the opposite colour`);
    say(e === o && i !== e && !opp(i, e), 2, all, `A block of two ${where} on the outside, and the corner beside it does not have the opposite colour`);
    say(o !== e && e !== i && o !== i, 1.7, all, `Three different colours ${where}`);
    say(opp(o, i), 1.9, [outer, inner], `The two corners ${where} have opposite colours`);
    say(opp(e, o), 2.5, [edge, outer], `The edge ${where} has the opposite colour of the outside corner`);
    say(opp(e, i), 2.5, [edge, inner], `The edge ${where} has the opposite colour of the inside corner`);
    // round the corner: the edge of this side against the other side's corners
    const [oi, oo] = side === "front" ? [3, 5] : [2, 0];
    const other = side === "front" ? "right" : "front";
    say(e === s[oi], 2.4, [edge, oi], `The edge ${where} has the colour of the ${other} side's inside corner`);
    say(e === s[oo], 2.4, [edge, oo], `The edge ${where} has the colour of the ${other} side's outside corner`);
  }
  say(s[0] === s[5], 2.4, [0, 5], "The two outside corners show the same colour");
  say(opp(s[0], s[5]), 2.6, [0, 5], "The two outside corners show opposite colours");
  say(opp(s[1], s[4]), 2.4, [1, 4], "The two edges have opposite colours");
  say(!opp(s[1], s[4]), 2.6, [1, 4], "The two edges do not have opposite colours");
  const n = new Set(s).size;
  say(n === 3, 2.2, [0, 1, 2, 3, 4, 5], "Only three colours on the two sides");
  say(n === 4, 2.3, [0, 1, 2, 3, 4, 5], "All four colours on the two sides");
  say(n === 2, 2, [0, 1, 2, 3, 4, 5], "Only two colours on the two sides");
  return out;
}

// ─── OLL ───

const EDGES: Record<string, string> = {
  "": "No {top} edge on top",
  "1,7": "The {top} edges on top are a line towards you",
  "3,5": "The {top} edges on top are a line from left to right",
  "1,3": "Two {top} edges on top, at the back and on the left",
  "1,5": "Two {top} edges on top, at the back and on the right",
  "3,7": "Two {top} edges on top, in front and on the left",
  "5,7": "Two {top} edges on top, in front and on the right",
  "1,3,5,7": "All four edges on top are {top}",
};
const CORNER: Record<number, string> = { 0: "back left", 2: "back right", 6: "front left", 8: "front right" };
const CORNER_PAIR: Record<string, string> = { "0,2": "both at the back", "6,8": "both in front", "0,6": "both on the left", "2,8": "both on the right", "0,8": "front right and back left", "2,6": "front left and back right" };

/** The top as one looks at it: its edges, then its corners. */
function ollTop(stickers: string): Cue["says"] {
  const up = (at: number[]) => at.filter((i) => stickers[i] === "U");
  const edges = up([1, 3, 5, 7]);
  const corners = up([0, 2, 6, 8]);
  const text = !corners.length ? "none" : corners.length === 1 ? `one, ${CORNER[corners[0]]}` : corners.length === 2 ? `two, ${CORNER_PAIR[corners.join()]}` : "all";
  return [
    { text: EDGES[edges.join()], at: edges.length ? [4, ...edges] : [1, 3, 5, 7] },
    { text: `Corners on top in {top}: ${text}`, at: corners.length ? corners : [0, 2, 6, 8] },
  ];
}
function ollStatements(stickers: string): Statement[] {
  const out: Statement[] = [];
  const say = (is: boolean, weight: number, at: number[], text: string) => is && out.push({ text, weight, at });
  for (const [where, l, r, tl, tr, left, right] of [
    ["in front", 9, 11, 6, 8, "left", "right"],
    ["on the right", 12, 14, 8, 2, "front", "back"],
  ] as const) {
    const [a, b] = [stickers[l] === "U", stickers[r] === "U"];
    say(a && b, 1, [l, r], `{Top} headlights ${where}`);
    say(a && !b, 1.5, [l], `{Top} ${where} on the ${left} corner${stickers[tr] === "U" ? "" : ", not on the other"}`);
    say(b && !a, 1.5, [r], `{Top} ${where} on the ${right} corner${stickers[tl] === "U" ? "" : ", not on the other"}`);
    say(!a && !b, 1.6, [l, r], `No {top} corner ${where}`);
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

/** The lightest set of the picture's statements that none of `others` has altogether; null: there is none. */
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
      if (sum + s.weight >= weight) continue;
      const rest = left.filter((q) => holds(q, [s.text]));
      if (rest.length < left.length) search(i + 1, [...chosen, s], sum + s.weight, rest);
    }
  };
  search(0, [], 0, others);
  return best;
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
const painted = (says: Cue["says"], top: string): Cue["says"] => says.map((s) => ({ ...s, text: s.text.replace("{top}", top).replace("{Top}", top[0].toUpperCase() + top.slice(1)) }));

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
  // of an OLL with another top the top says it
  const same = theirs.filter((q) => q.top === p.top);
  return painted(same.length ? shortest(p, same)! : ollTop(p.view.stickers), top);
}
