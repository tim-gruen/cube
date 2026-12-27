/**
 * What makes a cross of 6 to 8 turns hard, counted: the numbers of
 * docs/coach/17-cross-theory.md. Every cross there is where a table is enough,
 * a sample where whole solutions are looked at. Nothing here is used by the app.
 *
 *   bun scripts/cross-theory.ts [sample = 1500] [seed = 1]
 */

import { type CrossState, B, D, EDGES, F, L, R, U, bottomOffset, crossKey, faceOf, isHalf, isOpposite, turn } from "../src/logic/crossCoach/crossModel";
import { distinctSolutions, isTidy } from "../src/logic/crossCoach/candidates";
import { NOTICEABLE, Y_TURNS, afterRotation, effortOf } from "../src/logic/crossCoach/effort";
import { crossTable } from "../src/logic/crossTraining/shortScramble";
import { rng } from "../src/testing/syntheticHistory";

const SAMPLE = Number(process.argv[2] ?? 1500);
const random = rng(Number(process.argv[3] ?? 1)).next;
const { distance, byLength } = crossTable();
const all = byLength.flat();
const LENGTHS = [4, 5, 6, 7, 8] as const;
const dist = (s: CrossState) => distance[crossKey(s)];
const pct = (n: number, of: number) => `${((100 * n) / of).toFixed(1)} %`;
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const h = (t: string) => console.log(`\n## ${t}`);

// ─── what the eye can see of one edge ───

/** Side turns this edge needs by itself: in already 0, a turn away 1, lying wrong 2 (its colour on the side, on top or at the bottom). */
const need = (v: number) => {
  const p = v >> 1;
  if (p >= 8) return 1;
  return p >= 4 ? (v % 2 ? 2 : 0) : v % 2 ? 2 : 1;
};
const needs = (s: CrossState) => s.reduce((a, v) => a + need(v), 0);
const wrong = (s: CrossState) => s.filter((v) => need(v) === 2).length;
const seated = (s: CrossState) => s.filter((v) => need(v) === 0).length;

/** Fewest turns when some turns are not allowed (`ok`, from the position before to the one after). −1: no way at all. */
function lengths(ok: (from: CrossState, m: number, to: CrossState) => boolean): Int8Array {
  const out = new Int8Array(24 ** 4).fill(-1);
  let layer: CrossState[] = [byLength[0][0]];
  out[crossKey(layer[0])] = 0;
  for (let d = 1; layer.length; d++) {
    const next: CrossState[] = [];
    for (const to of layer)
      for (let m = 0; m < 18; m++) {
        const from = turn(to, faceOf(m) * 3 + (2 - (m % 3)));
        const key = crossKey(from);
        if (out[key] >= 0 || !ok(from, m, to)) continue;
        out[key] = d;
        next.push(from);
      }
    layer = next;
  }
  return out;
}

h("1 What the four edges look like, by shortest length (every cross)");
for (const n of LENGTHS) {
  const g = byLength[n];
  const by = (f: (s: CrossState) => number, k: number) => pct(g.filter((s) => f(s) === k).length, g.length);
  console.log(`${n}: ${g.length} | lying wrong 0..4: ${[0, 1, 2, 3, 4].map((k) => by(wrong, k)).join(", ")} | seated 0..3: ${[0, 1, 2, 3].map((k) => by(seated, k)).join(", ")} | side turns needed one by one: ${mean(g.map(needs)).toFixed(2)}`);
}
h("2 Shortest length by how many lie wrong / by the sum of side turns");
for (let k = 0; k <= 4; k++) { const g = all.filter((s) => wrong(s) === k); console.log(`${k} wrong: ${pct(g.length, all.length)} of crosses, mean length ${mean(g.map(dist)).toFixed(2)}, 7+ in ${pct(g.filter((s) => dist(s) > 6).length, g.length)}`); }
for (let k = 0; k <= 8; k++) { const g = all.filter((s) => needs(s) === k); console.log(`need ${k}: ${pct(g.length, all.length)}, mean ${mean(g.map(dist)).toFixed(2)}`); }

h("3 First turns: how many of 18 bring the cross closer (every cross)");
for (const n of LENGTHS) {
  const g = byLength[n];
  const right = g.map((s) => Array.from({ length: 18 }, (_, m) => m).filter((m) => dist(turn(s, m)) < n));
  const share = (f: (m: number) => boolean) => pct(right.filter((r) => r.some(f)).length, g.length);
  console.log(`${n}: right ${mean(right.map((r) => r.length)).toFixed(2)} of 18; only one ${pct(right.filter((r) => r.length === 1).length, g.length)} | a right one is: a side ${share((m) => faceOf(m) !== U && faceOf(m) !== D)}, a side quarter ${share((m) => faceOf(m) !== U && faceOf(m) !== D && !isHalf(m))}, U ${share((m) => faceOf(m) === U)}, D ${share((m) => faceOf(m) === D)}`);
}

