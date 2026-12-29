/**
 * How to write an algorithm somebody uses: as they hold it.
 *
 * The same turns can be written in many ways (f R f' or B U B', R' or a turn
 * of the cube and F'). If the set has them, its writing that is nearest to how
 * the cube was held is taken. Only if they were held the same other way again
 * and again, and that is clearly another one, it is written the solver's way.
 *
 * Looked at are the first LOOKED clean times, not all: the text then stays the
 * same however many solves follow, on every computer.
 *
 * Pure.
 */

import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { toFaceTurns } from "@wodzik/cubecore/core";
import { algEffort } from "../crossCoach/algEffort";
import { tokensOf } from "../algDrill/turns";
import type { AlgKind, AlgUse } from "./read";
import { trimHeld } from "./read";
import { keyOfAlg } from "./turns";

export interface Listed {
  id: string;
  alg: string;
}
export interface Writing {
  alg: string;
  /** The variant in the set; absent: it is not there written like this. */
  listed?: string;
}

const LOOKED = 10;
/** So often held the same way before it is written like that beside one the set has. */
const OWN = 3;
/** So many letters have to differ. */
const OTHER = 3;

const read = new Map<string, string[]>();
function letters(alg: string): string[] {
  let out = read.get(alg);
  if (!out) read.set(alg, (out = trimHeld(tokensOf(alg).map((t) => t.replace("2'", "2")))));
  return out;
}

/** Letters to change, add or leave out to make one from the other. */
export function distance(a: readonly string[], b: readonly string[]): number {
  let row = b.map((_, i) => i + 1);
  row.unshift(0);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, j) => next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (x === y ? 0 : 1))));
    row = next;
  });
  return row[b.length];
}

const TURNS_OF_THE_CUBE = ["x", "x'", "x2", "y", "y'", "y2", "z", "z'", "z2"];
/** With the turn of the whole cube that ends it as it began, as the built-in ones have it. */
export function closed(alg: string): string {
  const home = toFaceTurns("").frame.id;
  const ends = (text: string) => toFaceTurns(text).frame.id === home;
  if (ends(alg)) return alg;
  for (const a of TURNS_OF_THE_CUBE) if (ends(`${alg} ${a}`)) return `${alg} ${a}`;
  for (const a of TURNS_OF_THE_CUBE) for (const b of TURNS_OF_THE_CUBE) if (ends(`${alg} ${a} ${b}`)) return `${alg} ${a} ${b}`;
  return alg;
}

/** The text most of them have; the one that is easier to turn if as many do (the gyroscope may be a turn late: F' y for y R'). */
function mostHeld(texts: readonly string[]): { text: string; n: number } | null {
  const by = new Map<string, number>();
  for (const t of texts) by.set(t, (by.get(t) ?? 0) + 1);
  const [best] = [...by].sort((a, b) => b[1] - a[1] || algEffort(a[0]) - algEffort(b[0]) || (a[0] < b[0] ? -1 : 1));
  return best ? { text: best[0], n: best[1] } : null;
}

const Y: Record<string, string> = { F: "R", R: "B", B: "L", L: "F", U: "U", D: "D" };
/** Without a gyroscope: from the side the turns are easiest from. */
function easiest(key: string): string {
  const out = [key];
  for (let i = 0; i < 3; i++) out.push(out[i].replace(/[A-Z]/g, (c) => Y[c]));
  return out.map((alg) => ({ alg, cost: algEffort(alg) })).sort((a, b) => a.cost - b.cost || (a.alg < b.alg ? -1 : 1))[0].alg;
}

/** `uses`: oldest first, all with these turns. `same`: what the set has with these turns. Null: it cannot be written. */
export function writingOf(key: string, uses: readonly AlgUse[], same: readonly Listed[], kind: AlgKind, slot?: F2LSlot): Writing | null {
  const held = uses
    .filter((u) => u.held && !u.slip)
    .slice(0, LOOKED)
    .map((u) => u.held!)
    .filter((t) => keyOfAlg(t, slot) === key);
  const own = mostHeld(held);
  if (same.length) {
    const away = same.map((l) => held.reduce((n, t) => n + distance(letters(t), letters(l.alg)), 0));
    const near = same[away.indexOf(Math.min(...away))];
    const another = own && own.n >= OWN && same.every((l) => distance(letters(own.text), letters(l.alg)) >= OTHER);
    if (!another) return { alg: near.alg, listed: near.id };
  }
  if (own) return { alg: closed(own.text) };
  if (kind === "oll" || kind === "pll") return { alg: easiest(key) };
  const any = uses.find((u) => u.held && keyOfAlg(u.held, slot) === key)?.held;
  return any ? { alg: closed(any) } : null;
}
