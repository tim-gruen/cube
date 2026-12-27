/**
 * Solvers who do exactly what the app says: the pair it names, the turns it
 * shows, at an even speed. A coach must not blame what it taught, so whatever
 * a judge finds in these F2Ls is the judge's mistake, or the advice's.
 * The other way round, `spoil` puts turns for nothing into them: those have to
 * be found. For logic/lookahead/advice.test.ts. DEV ONLY.
 */

import { type Frame, FRAMES, type State, applyMoves, checks, formatAlg, simplify, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { SCRAMBLE_PRESETS, randomState } from "@wodzik/cubecore/solve";
import { optionsAt } from "../logic/example/choice";
import { pairsInOrder } from "../logic/example/solve";
import { waysFor } from "../logic/example/ways";
import { F2L_WAYS } from "../logic/f2lPatterns/cases";
import { goodSolution, solves, withAuf } from "../logic/f2lPatterns/good";
import { piecesOf } from "../logic/f2lPatterns/read";
import { type RawF2l, rowOf } from "../logic/f2lPatterns/rows";
import { readPairs } from "../logic/f2lDrills/read";
import { physicalLetter } from "../logic/insights/held";
import { judgeFree } from "../logic/lookahead/free";
import { judge } from "../logic/lookahead/judge";
import type { PairSlot, TimedMove } from "../logic/lookahead/turns";
import { wayOut } from "../logic/lookahead/wayOut";
import { frameForBottom } from "../logic/trainerCatalog";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { SLOT_SUBGROUP } from "../logic/solveCases";
import { getSubgroupCases } from "../services/algGroupRegistry";
import { goodWay, knownWays } from "../services/f2lPatterns";
import { rng } from "./syntheticHistory";

/**
 *   way      the drill's help, pair for pair (lookahead/wayOut)
 *   good     any open pair, the way recommended for it
 *   listed   any open pair, any way listed as just as fine (f2lPatterns/cases)
 *   sets     any open pair, any algorithm of the app's F2L sets
 *   chosen   any open pair, the algorithm its case has in the app until another one is chosen
 *   example  the example solve (example/solve)
 *   trick    any open pair, through a free slot where the example would
 *   easy     the pair the choice of pairs would have had (example/choice)
 *   rule     the pair the catalogue names (howTo "pair-choice")
 *   back     a pair at the back as soon as both its pieces are on top (howTo NEXT.back)
 *   raise    a piece at the back left brought up first (howTo "hidden-piece")
 */
export const ADVICE = ["way", "good", "listed", "sets", "chosen", "example", "trick", "easy", "rule", "back", "raise"] as const;
export type Advice = (typeof ADVICE)[number];
/** The advice says which pair is next, too. */
export const NAMES_PAIR: ReadonlySet<Advice> = new Set(["way", "example", "easy", "rule", "back"]);

type Pairs = { slot: PairSlot; tokens: string[] }[];
export interface Followed {
  start: State;
  frame: Frame;
  held: Frame;
  /** As held. */
  pairs: Pairs;
}
const AUFS = ["", "U", "U2", "U'"];
const facesOf = (alg: string) => formatAlg(simplify(toFaceTurns(alg.replace(/[()]/g, " ")).moves)).split(" ").filter(Boolean);
/** An algorithm with the turn of the top it needs here; null: not for this position. */
function fitted(v: State, slot: PairSlot, alg: string): string[] | null {
  for (const auf of AUFS) {
    try {
      const tokens = facesOf(withAuf(auf, alg));
      if (solves(v, slot, tokens)) return tokens;
    } catch {
      return null;
    }
  }
  return null;
}
const RAISE: Record<PairSlot, [string, string]> = { FR: ["R", "R'"], FL: ["L'", "L"], BR: ["R'", "R"], BL: ["L", "L'"] };

export function follow(advice: Advice, seed: number): Followed | null {
  const r = rng(seed * 31 + 7);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r.next() * xs.length)];
  const frame = frameForBottom((["U", "D", "F"] as const)[seed % 3]);
  const held = pick(FRAMES.filter((f) => f.face.D === frame.face.D));
  const first = randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random: r.next });
  const start = unreframe(first, frame);
  let v = view(start, held);
  if (checks.solvedPairs(v).length || !checks.crossSolved(v)) return null;
  const letters = (tokens: readonly string[], from: Frame, to: Frame) => tokens.map((t) => Object.keys(to.face).find((f) => to.face[f as "U"] === from.face[t[0] as "U"])! + t.slice(1));
  if (advice === "example") return { start, frame, held, pairs: pairsInOrder(start, held.id)! };
  const pairs: Pairs = [];
  while (!checks.f2lSolved(v)) {
    const open = checks.SLOTS.filter((s) => !checks.pairSolved(v, s));
    let slot = pick(open);
    let tokens: string[] | null = null;
    if (advice === "way") {
      // worked out with the cross frame's letters, shown as held
      const seen = view(unreframe(v, held), frame);
      tokens = letters(wayOut(seen, checks.solvedPairs(seen))!.tokens, frame, held);
      const after = applyMoves(v, tokens.join(" "));
      slot = open.find((s) => checks.pairSolved(after, s))!;
    } else if (advice === "easy") slot = optionsAt(v).sort((a, b) => a.whole - b.whole)[0].slot;
    else if (advice === "rule") {
      const os = optionsAt(v);
      const back = (s: PairSlot) => (s[0] === "B" ? 0 : 1);
      const top = os.filter((o) => o.onTop).sort((a, b) => a.turns - b.turns || back(a.slot) - back(b.slot));
      const at = (s: PairSlot) => piecesOf(v, s);
      slot = (top[0] ?? os.find((o) => os.some((x) => x.slot !== o.slot && [at(x.slot).corner, at(x.slot).edge].includes(o.slot))) ?? os[0]).slot;
    }
    else if (advice === "back") {
      const os = optionsAt(v).sort((a, b) => a.whole - b.whole);
      slot = (os.find((o) => o.onTop && o.slot[0] === "B") ?? os[0]).slot;
    }
    const good = goodSolution(v, slot)!;
    if (advice === "listed" && good.caseId) tokens = fitted(v, slot, pick(F2L_WAYS[slot][good.caseId]));
    if (advice === "sets" && good.caseId) {
      const c = getSubgroupCases("f2l", SLOT_SUBGROUP[slot]).find((x) => x.name === good.caseId);
      const turned = c ? fitted(v, slot, pick(c.algList).alg) : null;
      // (longer ones are not taken for algorithms, and a turn of the top at the end is nobody's)
      while (turned?.at(-1)?.[0] === "U") turned.pop();
      if (turned && turned.length <= 14) tokens = turned;
    }
    if (advice === "chosen" && good.caseId) {
      const c = getSubgroupCases("f2l", SLOT_SUBGROUP[slot]).find((x) => x.name === good.caseId);
      const alg = c && getDefaultVariant(c)?.alg;
      tokens = alg ? fitted(v, slot, alg) : null;
    }
    if (advice === "trick") tokens = waysFor(v, slot).find((w) => w.through)?.tokens ?? null;
    if (advice === "raise") {
      const at = piecesOf(v, slot);
      if ([at.corner, at.edge].includes("BL") && slot !== "BL") {
        const [out, back] = RAISE.BL;
        // the turn of the top that brings the two together
        tokens = AUFS.slice(1)
          .flatMap((u) => AUFS.map((pre) => [...(pre ? [pre] : []), out, u, back]))
          .flatMap((up) => {
            const then = goodSolution(applyMoves(v, up.join(" ")), slot);
            return then ? [facesOf([...up, ...then.tokens].join(" "))] : [];
          })
          .sort((a, b) => a.length - b.length)[0];
      }
    }
    tokens ??= good.tokens;
    pairs.push({ slot, tokens });
    v = applyMoves(v, tokens.join(" "));
  }
  return { start, frame, held, pairs };
}

