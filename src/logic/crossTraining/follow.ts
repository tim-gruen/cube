/**
 * The two steps before "Cross + first pair": plan the cross, follow ONE corner
 * (then a corner and its edge) in your head, turn the cross without seeing it,
 * and say where the piece is now. The skill is knowing it, not looking, so only
 * the answer is judged (docs/coach/06-coaching-evidence.md, recommendation 5).
 *
 * THE ANSWER IS GIVEN WITH THE CUBE, and by colours, so it holds in any grip:
 *
 * 1. Turn the top until the piece is at its own place: a corner between its
 *    two side colours, an edge at the first of them.
 * 2. Then turn any side. That says "here": without it, "it is there already"
 *    could not be told from "still thinking".
 * 3. Not on top? Turn the bottom.
 *
 * Top turns leave the cross alone, so up to the last turn nothing is spoilt,
 * and it works with closed eyes. A guess is right about once in five.
 *
 * A cross's last turn that goes too far and is put back is no answer: a turn of
 * the same face within SLIP_MS. That fast it may also be the answer of somebody
 * who knew the place all along ("turn any side"): it was one when another face
 * comes next.
 *
 * "Not on top" is said with a turn of the bottom, and four of those the same way
 * mean giving up (retryGesture), also here. So that answer stands once another
 * turn follows or no more of them comes in time: `open` until then.
 *
 * WHICH PIECE. The easiest shortest cross is what the solver will most likely
 * turn. To begin with: a corner this cross moves once or not at all. Later: the
 * one that leads to the easiest first pair, however far it travels. The moves
 * of the pair are counted in a small table (`pairCost`).
 *
 * Pure.
 */

import { GESTURE_GAP_MS, GESTURE_TURNS } from "./retryGesture";
import { type Frame, type Move, type State, applyMoves, checks, reframe, solvedState, toCubies, view } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import type { Followed, TrainerAttempt, TrainerType } from "../../types/trainer";
import { type CrossState, MOVES, crossKey, faceOf, isCrossDone, readCross, turn } from "../crossCoach/crossModel";
import { effortOf } from "../crossCoach/effort";
import { collapseIdenticalMoves, oneFaceAtATime } from "../moveReduction";
import { BOTTOM_COLOURS } from "../trainerCatalog";
import { crossTable } from "./shortScramble";

export const FOLLOW_TYPES: readonly TrainerType[] = ["cross-corner", "cross-edge"];
export const follows = (type: TrainerType): boolean => FOLLOW_TYPES.includes(type);
/** Up to this cross length the piece is one that hardly moves. */
export const NEAR_UP_TO = 3;
export const SLIP_MS = 250;

const SLOTS: readonly F2LSlot[] = ["FR", "FL", "BL", "BR"];
/** Places in cubecore's order (Kociemba's); the top four of each in the order a U turn moves them. */
export const CORNER_PLACES = ["UFR", "UFL", "UBL", "UBR", "FR", "FL", "BL", "BR"] as const;
export const EDGE_PLACES = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"] as const;

// ─── a corner and an edge under turns, as numbers: place × 3 (2) + twist (flip) ───

const CORNER_NEXT = new Uint8Array(24 * 18);
const EDGE_NEXT = new Uint8Array(24 * 18);
MOVES.forEach((move: Move, m) => {
  const c = toCubies(applyMoves(solvedState(), [move]))!;
  c.cp.forEach((from, to) => {
    for (let o = 0; o < 3; o++) CORNER_NEXT[(from * 3 + o) * 18 + m] = to * 3 + ((o + c.co[to]) % 3);
  });
  c.ep.forEach((from, to) => {
    for (let o = 0; o < 2; o++) EDGE_NEXT[(from * 2 + o) * 18 + m] = to * 2 + ((o + c.eo[to]) % 2);
  });
});
const cornerTurn = (v: number, m: number) => CORNER_NEXT[v * 18 + m];
const edgeTurn = (v: number, m: number) => EDGE_NEXT[v * 18 + m];

interface Pieces {
  corner: number;
  edge: number;
}
/** Where a slot's corner and edge are (`held`: cross down). */
function piecesOf(held: State, slot: F2LSlot): Pieces | null {
  const c = toCubies(held);
  if (!c) return null;
  const i = SLOTS.indexOf(slot);
  const [cp, ep] = [c.cp.indexOf(4 + i), c.ep.indexOf(8 + i)];
  return { corner: cp * 3 + c.co[cp], edge: ep * 2 + c.eo[ep] };
}
const onTop = (p: Pieces, edge: boolean) => p.corner < 12 && (!edge || p.edge < 8);

// ─── how easy a pair is ───

const costs = new Map<F2LSlot, Uint8Array>();
/**
 * Turns to put a pair in after the cross, with every slot open: turns of the
 * top and "side, top, side back", which all leave the cross alone. Not always
 * the very shortest way, but what people turn.
 */
