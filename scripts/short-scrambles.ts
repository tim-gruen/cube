/**
 * Are the short scrambles of the cross trainer (logic/crossTraining/
 * shortScramble) as good as full ones? Plays tries one after the other, each
 * scrambled from where the last one ended, and compares with random states:
 * which crosses come up, how easy the first and second pair are, how much of a
 * solution is the scramble taken back, and how long making one takes.
 *
 *   bun scripts/short-scrambles.ts [tries]
 */
import { type State, applyMoves, checks, frameFor, reframe, statesEqual, view, formatMove, invertMove } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS, type F2LSlot } from "@wodzik/cubecore/cfop";
import { randomState, stageScramble, stageSolver } from "@wodzik/cubecore/solve";
import { crossKey, readCross } from "../src/logic/crossCoach/crossModel";
import { pickMixedLevel } from "../src/logic/crossTraining/mixed";
import { crossTable, joined, shortScramble } from "../src/logic/crossTraining/shortScramble";

const N = Number(process.argv[2] ?? 2000);
const D = frameFor("D");
const cross = stageSolver(CFOP_TRAINERS.cross() as never);
const SLOTS: F2LSlot[] = ["FR", "FL", "BR", "BL"];
const xcross = SLOTS.map((s) => stageSolver(CFOP_TRAINERS.xcross(s) as never));
const share = (xs: readonly number[]) => {
  const out: Record<number, number> = {};
  for (const x of xs) out[x] = (out[x] ?? 0) + 1;
  return Object.entries(out).map(([k, n]) => `${k}: ${((n / xs.length) * 100).toFixed(1)}%`).join("  ");
};
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const t0 = performance.now();
const { byLength, distance } = crossTable();
console.log(`table ${(performance.now() - t0).toFixed(0)} ms`, byLength.map((x) => x.length).join(" "));

// ─── truly random cubes ───
{
  const j = { all: [] as number[], pairs: [] as number[], others: [] as number[] };
  for (let i = 0; i < 200_000; i++) {
    const x = joined(randomState());
    j.all.push(x.all);
    j.pairs.push(x.pairs);
    j.others.push(x.all - x.pairs);
  }
  console.log("random cubes, joined   ", share(j.all), "\n  of these F2L pairs     ", share(j.pairs), "\n  others                 ", share(j.others));
}

/** Everything but the cross edges: how far the nearest pair is from the solved cross, over the four slots. */
const nearest = (s: State) => Math.min(...xcross.map((x) => x.distance(s)));
const PAIRS = [["FR", "FL"], ["FR", "BR"], ["FL", "BL"], ["BR", "BL"], ["FR", "BL"], ["FL", "BR"]] as const;
const nearestTwo = (s: State) => Math.min(...PAIRS.map(([a, b]) => stageSolver(CFOP_TRAINERS.xxcross(a, b) as never).distance(s)));
/** One try as someone would do it: a shortest cross, then so many of the nearest pairs. */
function play(s: State, pairs: number): State {
  const ways = cross.solve(s, { all: true, limit: 50 });
  s = applyMoves(s, ways[Math.floor(Math.random() * ways.length)] ?? []);
  for (let k = 0; k < pairs; k++) {
    const done = checks.solvedPairs(view(s, D));
    if (done.length > k) continue;
    const ways = SLOTS.filter((x) => !done.includes(x)).map((slot) => (done.length ? stageSolver(CFOP_TRAINERS.xxcross(done[0] as F2LSlot, slot) as never) : xcross[SLOTS.indexOf(slot)]).solve(s)[0] ?? []);
    s = applyMoves(s, ways.sort((a, b) => a.length - b.length)[0]);
  }
  return s;
}

