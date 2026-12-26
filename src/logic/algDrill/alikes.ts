/**
 * Last-layer cases that are taken for one another, practised mixed: doing one
 * twenty times in a row never asks which it is.
 *
 * Which ones: those the user has mixed up in solves (the coach's rows know
 * whose algorithm was started) or in this exercise; then the sets with a case
 * they are slow to see; else the sets everybody mixes up. The OLLs of the
 * default list are the mirror images.
 *
 * Pure.
 */

import { type Frame, type Move, type MoveFamily, type State, applyMoves, checks, formatMove, invert, invertMove, parseAlg, solvedState, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { OLL_CASES, PLL_CASES, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import type { LastLayerCase } from "./lastTurn";

export type LastLayer = "oll" | "pll";

/** The PLLs that differ by their side only. */
const PLL_SETS: readonly (readonly string[])[] = [
  ["Ja", "Jb"],
  ["Ra", "Rb"],
  ["Ga", "Gb", "Gc", "Gd"],
  ["Aa", "Ab"],
  ["Ua", "Ub"],
  ["Na", "Nb"],
];

const MIRROR: Partial<Record<MoveFamily, MoveFamily>> = { R: "L", L: "R" };
/** The algorithm done in a mirror: left for right, and every turn the other way. */
const mirrored = (moves: readonly Move[]): string => moves.map((m) => formatMove(invertMove({ ...m, family: MIRROR[m.family] ?? m.family }))).join(" ");

const stateOf = (moves: readonly Move[] | string): State => applyMoves(solvedState(), invert(typeof moves === "string" ? parseAlg(moves) : moves));

let ollSets: string[][] | null = null;
/** OLLs that are each other's mirror image. */
function mirroredOlls(): string[][] {
  if (ollSets) return ollSets;
  const done = new Set<string>();
  ollSets = [];
  for (const c of OLL_CASES) {
    if (done.has(c.id)) continue;
    done.add(c.id);
    const other = recognizeOll(stateOf(mirrored(toFaceTurns(c.alg).moves)))?.id;
    if (!other || done.has(other)) continue;
    done.add(other);
    ollSets.push([c.id, other]);
  }
  return ollSets;
}
export const defaultSets = (kind: LastLayer): readonly (readonly string[])[] => (kind === "pll" ? PLL_SETS : mirroredOlls());

/** What is known of the user, newest last. */
export interface AlikeData {
  /** `was` came up, the algorithm of `did` was started. */
  mixedUp: readonly { was: string; did: string }[];
  /** How long each case is looked at, ms (a median), of cases seen often enough. */
  looks: ReadonlyMap<string, number>;
}

export interface AlikeSet {
  names: string[];
  why:
    | { by: "mixed-up"; times: number }
    /** Its slowest case is looked at `ms`, against `usual`. */
    | { by: "slow"; name: string; ms: number; usual: number }
    | { by: "usual" };
}

/** Taken for one another this often: more than a slip of the eye. */
const MIN_MIXED = 2;
/** Slow to see: this many times the usual look. */
const SLOW_TIMES = 1.25;

const key = (names: readonly string[]) => [...names].sort().join("|");

/** The sets to practise, the most needed first. Every default set is in it; at least one is there without any data. */
export function alikeSets(kind: LastLayer, { mixedUp, looks }: AlikeData): AlikeSet[] {
  const defaults = defaultSets(kind);
  const known = new Set((kind === "pll" ? PLL_CASES : OLL_CASES).map((c) => c.id));
  const setOf = (a: string, b: string) => defaults.find((s) => s.includes(a) && s.includes(b)) ?? [a, b].sort();
  const mixed = new Map<string, { names: readonly string[]; times: number }>();
  for (const { was, did } of mixedUp) {
    if (was === did || !known.has(was) || !known.has(did)) continue;
    const names = setOf(was, did);
    const m = mixed.get(key(names)) ?? { names, times: 0 };
    m.times++;
    mixed.set(key(names), m);
  }
  const out: AlikeSet[] = [...mixed.values()]
    .filter((m) => m.times >= MIN_MIXED)
    .sort((a, b) => b.times - a.times)
    .map((m) => ({ names: [...m.names], why: { by: "mixed-up", times: m.times } }));
  const rest = defaults.filter((s) => !out.some((o) => key(o.names) === key(s)));
  const all = [...looks.values()].sort((a, b) => a - b);
  const usual = all[all.length >> 1] ?? 0;
  const slow = rest
    .flatMap((names) => {
      const worst = names.flatMap((name) => (looks.has(name) ? [{ name, ms: looks.get(name)! }] : [])).sort((a, b) => b.ms - a.ms)[0];
      return worst && all.length >= 5 && worst.ms > usual * SLOW_TIMES ? [{ names, worst }] : [];
    })
    .sort((a, b) => b.worst.ms - a.worst.ms);
  out.push(...slow.map(({ names, worst }) => ({ names: [...names], why: { by: "slow" as const, ...worst, usual } })));
  out.push(...rest.filter((s) => !slow.some((x) => x.names === s)).map((s) => ({ names: [...s], why: { by: "usual" as const } })));
  return out;
}

/** One of the cases, from a random side; for an OLL with any PLL under it, as in a solve. */
export function alikeCase(kind: LastLayer, names: readonly string[], frame: Frame, random: () => number = Math.random): LastLayerCase {
  const pick = <X>(xs: readonly X[]) => xs[Math.floor(random() * xs.length)];
  const auf = () => pick(["", "U", "U2", "U'"]);
  const cases = kind === "oll" ? OLL_CASES : PLL_CASES;
  const name = pick(names);
  const kase = cases.find((c) => c.id === name) ?? cases[0];
  const way = `${auf()} ${kase.alg} ${auf()} ${kind === "oll" ? `${pick(PLL_CASES).alg} ${auf()}` : ""}`;
  return { name: kase.id, state: unreframe(stateOf(toFaceTurns(way).moves), frame) };
}

/** The case these turns are the algorithm of (as the cube reports them, held in `frame`); null: of none. */
export function algorithmDone(kind: LastLayer, moves: readonly string[], frame: Frame): string | null {
  if (!moves.length) return null;
  try {
    const s = view(stateOf(moves.join(" ")), frame);
    if (!checks.f2lSolved(s)) return null;
    return (kind === "oll" ? recognizeOll(s) : recognizePll(s))?.id ?? null;
  } catch {
    return null; // no case that is known
  }
}
