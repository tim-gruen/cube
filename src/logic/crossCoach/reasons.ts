/**
 * Why this solution and not another: short facts that hold for it and not for
 * all the others beside it. A fact every listed solution shares says nothing,
 * so it is left out; a solution with nothing special gets no reason. Only
 * another front is always named: it is the first thing to do.
 */

import { B, D, F, FACE_ORDER, L, R, U, faceOf, isHalf } from "./crossModel";
import { type EdgeStep, listed } from "./steps";

export interface Judged {
  /** As lettered in the front it is held with. */
  moves: readonly number[];
  over: number;
  effort: number;
  regrips: number;
  steps: readonly EdgeStep[];
  along: boolean;
  /** Another front than asked for: its colour, and whether it is what keeps B out. */
  front: { colour: string; avoidsB: boolean } | null;
}

const MAX = 3;
const count = (moves: readonly number[], face: number) => moves.filter((m) => faceOf(m) === face).length;
const halves = (j: Judged) => j.moves.filter(isHalf).length;
const letters = (faces: readonly number[]) => faces.map((f) => FACE_ORDER[f]);

/** The faces it uses, when that is worth saying: "all R U F", at most three and none of them B. */
function only({ moves }: Judged): string | null {
  const faces = [R, L, U, D, F, B].filter((f) => count(moves, f));
  return moves.length >= 4 && faces.length <= 3 && !faces.includes(B) ? `all ${letters(faces).join(" ")}` : null;
}
/** Edges that were right and had to be moved out and brought back. */
const disturbs = (j: Judged) => j.steps.some((s) => s.returned.length > 0);
/** Edges that go in at once, by two opposite turns, for the first time. */
const together = (j: Judged) => j.steps.find((s) => s.arrive.length > 1 && !s.returned.length)?.arrive ?? null;

/** One turn puts an edge in and brings a wrong one along (crossTraining/ideaDrill). */
const along = (j: Judged) => j.along;

/** What `a` has over `b`, the most telling first. */
function advantages(a: Judged, b: Judged): string[] {
  const out: string[] = [];
  const own = only(a);
  const avoided = [B, F, L, R].filter((f) => count(b.moves, f) && !count(a.moves, f));
  if (own && !only(b)) out.push(own);
  else if (avoided.length) out.push(`no ${letters(avoided).join(" or ")} turns`);
  if (count(a.moves, B) && count(a.moves, B) < count(b.moves, B)) out.push("fewer B turns");
  if (!a.regrips && b.regrips) out.push("no regrip");
  if (halves(a) < halves(b)) out.push(halves(a) ? "fewer half turns" : "no half turns");
  if (!out.length) {
    const fewer = [F, D].filter((f) => count(a.moves, f) < count(b.moves, f));
    if (fewer.length) out.push(`fewer ${letters(fewer).join(" and ")} turns`);
  }
  return out;
}

/** `one`'s reasons among `list` (itself included). `shortest`: the easiest of the optimal solutions. */
export function reasonsFor(one: Judged, list: readonly Judged[], shortest: Judged, names: readonly string[]): string[] {
  const others = list.filter((o) => o !== one);
  const special = (has: (j: Judged) => boolean) => has(one) && others.some((o) => !has(o));
  const reasons: string[] = [];

  if (one.over > 0) {
    const [first, ...more] = one.effort < shortest.effort ? advantages(one, shortest) : [];
    reasons.push(first ? `one more turn, but ${first}` : "one more turn", ...more);
  } else if (others.some((o) => o.over > 0)) reasons.push("as short as possible");

  const says = (text: string) => reasons.some((r) => r.includes(text));
  if (one.front) reasons.splice(1, 0, one.front.avoidsB && !says("no B") ? `no B turns with ${one.front.colour} in front` : `easier with ${one.front.colour} in front`);

  const own = only(one);
  if (own) {
    if (!says("all ") && special((j) => only(j) !== null)) reasons.push(own);
  } else if (!says("no B") && !says("but no") && !says("fewer B")) {
    const avoided = [B, L].filter((f) => special((j) => !count(j.moves, f)));
    if (avoided.length) reasons.push(`no ${letters(avoided).join(" or ")} turns`);
  }
  if (special(along)) reasons.push("one in, one along");
  const pair = together(one);
  if (pair && special((j) => together(j) !== null)) reasons.push(`${listed(pair.map((e) => names[e]))} go in together`);
  if (!says("regrip") && special((j) => !j.regrips)) reasons.push("no regrip");
  if (special((j) => !disturbs(j))) reasons.push("no edge taken out and put back");
  return reasons.slice(0, MAX);
}