export function pairCost(slot: F2LSlot, { corner, edge }: Pieces): number {
  let table = costs.get(slot);
  if (!table) {
    const i = SLOTS.indexOf(slot);
    const ways: { turns: number[]; cost: number }[] = [0, 1, 2].map((q) => ({ turns: [q], cost: 1 }));
    for (const f of [1, 2, 4, 5]) for (const there of [0, 2]) for (let q = 0; q < 3; q++) ways.push({ turns: [f * 3 + there, q, f * 3 + 2 - there], cost: 3 });
    table = new Uint8Array(576).fill(255);
    const home = (4 + i) * 3 * 24 + (8 + i) * 2;
    table[home] = 0;
    // Few states and small costs: by cost, as many rounds as there are costs.
    for (let cost = 0, left = true; left; cost++) {
      left = false;
      for (let at = 0; at < 576; at++) {
        if (table[at] > cost && table[at] < 255) left = true;
        if (table[at] !== cost) continue;
        for (const w of ways) {
          let [c, e] = [Math.floor(at / 24), at % 24];
          for (const m of w.turns) [c, e] = [cornerTurn(c, m), edgeTurn(e, m)];
          const to = c * 24 + e;
          if (table[to] > cost + w.cost) {
            table[to] = cost + w.cost;
            left = true;
          }
        }
      }
    }
    costs.set(slot, table);
  }
  return table[corner * 24 + edge];
}

// ─── which piece ───

/** The easiest of the shortest crosses, as held. */
export function easyCross(start: CrossState): number[] {
  const { distance } = crossTable();
  let best: { moves: number[]; effort: number } | null = null;
  const walk = (at: CrossState, way: number[]) => {
    if (isCrossDone(at)) {
      const { effort } = effortOf(way);
      if (!best || effort < best.effort) best = { moves: way, effort };
      return;
    }
    const left = distance[crossKey(at)];
    for (let m = 0; m < 18; m++) {
      const last = way.at(-1);
      // R L and L R are the same way.
      if (last !== undefined && faceOf(m) === faceOf(last) - 3) continue;
      const next = turn(at, m);
      if (distance[crossKey(next)] < left) walk(next, [...way, m]);
    }
  };
  walk(start, []);
  return (best as { moves: number[] } | null)?.moves ?? [];
}

export interface FollowChoice {
  slot: F2LSlot;
  /** Which of the two is asked for: with a corner and its edge nobody knows before the cross is done. */
  asked: "corner" | "edge";
}

/** The piece to follow in this case. `near`: one that hardly moves; `last`: not the same slot again if another is as good. */
export function chooseFollow(state: State, frame: Frame, o: { edge: boolean; near: boolean; last?: string; random?: () => number }): FollowChoice {
  const random = o.random ?? Math.random;
  const held = reframe(state, frame);
  const start = readCross(held);
  const asked = o.edge && random() < 0.5 ? "edge" : "corner";
  const all = SLOTS.map((slot) => ({ slot, from: piecesOf(held, slot)! }));
  if (!start || all.some((x) => !x.from)) return { slot: "FR", asked };
  const way = easyCross(start);
  const list = all.map(({ slot, from }) => {
    let moved = 0;
    let at = from;
    for (const m of way) {
      const next = { corner: cornerTurn(at.corner, m), edge: edgeTurn(at.edge, m) };
      if (next.corner !== at.corner) moved++;
      if (o.edge && next.edge !== at.edge) moved++;
      at = next;
    }
    return { slot, moved, end: at, order: random() };
  });
  // One that never moves is a fair try now and then: knowing that it stays is part of it.
  const wanted = random() < 0.25 ? 0 : 1;
  const score = (x: (typeof list)[number]) => (o.near ? (onTop(x.end, o.edge) ? 0 : 10) + Math.abs(x.moved - wanted) : pairCost(x.slot, x.end)) + (x.slot === o.last ? 0.5 : 0) + x.order * 0.1;
  return { slot: list.reduce((a, b) => (score(b) < score(a) ? b : a)).slot, asked };
}

// ─── the answer ───

type Turn = { move: string; timestamp: number };

/** Where the piece is, in cubecore's names ("UFR", "UF"; "FR": a slot). `state` as the cube is. */
export function placeOf(state: State, frame: Frame, { slot, asked }: Pick<FollowChoice, "slot" | "asked">): string {
  const p = piecesOf(reframe(state, frame), slot)!;
  return asked === "corner" ? CORNER_PLACES[Math.floor(p.corner / 3)] : EDGE_PLACES[p.edge >> 1];
}
/** The place on top the piece is to be turned to. */
export const targetOf = ({ slot, asked }: Pick<FollowChoice, "slot" | "asked">): string => (asked === "corner" ? `U${slot}` : `U${slot[0]}`);