for (const { name, pairs, n } of [
  { name: "cross", pairs: 0, n: N },
  { name: "cross + first pair", pairs: 1, n: Math.ceil(N / 2) },
  { name: "cross + two pairs", pairs: 2, n: Math.ceil(N / 8) },
]) {
  if (process.argv[3] && Number(process.argv[3]) !== pairs) continue;
  console.log(`\n=== ${name}, ${n} tries`);
  let at = randomState();
  const turns: number[] = [];
  const quarters: number[] = [];
  const ms: number[] = [];
  const j: number[] = [];
  const all: number[] = [];
  const near2: number[] = [];
  const near2Random: number[] = [];
  const near: number[] = [];
  const nearRandom: number[] = [];
  const seen = new Set<string>();
  const faces: Record<string, number> = {};
  const starts: Record<string, number> = {};
  let none = 0;
  const noneAt: number[] = [];
  const undo = { short: [0, 0, 0], long: [0, 0, 0] };
  const run: number[] = [];
  const runLong: number[] = [];
  for (let i = 0; i < n; i++) {
    const length = pickMixedLevel("cross")!;
    const t = performance.now();
    const r = shortScramble(at, D, length, { pairs: pairs as 0 | 1 | 2 });
    ms.push(performance.now() - t);
    if (!r.moves) {
      none++;
      noneAt.push(length);
      at = play(r.state, pairs);
      continue;
    }
    if (!statesEqual(applyMoves(at, r.moves), r.state) || distance[crossKey(readCross(r.state)!)] !== length) throw new Error("wrong case");
    turns.push(r.moves.length);
    quarters.push(r.moves.reduce((q, m) => q + (m.amount === 2 ? 2 : 1), 0));
    seen.add(r.moves.map(formatMove).join(" "));
    for (const m of r.moves) faces[m.family] = (faces[m.family] ?? 0) + 1;
    const opening = r.moves.slice(0, 2).map(formatMove).join(" ");
    starts[opening] = (starts[opening] ?? 0) + 1;
    const x = joined(r.state);
    j.push(x.pairs);
    all.push(x.all);
    if (pairs || i % 10 === 0) {
      near.push(nearest(r.state) - length);
      // a random cube with the same cross
      nearRandom.push(nearest(stageLike(r.state)) - length);
    }
    if (pairs === 2 && i < 400) {
      near2.push(nearestTwo(r.state) - length);
      near2Random.push(nearestTwo(stageLike(r.state)) - length);
    }
    // How many of the shortest ways begin by taking the scramble back; and the longest run of it anywhere in one.
    const look = (moves: typeof r.moves, state: State, into: number[], runs: number[]) => {
      const back = moves.map(invertMove).reverse().map(formatMove);
      const ways = cross.solve(state, { all: true }).map((w) => w.map(formatMove));
      if (ways.some((w) => w[0] === back[0])) into[0]++;
      if (ways.some((w) => w[0] === back[0] && w[1] === back[1])) into[1]++;
      if (ways.some((w) => w[0] === back[0] && w[1] === back[1] && w[2] === back[2])) into[2]++;
      let longest = 0;
      for (const b of [back, moves.map(formatMove)]) for (const w of ways) longest = Math.max(longest, common(w, b));
      runs.push(longest);
    };
    if (i < 500) {
      look(r.moves, r.state, undo.short, run);
      const long = stageScramble({ stage: CFOP_TRAINERS.cross(), length, from: at })!;
      look(long.moves, long.state, undo.long, runLong);
    }
    at = play(r.state, pairs);
  }
  ms.sort((a, b) => a - b);
  console.log("turns              ", share(turns), " quarter turns on average", mean(quarters).toFixed(1), " full scramble needed", none, none ? `(crosses of ${share(noneAt)})` : "");
  console.log("ms                 ", "median", ms[ms.length >> 1].toFixed(1), "95 %", ms[Math.floor(ms.length * 0.95)].toFixed(1), "worst", ms.at(-1)!.toFixed(1));
  console.log("different          ", seen.size, "of", turns.length, " most common first two turns", Math.max(...Object.values(starts)), " faces", JSON.stringify(faces));
  console.log("joined             ", share(all), " mean", mean(all).toFixed(2));
  console.log("joined F2L pairs   ", share(j));
  console.log("first pair: turns more than the cross alone\n  short            ", share(near), " mean", mean(near).toFixed(2), "\n  random           ", share(nearRandom), " mean", mean(nearRandom).toFixed(2));
  if (near2.length) console.log("two pairs: turns more than the cross alone\n  short            ", share(near2), " mean", mean(near2).toFixed(2), "\n  random           ", share(near2Random), " mean", mean(near2Random).toFixed(2));
  const of = Math.min(500, n);
  console.log(`some shortest way starts by taking back 1, 2, 3 turns\n  short            `, undo.short.map((x) => `${((x / of) * 100).toFixed(1)}%`).join(" "), " longest stretch in common", share(run), "\n  20 turns         ", undo.long.map((x) => `${((x / of) * 100).toFixed(1)}%`).join(" "), " longest stretch in common", share(runLong));
}

/** The longest stretch two sequences share. */
function common(w: readonly string[], b: readonly string[]): number {
  let longest = 0;
  for (let i = 0; i < w.length; i++) for (let k = 0; k < b.length; k++) for (let l = 0; i + l < w.length && w[i + l] === b[k + l]; l++) longest = Math.max(longest, l + 1);
  return longest;
}

/** A random cube with exactly this cross. */
function stageLike(s: State): State {
  const c = readCross(reframe(s, D))!;
  return randomState({ place: { pieces: c.map((v, i) => [{ kind: "edge", id: 4 + i }, v] as const) as never } });
}