h("4 Rules for the first turn: how often the turn they name is right (ties: average over them)");
const linePairs = (s: CrossState) => { let n = 0; for (const a of EDGES) for (const b of EDGES) if (a < b) { const [x, y] = [bottomOffset(s, a), bottomOffset(s, b)]; if (x !== null && x === y) n++; } return n; };
const clash = (s: CrossState) => { let n = 0; for (const a of EDGES) for (const b of EDGES) if (a < b) { const [x, y] = [bottomOffset(s, a), bottomOffset(s, b)]; if (x !== null && y !== null && x !== y) n++; } return n; };
type Rule = (from: CrossState, m: number, to: CrossState) => number;
const side = (m: number) => faceOf(m) !== U && faceOf(m) !== D;
const helped = (from: CrossState, to: CrossState) => EDGES.filter((e) => need(to[e]) < need(from[e])).length;
const hurt = (from: CrossState, to: CrossState) => EDGES.filter((e) => need(to[e]) > need(from[e])).length;
const rules: Record<string, Rule> = {
  "any turn": () => 0,
  "any side turn that helps one": (f, m, t) => (side(m) && helped(f, t) ? 1 : 0),
  "puts one in": (f, _m, t) => (seated(t) > seated(f) ? 1 : 0),
  "helps most edges": (f, _m, t) => helped(f, t),
  "most helped less hurt": (f, _m, t) => needs(f) - needs(t),
  "a wrong one gets right, none hurt": (f, _m, t) => (wrong(t) < wrong(f) && !hurt(f, t) ? 1 : 0),
  "sum, then fits those in": (f, _m, t) => 10 * (needs(f) - needs(t)) + 3 * (linePairs(t) - linePairs(f)) - 3 * (clash(t) - clash(f)),
};
for (const [name, rule] of Object.entries(rules))
  console.log(name.padEnd(36), [5, 6, 7].map((n) => {
    const g = byLength[n];
    let hit = 0;
    for (const s of g) {
      let best = -Infinity; let ties = 0; let good = 0;
      for (let m = 0; m < 18; m++) {
        const t = turn(s, m);
        if (crossKey(t) === crossKey(s)) continue;
        const v = rule(s, m, t);
        if (v > best) [best, ties, good] = [v, 0, 0];
        if (v === best) { ties++; if (dist(t) < n) good++; }
      }
      hit += good / ties;
    }
    return `${n}: ${pct(hit, g.length)}`;
  }).join("  "));

h("5 What each idea saves: the shortest way without it (every cross)");
const inWrongPlace = (from: CrossState, m: number, to: CrossState) => faceOf(m) !== D && EDGES.some((e) => bottomOffset(from, e) !== bottomOffset(to, e) && bottomOffset(to, e) !== null && bottomOffset(to, e) !== 0);
const allMatched = (s: CrossState) => new Set(EDGES.map((e) => bottomOffset(s, e)).filter((x) => x !== null)).size <= 1;
const without: Record<string, (from: CrossState, m: number, to: CrossState) => boolean> = {
  "one turn helps two edges": (f, _m, t) => helped(f, t) < 2,
  "  … one goes in, a wrong one comes along": (f, _m, t) => !(helped(f, t) >= 2 && seated(t) > seated(f)),
  "  … two wrong ones get ready": (f, _m, t) => !(helped(f, t) >= 2 && seated(t) <= seated(f)),
  "edges only at their own centre": (f, m, t) => !inWrongPlace(f, m, t),
  "D only as the last turn": (f, m, t) => faceOf(m) !== D || dist(t) === 0,
  "no D at all": (_f, m) => faceOf(m) !== D,
  "no U at all": (_f, m) => faceOf(m) !== U,
  "never move an edge that is in": (f, m, t) => faceOf(m) === D || !EDGES.some((e) => need(f[e]) === 0 && need(t[e]) > 0),
  "in, but not matching the others": (f, _m, t) => allMatched(t) || !allMatched(f),
  "never a turn that gains nothing (but D)": (f, m, t) => faceOf(m) === D || needs(t) < needs(f),
  "never make another edge worse": (f, _m, t) => !hurt(f, t),
};
for (const [name, ok] of Object.entries(without)) {
  const l = lengths(ok);
  console.log(name.padEnd(44), [5, 6, 7, 8].map((n) => {
    const v = byLength[n].map((s) => l[crossKey(s)]);
    const can = v.filter((x) => x >= 0);
    return `${n}: +${(mean(can) - n).toFixed(2)}, needed in ${pct(v.filter((x) => x !== n).length, v.length)}${can.length < v.length ? ` (${pct(v.length - can.length, v.length)} impossible)` : ""}`;
  }).join(" | "));
}