export interface Following {
  /** Raw turns until the cross was done; null: not yet. */
  crossTurns: number | null;
  /** The answer, once there is one: turns up to and with it. `open`: it may still become giving up. */
  answer: { turns: number; place: string; said: string; right: boolean; open?: true } | null;
  /** Where the piece was when the cross was done. */
  place?: string;
}

/** What the turns so far say. */
export function readFollowing(moves: readonly Turn[], caseState: State, frame: Frame, follow: Pick<FollowChoice, "slot" | "asked">): Following {
  const [top, bottom] = [frame.face.U, frame.face.D];
  const done = (s: State) => checks.crossSolved(view(s, frame));
  let state = caseState;
  let crossTurns: number | null = null;
  let quarters = 0;
  let place = "";
  for (let i = 0; i < moves.length; i++) {
    const { move, timestamp } = moves[i];
    const next = applyMoves(state, move);
    if (crossTurns !== null && move[0] !== top) {
      const last = moves[crossTurns - 1];
      const putBack = !moves[i + 1] || moves[i + 1].move[0] === move[0];
      if (quarters === 0 && last.move[0] === move[0] && timestamp - last.timestamp <= SLIP_MS && putBack) crossTurns = null;
      else {
        const places: readonly string[] = (follow.asked === "corner" ? CORNER_PLACES : EDGE_PLACES).slice(0, 4);
        const low = !places.includes(place);
        const said = move[0] === bottom ? "low" : places[(places.indexOf(targetOf(follow)) - quarters + 8) % 4];
        let alike = 1;
        while (said === "low" && alike < GESTURE_TURNS && moves[i + alike]?.move === move && moves[i + alike].timestamp - moves[i + alike - 1].timestamp <= GESTURE_GAP_MS) alike++;
        if (alike === GESTURE_TURNS) return { crossTurns, answer: null, place };
        const open = said === "low" && !move.includes("2") && i + alike === moves.length;
        return { crossTurns, answer: { turns: i + 1, place, said, right: low ? said === "low" : said === place, ...(open ? { open } : {}) }, place };
      }
    } else if (crossTurns !== null) quarters = (quarters + (move.includes("2") ? 2 : move.includes("'") ? 3 : 1)) % 4;
    state = next;
    if (crossTurns === null && done(state)) {
      crossTurns = i + 1;
      quarters = 0;
      place = placeOf(state, frame, follow);
    }
  }
  return { crossTurns, answer: null, ...(crossTurns === null ? {} : { place }) };
}

/** What is stored of it. Given up: no answer, and before the cross was done only which piece it was. */
export function followRecord(moves: readonly Turn[], caseState: State, frame: Frame, follow: FollowChoice, gaveUp = false): Followed {
  const { crossTurns, answer: said, place } = readFollowing(moves, caseState, frame, follow);
  const answer = gaveUp ? null : said;
  if (crossTurns === null || !place || (!answer && !gaveUp)) return { slot: follow.slot, asked: follow.asked, right: false };
  return {
    slot: follow.slot,
    asked: follow.asked,
    right: !!answer?.right,
    place,
    ...(answer ? { said: answer.said } : {}),
    crossTurns,
    crossMoves: collapseIdenticalMoves(oneFaceAtATime(moves.slice(0, crossTurns).map((m) => m.move))).length,
    crossMs: moves[crossTurns - 1].timestamp - moves[0].timestamp,
  };
}

// ─── in words ───

export const colourOf = (frame: Frame, side: string) => BOTTOM_COLOURS.find(([f]) => f === frame.face[side as "F"])![1].toLowerCase();

/** "the white-green-red corner", "the green-red edge" */
export const pieceText = (frame: Frame, slot: string, piece: "corner" | "edge") =>
  piece === "corner" ? `the ${colourOf(frame, "D")}-${colourOf(frame, slot[0])}-${colourOf(frame, slot[1])} corner` : `the ${colourOf(frame, slot[0])}-${colourOf(frame, slot[1])} edge`;

/** "on top between green and red", "on top on the green side", "in the green-red slot" */
export function placeText(frame: Frame, place: string): string {
  if (place === "low") return "not on top";
  if (place[0] === "D") return `at the bottom on the ${colourOf(frame, place[1])} side`;
  if (place[0] !== "U") return `in the ${colourOf(frame, place[0])}-${colourOf(frame, place[1])} slot`;
  return place.length === 3 ? `on top between ${colourOf(frame, place[1])} and ${colourOf(frame, place[2])}` : `on top on the ${colourOf(frame, place[1])} side`;
}

/** "The white-green-red corner was on top between blue and red." and, after a wrong answer, what was said. */
export function followText(a: Pick<TrainerAttempt, "follow">, frame: Frame): string {
  const f = a.follow;
  if (!f?.place) return "";
  const text = pieceText(frame, f.slot, f.asked);
  const was = `${text[0].toUpperCase()}${text.slice(1)} was ${placeText(frame, f.place)}`;
  return f.right || !f.said ? `${was}.` : `${was}. You said ${placeText(frame, f.said)}.`;
}
