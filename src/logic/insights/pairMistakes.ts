/**
 * F2L pair mistakes (addendum 2.1): a built pair put into another pair's
 * slot (misslot), both pieces in their own slot but not solved (twisted),
 * and a solved pair taken apart and not restored at once (broken).
 *
 * Works on the solve's replayed states, viewed with the cross on D
 * (`view(state, frameForBottom(crossFace))`), so slots are canonical. No
 * solver: piece positions, colours and `checks.solvedPairs` only.
 *
 * Pure.
 */

import { type State, centerColor, checks, colorAt } from "@wodzik/cubecore/core";
import { BREAK_GRACE_MOVES, BREAK_LONG_MOVES, DWELL_MOVES, SETTLE_MS, type Slot } from "./types";

export const SLOTS: readonly Slot[] = ["FR", "FL", "BL", "BR"];
type Side = "F" | "R" | "L" | "B";
const POS: Record<Slot, { c: [number, number, number]; e: [number, number, number]; a: Side; b: Side }> = {
  FR: { c: [1, -1, 1], e: [1, 0, 1], a: "F", b: "R" },
  FL: { c: [-1, -1, 1], e: [-1, 0, 1], a: "F", b: "L" },
  BL: { c: [-1, -1, -1], e: [-1, 0, -1], a: "B", b: "L" },
  BR: { c: [1, -1, -1], e: [1, 0, -1], a: "B", b: "R" },
};
/** The faces whose turns move a slot's pieces. */
export const SLOT_FACES: Record<Slot, readonly string[]> = { FR: ["F", "R"], FL: ["F", "L"], BL: ["B", "L"], BR: ["B", "R"] };

type Facelets = Record<Slot, { cD: number; cA: number; cB: number; eA: number; eB: number }>;
let facelets: Facelets | null = null;
function faceletsOf(): Facelets {
  if (facelets) return facelets;
  const out = {} as Facelets;
  for (const s of SLOTS) {
    const c = checks.cubieAt(...POS[s].c);
    const e = checks.cubieAt(...POS[s].e);
    out[s] = {
      cD: checks.faceletOn(c, "D")!,
      cA: checks.faceletOn(c, POS[s].a)!,
      cB: checks.faceletOn(c, POS[s].b)!,
      eA: checks.faceletOn(e, POS[s].a)!,
      eB: checks.faceletOn(e, POS[s].b)!,
    };
  }
  facelets = out;
  return out;
}

const key = (xs: number[]) => [...xs].sort((a, b) => a - b).join(",");

export interface SlotContent {
  /** Whose corner sits here (null: not an F2L corner of this cross). */
  corner: Slot | null;
  edge: Slot | null;
  /** Corner and edge stuck together as a block (side colours match). */
  formed: boolean;
  /** The cross colour of the corner faces down. */
  downOk: boolean;
  /** The edge's colour on the slot's first side is that side's centre (edge not flipped). */
  edgeOk: boolean;
}

/** For a canonical view (cross on D): which pair's corner / edge sits in each slot. */
export function slotContents(v: State): Record<Slot, SlotContent> {
  const F = faceletsOf();
  const D = centerColor(v, "D");
  const cornerOf = new Map<string, Slot>();
  const edgeOf = new Map<string, Slot>();
  for (const s of SLOTS) {
    const A = centerColor(v, POS[s].a);
    const B = centerColor(v, POS[s].b);
    cornerOf.set(key([D, A, B]), s);
    edgeOf.set(key([A, B]), s);
  }
  const out = {} as Record<Slot, SlotContent>;
  for (const s of SLOTS) {
    const f = F[s];
    const cc = [colorAt(v, f.cD), colorAt(v, f.cA), colorAt(v, f.cB)];
    const ec = [colorAt(v, f.eA), colorAt(v, f.eB)];
    out[s] = {
      corner: cornerOf.get(key(cc)) ?? null,
      edge: edgeOf.get(key(ec)) ?? null,
      formed: cc[1] === ec[0] && cc[2] === ec[1],
      downOk: cc[0] === D,
      edgeOk: ec[0] === centerColor(v, POS[s].a),
    };
  }
  return out;
}

export interface PairMistake {
  kind: "misslot" | "twisted" | "pairBroken";
  pair: Slot;
  slot: Slot;
  /** The move that put the pair in (pairBroken: the move that broke it). */
  atMove: number;
  /** Gaps fromMove+1 … toMove are the mistake's. */
  fromMove: number;
  toMove: number;
  parked: boolean;
  twist?: { corner: boolean; edge: boolean };
}