export type Tempo = "even" | "fast" | "slow end";
/** The turns with their times. `look`: ms before pair k (0 …). */
export function timed({ held, pairs }: Followed, turnMs: number, look: (k: number) => number = () => 0, tempo: Tempo = "even", random: () => number = () => 0.5): TimedMove[] {
  const out: TimedMove[] = [];
  let t = 0;
  pairs.forEach(({ tokens }, k) =>
    tokens.forEach((m, i) => {
      const last3 = tempo === "slow end" && i >= tokens.length - 3;
      if (out.length) t += Math.round(turnMs * (last3 ? 2 : 1) * (0.9 + 0.2 * random())) + (i ? 0 : look(k));
      const f = physicalLetter(held, m);
      if (!m.endsWith("2")) return out.push({ move: f, relativeMs: t });
      out.push({ move: f[0], relativeMs: t });
      t += Math.round(turnMs * 0.35);
      out.push({ move: f[0], relativeMs: t });
    })
  );
  return out;
}

/** What is said against an F2L, by where it is said. Empty: nothing. */
export function criticism(f: Followed, turnMs: number, random: () => number, tempo: Tempo = "even"): string[] {
  const known = knownWays();
  const out = new Set<string>();
  const base = { start: f.start, frame: f.frame, known, gripAt: () => f.held };
  const n = f.pairs.reduce((a, p) => a + p.tokens.length, 0);
  const beat = tempo === "slow end" ? null : judge({ ...base, moves: timed(f, turnMs, undefined, tempo, random), pace: 60_000 / turnMs, usualTurns: n });
  const find = judgeFree({ ...base, moves: timed(f, turnMs, (k) => (k ? 2500 : 0), tempo, random), step: "find" });
  // the page says when: two are in (one of them may have come by itself)
  let v = view(f.start, f.held);
  const inBefore = f.pairs.map((p) => {
    const had = checks.solvedPairs(v).length;
    v = applyMoves(v, p.tokens.join(" "));
    return had;
  });
  const look = inBefore.findIndex((had) => had >= 2);
  const two = judgeFree({ ...base, moves: timed(f, turnMs, (k) => (k === look ? 2500 : 0), tempo, random), step: "two" });
  for (const [name, v] of [["beat", beat], ["find", find], ["two", two]] as const) {
    if (v && !v.passed) out.add(`${name}: ${v.why === "lost" ? v.lost[0].kind : v.why}`);
  }
  const moves = timed(f, turnMs, undefined, tempo, random);
  const raw = (src: "drill" | "solve"): RawF2l => ({ id: "x", at: 0, src, pace: src === "drill" ? 60_000 / turnMs : null, start: f.start, frame: f.frame, moves, crossMs: src === "solve" ? -turnMs : null, rotations: [], grip: () => f.held });
  if (tempo !== "slow end")
    for (const src of ["drill", "solve"] as const) {
      const row = rowOf(raw(src), known);
      if (!row) out.add(`${src}: not read`);
      for (const p of row?.pairs ?? []) {
        if (p.stop && (src === "drill" || turnMs < 400)) out.add(`${src}: came late`);
        if (p.lost) out.add(`${src}: ${p.kinds[0]}`);
        if (p.good !== null && p.good < p.used) out.add(`${src}: a better way`);
        if (p.choice?.passed) out.add(`${src}: an easier pair`);
      }
    }
  for (const p of readPairs(raw("solve"), goodWay, known)) {
    if (p.worth) out.add("fewer turns: a better way");
    if (p.lost.length) out.add("fewer turns: turns for nothing");
  }
  return [...out];
}

const SPOILS = {
  "to-and-fro": () => ["U", "U'"],
  undone: (s: PairSlot) => [RAISE[s][0], "U", RAISE[s][1], RAISE[s][0], "U'", RAISE[s][1]],
} as const;
export type Spoil = keyof typeof SPOILS;
/** The same F2L with turns for nothing in front of pair k. */
export const spoil = (f: Followed, k: number, how: Spoil): Followed => ({ ...f, pairs: f.pairs.map((p, i) => (i === k ? { ...p, tokens: [...SPOILS[how](p.slot), ...p.tokens] } : p)) });