h("5b The same, one idea after the other: what somebody knows, and how much longer it is than the shortest way");
/** A middle edge goes in and a wrong one on the same side comes along to the middle. */
const follows = (f: CrossState, t: CrossState) => seated(t) > seated(f) && helped(f, t) >= 2;
/** Two wrong ones on one side: a quarter turn makes both ready. */
const bothReady = (f: CrossState, t: CrossState) => helped(f, t) >= 2 && seated(t) <= seated(f);
/** Bottom turns: at the end only, unless allowed. */
const dEnd = (m: number, t: CrossState) => faceOf(m) !== D || dist(t) === 0;
const stages: [string, (f: CrossState, m: number, t: CrossState) => boolean][] = [
  ["own centres, one job a turn", (f, m, t) => !inWrongPlace(f, m, t) && helped(f, t) < 2],
  ["+ fit to each other, D last", (f, m, t) => dEnd(m, t) && helped(f, t) < 2],
  ["+ D whenever", (f, _m, t) => helped(f, t) < 2],
  ["+ one in, one along", (f, _m, t) => helped(f, t) < 2 || follows(f, t)],
  ["+ two wrong ones ready at once (= all)", () => true],
  ["other order: own centres + along", (f, m, t) => !inWrongPlace(f, m, t) && (helped(f, t) < 2 || follows(f, t))],
  ["D last + along", (f, m, t) => dEnd(m, t) && (helped(f, t) < 2 || follows(f, t))],
  ["D last + along + both ready", (_f, m, t) => dEnd(m, t)],
];
for (const [name, ok] of stages) {
  const l = lengths(ok);
  console.log(name.padEnd(42), [5, 6, 7].map((n) => { const v = byLength[n].map((s) => l[crossKey(s)]).filter((x) => x >= 0); return `${n}: +${(mean(v) - n).toFixed(2)}, shortest ${pct(v.filter((x) => x === n).length, byLength[n].length)}, +2 or more ${pct(byLength[n].length - v.filter((x) => x < n + 2).length, byLength[n].length)}`; }).join(" | "));
}

// ─── people who plan in pieces ───

h("6 Planning in pieces, each piece as short as can be (chance among equals), the last D counted");
const matchedSets = (s: CrossState) => Math.max(...[0, 1, 2, 3].map((o) => EDGES.filter((e) => bottomOffset(s, e) === o).length));
function inPieces(start: CrossState, plan: readonly number[]): number {
  let at = start;
  let turns = 0;
  for (const goal of plan) {
    if (goal === 4) return turns + dist(at);
    if (matchedSets(at) >= goal) continue;
    let layer = new Map([[crossKey(at), at]]);
    const seen = new Set(layer.keys());
    for (;;) {
      const next = new Map<number, CrossState>();
      for (const s of layer.values()) for (let m = 0; m < 18; m++) { const t = turn(s, m); const k = crossKey(t); if (!seen.has(k)) { seen.add(k); next.set(k, t); } }
      turns++;
      const ends = [...next.values()].filter((s) => matchedSets(s) >= goal);
      if (ends.length) { at = ends[Math.floor(random() * ends.length)]; break; }
      layer = next;
    }
  }
  return turns;
}
const pick = (n: number, count: number) => Array.from({ length: Math.min(count, byLength[n].length) }, () => byLength[n][Math.floor(random() * byLength[n].length)]);
for (const n of [5, 6, 7]) {
  const g = pick(n, 500);
  const say = (plan: number[]) => { const v = g.map((s) => inPieces(s, plan) - n); return `+${mean(v).toFixed(2)}, shortest ${pct(v.filter((x) => x === 0).length, v.length)}, +2 or more ${pct(v.filter((x) => x > 1).length, v.length)}`; };
  console.log(`${n}: one by one ${say([1, 2, 3, 4])} | two, then two ${say([2, 4])} | three, then one ${say([3, 4])} | one, then the rest at once ${say([1, 4])}`);
}

// ─── whole solutions ───

