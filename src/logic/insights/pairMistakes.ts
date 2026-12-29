/**
 * F2L pair mistakes (addendum 2.1): a built pair put into another pair's
 * slot (misslot), both pieces in their own slot but not solved (twisted),
 * and a solved pair taken apart and not restored at once (broken).
 *
 * Works on the solve's replayed states, viewed with the cross on D
 * (`view(state, frameForBottom(crossFace))`), so slots are canonical. No
 * solver, and never a standard algorithm (f2lAlgs.ts): piece positions, colours and `checks.solvedPairs` only.
 *
 * Only an insert of the pair itself is a mistake. Turns meant for something
 * else leave pairs in odd places all the time: a pair that lay in the wrong
 * slot from the start is out for a moment and back; both pieces of a pair fall
 * into their slot apart from each other; a piece of the next pair is taken out
 * and something else goes in for it. None of that was a decision, so none of it
 * is reported.
 *
 * Pure.
 */

import { type Face, type State, centerColor, checks, colorAt } from "@wodzik/cubecore/core";
import { knownAlgSpans } from "./f2lAlgs";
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

/** No F2L algorithm needs more quarter turns than this from taking a neighbour out to the end. */
const ALG_MOVES = 12;
/** An insert is done within this many moves of dropping a piece. */
const INSERT_TAIL = 3;

/** From this long a look on, the turn before it was not what was meant (the app's "stop"). */
const LOOK_MS = 800;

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

const AT = [-1, 1] as const;
/** Corner and edge of a pair stuck together the right way, anywhere on the cube. */
export function joined(v: State, p: Slot): boolean {
  const own = [centerColor(v, "D"), centerColor(v, POS[p].a), centerColor(v, POS[p].b)];
  for (const x of AT)
    for (const y of AT)
      for (const z of AT) {
        const corner = checks.cubieAt(x, y, z);
        const faces: Face[] = [x > 0 ? "R" : "L", y > 0 ? "U" : "D", z > 0 ? "F" : "B"];
        const colors = faces.map((f) => colorAt(v, checks.faceletOn(corner, f)!));
        if (key(colors) !== key(own)) continue;
        // the edge beside it that shares its two side colours
        const drop = colors.indexOf(own[0]);
        const edge = checks.cubieAt(drop === 0 ? 0 : x, drop === 1 ? 0 : y, drop === 2 ? 0 : z);
        return faces.every((f, i) => i === drop || colorAt(v, checks.faceletOn(edge, f)!) === colors[i]);
      }
  return false;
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
  // A known algorithm that won a pair and lost none is no mistake, whatever it does on the way.
  const gained = (a: number, b: number) => SP[b].size > SP[a].size && [...SP[a]].every((p) => SP[b].has(p));
  const algs = knownAlgSpans(held, from, to).filter((s) => gained(s.from, s.to + 1));
  const inAlg = (a: number, b: number) => algs.some((s) => a >= s.from && b <= s.to);
  // Move m belongs to another pair's insert: it wins a pair other than p that was never in place
  // before (one that comes back in the middle of an insert was only out for a moment).
  const inPlaceBefore = (m: number, q: string) => {
    for (let i = from; i <= m; i++) if (SP[i].has(q)) return true;
    return false;
  };
  const insertOfAnother = (m: number, p: Slot) => {
    if (algs.some((s) => m >= s.from && m <= s.to && [...SP[s.to + 1]].some((q) => q !== p && !SP[s.from].has(q)))) return true;
    for (let i = m; i <= Math.min(to, m + INSERT_TAIL); i++) if (gained(m, i + 1) && [...SP[i + 1]].some((q) => q !== p && !inPlaceBefore(m, q))) return true;
    return false;
  };
  // The insert that ended with move m took a piece of the pair that was solved next out of q, and p was
  // not even built when q was opened: that piece was the point, unless a long look followed.
  const tookOut = (m: number, p: Slot, q: Slot) => {
    if (gap(m + 1) >= LOOK_MS) return false;
    let open = m - 1;
    while (open > from && held(open)[0] !== held(m)[0]) open--;
    if (open < from || joined(views(open), p)) return false;
    for (let i = m + 1; i <= to + 1; i++) {
      const next = [...SP[i]].filter((s) => s !== p && !SP[open].has(s));
      if (next.length) return next.some((s) => SC[open][q].corner === s || SC[open][q].edge === s);
    }
    return false;
  };
  const cond = (i: number, p: Slot, q: Slot) => {
    const c = SC[i]?.[q];
    if (!c || c.corner !== p || c.edge !== p) return false;
    return p === q ? !SP[i].has(q) : c.formed && c.downOk;
  };
  const reported = new Set<Slot>();
  /** Pair and slot it came to lie in without anyone wanting it: coming back there says nothing new. */
  const lying = new Set<string>();
  for (const p of SLOTS) for (const q of SLOTS) if (cond(from, p, q)) lying.add(p + q);
  for (let m = from; m <= to; m++) {
    const fc = held(m)[0];
    for (const q of SLOTS)
      for (const p of SLOTS) {
        if (reported.has(p)) continue;
        if (!cond(m + 1, p, q) || cond(m, p, q)) continue;
        if (!SLOT_FACES[q].includes(fc)) continue; // the move turned a face of q
        if (lying.has(p + q)) continue; // out for a moment and back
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
        // its pieces got there while another pair went in: how that insert left them, not an insert of this pair
        if (inAlg(m, x) || insertOfAnother(m, p)) continue;
        if (tookOut(m, p, q)) {
          lying.add(p + q);
          continue;
        }
        const parked = pairEnds.some((b) => b >= m && b < x);
        // twisted and left there: nobody put that in, its pieces fell there while another pair was made
        if (parked && p === q) continue;
        const c = SC[m + 1][q];
        out.push({
          kind: p === q ? "twisted" : "misslot",
          pair: p,
          slot: q,
          atMove: m,
          // left there while another pair was solved: that pair's time is its own, only the take-out is lost
          fromMove: parked ? x - 1 : m,
          toMove: x,
          parked,
          ...(p === q ? { twist: { corner: !c.downOk, edge: !c.edgeOk } } : {}),
        });
        reported.add(p);
      }
  }
  // A pair taken out and back in place, with one more pair won, within the length of an algorithm:
  // its slot was used for the insert (also by an algorithm nobody listed).
  const borrowed = (b: number) => {
    for (let i = b + 1; i <= Math.min(to, b + ALG_MOVES); i++) if (gained(b, i + 1)) return true;
    return false;
  };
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
      if (rm - b <= BREAK_GRACE_MOVES || inAlg(b, rm)) continue;
      if (borrowed(b)) continue;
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