/**
 * The pair mistakes of one solve's F2L. `views(i)`: the canonical view after
 * i moves (state index = moves done); `held(i)`: raw move i's held letter;
 * `gap(i)`: the gap before raw move i; moves `from … to` (raw, inclusive) are
 * the F2L's; `pairEnds`: the raw indices of the f2l-n boundaries.
 */
export function detectPairMistakes(
  views: (i: number) => State,
  held: (i: number) => string,
  gap: (i: number) => number,
  from: number,
  to: number,
  pairEnds: readonly number[]
): PairMistake[] {
  if (to < from) return [];
  const SC: Record<Slot, SlotContent>[] = [];
  const SP: Set<string>[] = [];
  for (let i = from; i <= to + 1; i++) {
    const v = views(i);
    SC[i] = slotContents(v);
    SP[i] = new Set(checks.solvedPairs(v));
  }
  const out: PairMistake[] = [];
  const cond = (i: number, p: Slot, q: Slot) => {
    const c = SC[i]?.[q];
    if (!c || c.corner !== p || c.edge !== p) return false;
    return p === q ? !SP[i].has(q) : c.formed && c.downOk;
  };
  const reported = new Set<Slot>();
  for (let m = from; m <= to; m++) {
    const fc = held(m)[0];
    for (const q of SLOTS)
      for (const p of SLOTS) {
        if (reported.has(p)) continue;
        if (!cond(m + 1, p, q) || cond(m, p, q)) continue;
        if (!SLOT_FACES[q].includes(fc)) continue; // the move turned a face of q
        const before = SC[m][q];
        if (before.corner === p || before.edge === p) continue; // both pieces entered together
        let e = m;
        while (e + 1 <= to && cond(e + 2, p, q)) e++;
        let settled = e - m >= DWELL_MOVES;
        for (let i = m; i <= e && !settled; i++) if (pairEnds.includes(i) || gap(i + 1) >= SETTLE_MS) settled = true;
        if (!settled) continue;
        let solvedAt = -1;
        for (let i = m + 1; i <= to + 1; i++)
          if (SP[i].has(p)) {
            solvedAt = i - 1;
            break;
          }
        const x = Math.min(e + 1, solvedAt < 0 ? to : solvedAt); // the first exit: the extraction
        const parkedAt = pairEnds.filter((b) => b >= m && b < x);
        const parked = parkedAt.length > 0;
        const c = SC[m + 1][q];
        out.push({
          kind: p === q ? "twisted" : "misslot",
          pair: p,
          slot: q,
          atMove: m,
          fromMove: parked ? Math.max(...parkedAt) : m,
          toMove: x,
          parked,
          ...(p === q ? { twist: { corner: !c.downOk, edge: !c.edgeOk } } : {}),
        });
        reported.add(p);
      }
  }
  // broken pairs: a solved pair taken apart, not restored within the grace moves
  for (let b = from; b <= to; b++)
    for (const p of SP[b] as Set<Slot>) {
      if (SP[b + 1].has(p)) continue;
      // In place only for a moment, inside another pair's insert: it was never finished, so nothing was broken.
      let since = b;
      while (since > from && SP[since - 1].has(p)) since--;
      let rested = since === from || pairEnds.includes(since - 1);
      for (let i = since; i <= b && !rested; i++) if (gap(i) >= SETTLE_MS) rested = true;
      if (!rested && b - since < BREAK_GRACE_MOVES) continue;
      let rm = -1;
      for (let i = b + 1; i <= to; i++)
        if (SP[i + 1].has(p)) {
          rm = i;
          break;
        }
      if (rm < 0) rm = to;
      if (rm - b <= BREAK_GRACE_MOVES) continue;
      let maxGap = 0;
      for (let i = b + 1; i <= rm; i++) maxGap = Math.max(maxGap, gap(i));
      if (rm - b < BREAK_LONG_MOVES && maxGap < SETTLE_MS) continue;
      const size = SP[b].size;
      let gm = b;
      for (let i = b; i < rm; i++)
        if (SP[i + 1].size >= size) {
          gm = i;
          break;
        }
      out.push({ kind: "pairBroken", pair: p, slot: p, atMove: b, fromMove: gm, toMove: rm, parked: false });
    }
  return out;
}