h(`7 Whole solutions: shortest ones and the one the coach recommends (${SAMPLE} crosses a length)`);
function waysOf(s: CrossState, slack: number): number[][] {
  const out: number[][] = [];
  const go = (at: CrossState, left: number, moves: number[]) => {
    const d = dist(at);
    if (d === 0 && moves.length && left === 0) out.push(moves);
    if (d > left || left === 0 || (d === 0 && moves.length)) return;
    for (let m = 0; m < 18; m++) {
      const t = turn(at, m);
      if (crossKey(t) === crossKey(at)) continue;
      const next = [...moves, m];
      if (isTidy(next.slice(-2))) go(t, left - 1, next);
    }
  };
  const n = dist(s);
  for (let k = 0; k <= slack; k++) go(s, n + k, []);
  return out;
}
interface Way { moves: number[]; turned: number[]; effort: number; rotated: boolean; held: number }
function best(ways: readonly number[][]): Way {
  let w: Way | null = null;
  for (const moves of ways) {
    const held = effortOf(moves).effort;
    if (!w || held < w.effort) w = { moves, turned: moves, effort: held, rotated: false, held };
  }
  const front = w!;
  let other = front;
  for (const moves of ways) for (const y of Y_TURNS) { const turned = afterRotation(moves, y); const effort = effortOf(turned).effort; if (effort < other.effort) other = { moves, turned, effort, rotated: true, held: front.effort }; }
  return other.effort <= front.effort - NOTICEABLE ? other : front;
}
const uses = (w: readonly number[], f: number) => w.some((m) => faceOf(m) === f);
function look(s: CrossState, moves: readonly number[]) {
  const states = [s];
  for (const m of moves) states.push(turn(states.at(-1)!, m));
  const ds = moves.flatMap((m, i) => (faceOf(m) === D ? [i] : []));
  return {
    along: moves.some((_, i) => follows(states[i], states[i + 1])),
    both: moves.some((_, i) => bothReady(states[i], states[i + 1])),
    dStart: ds.includes(0), dEnd: ds.includes(moves.length - 1), dMid: ds.some((i) => i > 0 && i < moves.length - 1), noD: !ds.length,
    u: uses(moves, U),
    together: moves.some((m, i) => i > 0 && isOpposite(moves[i - 1], m) && side(m) && seated(states[i + 1]) >= seated(states[i - 1]) + 2),
    out: moves.some((m, i) => faceOf(m) !== D && EDGES.some((e) => need(states[i][e]) === 0 && need(states[i + 1][e]) > 0)),
    firstWrong: ((i) => i >= 0 && wrong(states[i + 1]) < wrong(states[i]))(moves.findIndex(side)),
  };
}
const keys = ["along", "both", "dStart", "dMid", "dEnd", "noD", "u", "together", "out", "firstWrong"] as const;
for (const n of LENGTHS.slice(1)) {
  const g = n === 8 ? byLength[8] : pick(n, SAMPLE);
  const some = Object.fromEntries(keys.map((k) => [k, 0])) as Record<string, number>;
  const each = { ...some };
  const coach = { ...some };
  let over = 0, rotated = 0, b = 0, alongOrBoth = 0, any2 = 0; const e: number[] = [], eShort: number[] = [], eFront: number[] = [], count: number[] = [];
  for (const s of g) {
    const ways = waysOf(s, 1);
    const groups = await distinctSolutions(s, ways);
    const flat = groups.flat();
    const short = flat.filter((w) => w.length === n);
    const looked = short.map((w) => look(s, w));
    for (const k of keys) { if (looked.some((x) => x[k])) some[k]++; if (looked.every((x) => x[k])) each[k]++; }
    const wShort = best(short);
    const wAll = best(flat);
    const w = wShort.effort - wAll.effort < NOTICEABLE ? wShort : wAll;
    const l = look(s, w.moves);
    for (const k of keys) if (l[k]) coach[k]++;
    if (l.along || l.both) alongOrBoth++;
    if (l.along || l.both || l.dMid || l.dStart) any2++;
    over += w.moves.length - n; if (w.rotated) rotated++; if (uses(w.turned, B)) b++;
    e.push(w.effort); eShort.push(wShort.effort); eFront.push(w.held); count.push(groups.filter((x) => x[0].length === n).length);
  }
  const N = g.length;
  count.sort((x, y) => x - y);
  console.log(`\n${n} turns (${N}): ideas of the shortest length, median ${count[N >> 1]}; coach's is longer in ${pct(over, N)}, with another front ${pct(rotated, N)}, uses B ${pct(b, N)}; ease ${mean(e).toFixed(2)} (shortest only ${mean(eShort).toFixed(2)}, front not chosen ${mean(eFront).toFixed(2)})`);
  for (const k of keys) console.log(`  ${k.padEnd(11)} in some shortest ${pct(some[k], N).padStart(7)}  in all of them ${pct(each[k], N).padStart(7)}  in the coach's ${pct(coach[k], N).padStart(7)}`);
  console.log(`  coach's has along or both ${pct(alongOrBoth, N)}; or a D before the end ${pct(any2, N)}`);
}
