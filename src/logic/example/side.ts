/**
 * A solve and its example side by side: both as the same few steps (the cross,
 * four pairs, the last layer), each with the position before it, and the one
 * difference that matters. Only the cross and F2L are compared: which OLL and
 * PLL come is luck, and so are their turns.
 *
 * Pure.
 */

import { FRAMES, type Face, type Frame, type State, applyMoves, view } from "@wodzik/cubecore/core";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { SLOT_WORDS, heldSlot, heldTokens } from "../f2lPatterns/held";
import { FREE_BEAT_MS, read } from "../f2lPatterns/rows";
import { heldLetter, physicalLetter } from "../insights/held";
import { type PairSlot, type TimedMove, turnsOf } from "../lookahead/turns";
import { type Line, type SolveParts, type StopKind, cap, words } from "./stops";
import type { ExampleSolve } from "./types";

export interface Step {
  kind: "cross" | "pair" | "oll" | "pll" | "auf";
  /** "Back left pair", "OLL 27". */
  name: string;
  /** The pair's two faces (physical), for its colours. */
  faces: [Face, Face] | null;
  turns: number;
  line: Line;
  /** The cube before it (physical), and how it is held. */
  state: State;
  frameId: number;
  /** Why: the example's. */
  reason: string | null;
}

/** What is in colour while a step is turned (stops maskOf). */
export const maskKind = (s: Step): StopKind => (s.kind === "cross" || s.kind === "oll" ? s.kind : s.kind === "pair" ? "way" : "pll");
const NAMES = { cross: "Cross", oll: "OLL", pll: "PLL", auf: "Last turn" } as const;
const caseName = (kind: "oll" | "pll", id: string | undefined) => (!id ? NAMES[kind] : kind === "pll" ? `${id} perm` : id);
const pairName = (held: PairSlot) => `${cap(SLOT_WORDS[held])} pair`;
const facesOf = (slot: PairSlot, frame: Frame): [Face, Face] => [frame.face[slot[0] as Face], frame.face[slot[1] as Face]];

export function exampleSteps(e: ExampleSolve, scrambled: State): Step[] {
  const frame = FRAMES[e.frameId];
  let at = scrambled;
  return e.steps.map((s) => {
    const state = at;
    at = applyMoves(at, s.tokens.map((t) => physicalLetter(frame, t)).join(" "));
    return {
      kind: s.kind,
      name: s.kind === "pair" ? pairName(s.slot!) : s.kind === "oll" || s.kind === "pll" ? caseName(s.kind, s.caseId) : NAMES[s.kind],
      faces: s.slot ? facesOf(s.slot, frame) : null,
      turns: s.tokens.length,
      line: { label: "The example", tokens: words(s.written), watch: s.slot ?? null },
      state,
      frameId: e.frameId,
      reason: s.reason,
    };
  });
}

export function ownSteps({ f2l: raw, scrambled, cross, last }: SolveParts): Step[] {
  const { turns: ts, pairs } = read(raw);
  const out: Step[] = [];
  const gripAt = (i: number): Frame => {
    const g = raw.grip(Math.max(0, i));
    return g && g.face.D === raw.frame.face.D ? g : raw.frame;
  };
  const after = (from: State, moves: readonly TimedMove[]) => applyMoves(from, moves.map((m) => m.move).join(" "));
  const plain = (kind: "cross" | "oll" | "pll", moves: readonly TimedMove[], frame: Frame, state: State) => {
    const list = turnsOf(moves, FREE_BEAT_MS).map((t) => heldLetter(frame, t.quarters === 2 ? `${t.move[0]}2` : t.move));
    const id = kind === "oll" ? recognizeOll(view(state, frame))?.id : kind === "pll" ? recognizePll(view(state, frame))?.id : undefined;
    if (list.length) out.push({ kind, name: kind === "cross" ? NAMES.cross : caseName(kind, id), faces: null, turns: list.length, line: { label: "Yours", tokens: list, watch: null }, state, frameId: frame.id, reason: null });
  };
  plain("cross", cross, raw.frame, scrambled);
  for (const p of pairs) {
    const frame = gripAt(ts[p.last].last);
    const held = p.slots.map((s) => heldSlot(s, raw.frame, frame) ?? s);
    const from = p.first > 0 ? ts[p.first - 1].last + 1 : 0;
    out.push({
      kind: "pair",
      name: held.length > 1 ? "Two pairs at once" : pairName(held[0]),
      faces: held.length > 1 ? null : facesOf(p.slots[0], raw.frame),
      turns: p.used,
      line: { label: "Yours", tokens: heldTokens(p.tokens, raw.frame, frame), watch: held[0] },
      state: after(raw.start, raw.moves.slice(0, from)),
      frameId: frame.id,
      reason: null,
    });
  }
  if (last) {
    const state = after(raw.start, raw.moves);
    const [oll, pll] = [last.moves.slice(0, last.oll), last.moves.slice(last.oll)];
    plain("oll", oll, gripAt(raw.moves.length - 1), state);
    plain("pll", pll, gripAt(raw.moves.length + last.oll - 1), after(state, oll));
  }
  return out;
}

const sum = (steps: readonly Step[], kind: Step["kind"]) => steps.filter((s) => s.kind === kind).reduce((a, s) => a + s.turns, 0);
/** From so many turns on a difference is one. */
const MATTERS = { cross: 2, pair: 4 };
/** The one difference that matters most, in one sentence. */
export function difference(own: readonly Step[], example: readonly Step[]): string {
  const [c, p] = (["cross", "pair"] as const).map((k) => ({ k, own: sum(own, k), example: sum(example, k) }));
  const over = [c, p].filter((x) => x.own - x.example >= MATTERS[x.k as "cross" | "pair"]).sort((a, b) => b.own - b.example - (a.own - a.example))[0];
  if (!over) return "Up to the last layer you needed about as many turns as the example. What is left to gain is in the stops, not in the turns.";
  return over.k === "cross" ? `The cross makes the difference: ${over.own} turns, and ${over.example} are enough.` : `F2L makes the difference: ${over.own} turns, and the example needs ${over.example}.`;
}
