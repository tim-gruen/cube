/**
 * Which rules a person can use while planning find ways that turn easily, and
 * how far one can tell a stop of the hands from a stop of the head: sections 4
 * and 5 of docs/coach/17-cross-theory.md. Nothing here is used by the app.
 *
 *   bun scripts/cross-theory-fingers.ts [sample = 400] [seed = 1]
 */

import { B, type CrossState, D, F, L, R, TOKENS, U, crossKey, faceOf, isHalf, isOpposite, turn } from "../src/logic/crossCoach/crossModel";
import { isTidy } from "../src/logic/crossCoach/candidates";
import { NOTICEABLE, Y_TURNS, addedTurning, afterRotation, effortOf } from "../src/logic/crossCoach/effort";
import { crossTable } from "../src/logic/crossTraining/shortScramble";
import { rng } from "../src/testing/syntheticHistory";

const SAMPLE = Number(process.argv[2] ?? 400);
const random = rng(Number(process.argv[3] ?? 1)).next;
const { distance, byLength } = crossTable();
const pct = (n: number, of: number) => `${((100 * n) / of).toFixed(1)} %`;
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const h = (t: string) => console.log(`\n## ${t}`);
const say = (w: readonly number[]) => w.map((m) => TOKENS[m]).join(" ");

function shortest(s: CrossState): number[][] {
  const out: number[][] = [];
  const go = (at: CrossState, moves: number[]) => {
    const d = distance[crossKey(at)];
    if (!d) return void out.push(moves);
    for (let m = 0; m < 18; m++) {
      const t = turn(at, m);
      if (distance[crossKey(t)] < d && isTidy([...moves, m].slice(-2))) go(t, [...moves, m]);
    }
  };
  go(s, []);
  return out;
}

h("8 What a turn adds after another one (ease model, no planning; mean over the turns before)");
const before = Array.from({ length: 18 }, (_, m) => m);
const pair = (a: number, b: number) => mean(before.filter((x) => faceOf(x) !== faceOf(a)).map((x) => addedTurning(x, a, b)));
const table = before.flatMap((a) => before.filter((b) => faceOf(a) !== faceOf(b)).map((b) => ({ a, b, cost: pair(a, b) })));
table.sort((x, y) => x.cost - y.cost);
const noB = table.filter((x) => faceOf(x.a) !== B && faceOf(x.b) !== B);
const show = (xs: typeof table) => xs.map((x) => `${say([x.a, x.b])} ${x.cost.toFixed(2)}`).join(" | ");
console.log("easiest:", show(noB.slice(0, 20)));
console.log("hardest without B:", show(noB.slice(-24).reverse()));
console.log("mean by second turn:", [U, R, F, D, L, B].flatMap((f) => [0, 1, 2].map((k) => f * 3 + k)).map((m) => `${TOKENS[m]} ${mean(table.filter((x) => x.b === m).map((x) => x.cost)).toFixed(2)}`).join(" | "));
console.log("R … R (same way on) against R … R', a U between:", effortOf([3, 0, 3]).effort, effortOf([3, 0, 5]).effort, "| R2 between nothing:", effortOf([4]).effort, "F2", effortOf([7]).effort, "B2", effortOf([16]).effort, "B", effortOf([15]).effort, "R", effortOf([3]).effort);

// ─── rules that can be counted ───

const count = (w: readonly number[], f: (m: number, i: number) => boolean) => w.filter(f).length;
const isF = (m: number) => faceOf(m) === F;
const isB = (m: number) => faceOf(m) === B;
const isD = (m: number) => faceOf(m) === D;
const isRL = (m: number) => faceOf(m) === R || faceOf(m) === L;
/** The same hand turns on the same way: R … R with at most one turn between. */
const onAndOn = (w: readonly number[]) => count(w, (m, i) => isRL(m) && !isHalf(m) && (w[i - 2] === m || w[i - 1] === m));
/** F and D next to each other. */
const fd = (w: readonly number[]) => count(w, (m, i) => i > 0 && ((isF(m) && isD(w[i - 1])) || (isD(m) && isF(w[i - 1]))));
const features: Record<string, (w: readonly number[]) => number> = {
  "B quarter": (w) => count(w, (m) => isB(m) && !isHalf(m)),
  "B2": (w) => count(w, (m) => isB(m) && isHalf(m)),
  "B not first or last": (w) => count(w, (m, i) => isB(m) && i > 0 && i < w.length - 1),
  "F quarter": (w) => count(w, (m) => isF(m) && !isHalf(m)),
  "F2": (w) => count(w, (m) => isF(m) && isHalf(m)),
  "R2 L2": (w) => count(w, (m) => isRL(m) && isHalf(m)),
  "D quarter": (w) => count(w, (m) => isD(m) && !isHalf(m)),
  "D2": (w) => count(w, (m) => isD(m) && isHalf(m)),
  "U2": (w) => count(w, (m) => faceOf(m) === U && isHalf(m)),
  "U quarter": (w) => count(w, (m) => faceOf(m) === U && !isHalf(m)),
  "same hand on the same way": onAndOn,
  "same hand back": (w) => count(w, (m, i) => isRL(m) && !isHalf(m) && i > 1 && faceOf(w[i - 2]) === faceOf(m) && w[i - 2] !== m && !isHalf(w[i - 2])),
  "F next to D": fd,
  "opposite sides at once (R L, U D)": (w) => count(w, (m, i) => i > 0 && isOpposite(m, w[i - 1]) && !isF(m) && !isB(m)),
};

interface Case { n: number; ways: { w: number[]; front: number; e: number }[] }
const cases: Case[] = [];
for (const n of [5, 6, 7])
  for (let i = 0; i < SAMPLE; i++) {
    const s = byLength[n][Math.floor(random() * byLength[n].length)];
    const ways = shortest(s).flatMap((w) => [w, ...Y_TURNS.map((y) => afterRotation(w, y))].map((t, front) => ({ w: t, front, e: effortOf(t).effort })));
    cases.push({ n, ways });
  }

h("9 What makes a way of the same length hard: least squares of the ease on what can be counted (R or L quarter = 0)");
{
  const names = Object.keys(features);
  const k = names.length + 2;
  const A = Array.from({ length: k }, () => new Float64Array(k + 1));
  const rows: { x: number[]; y: number }[] = [];
  for (const c of cases) for (let j = 0; j < 40; j++) { const v = c.ways[Math.floor(random() * c.ways.length)]; rows.push({ x: [1, v.w.length, ...names.map((f) => features[f](v.w))], y: v.e }); }
  for (const { x, y } of rows) for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; A[i][k] += x[i] * y; }
  for (let i = 0; i < k; i++) { let p = i; for (let r = i; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; for (let r = 0; r < k; r++) if (r !== i) { const q = A[r][i] / A[i][i]; for (let j = i; j <= k; j++) A[r][j] -= q * A[i][j]; } }
  const beta = A.map((r, i) => r[k] / r[i]);
  const my = mean(rows.map((r) => r.y));
  const left = rows.map((r) => r.y - r.x.reduce((a, v, i) => a + v * beta[i], 0));
  console.log(`R² ${(1 - mean(left.map((x) => x * x)) / mean(rows.map((r) => (r.y - my) ** 2))).toFixed(3)}, off by ${Math.sqrt(mean(left.map((x) => x * x))).toFixed(2)}; a turn ${beta[1].toFixed(2)}`);
  names.forEach((f, i) => console.log(`  ${f.padEnd(36)} ${beta[i + 2] >= 0 ? "+" : ""}${beta[i + 2].toFixed(2)}`));
}

h("10 Rules somebody can use: how much harder their pick is than the easiest shortest way (ties averaged), and how often it is as good");
const scores: Record<string, (w: readonly number[]) => number> = {
  "chance": () => 0,
  "no B": (w) => count(w, isB),
  "no B, then no F2": (w) => 3 * count(w, isB) + count(w, (m) => isF(m) && isHalf(m)),
  "only R L U D": (w) => count(w, (m) => isB(m) || isF(m)),
  "fewest half turns": (w) => count(w, isHalf),
  "no B, few half turns": (w) => 2 * count(w, isB) + count(w, isHalf),
  "+ not on and on, not F by D": (w) => 2 * count(w, isB) + count(w, isHalf) + onAndOn(w) + fd(w),
  "B 2, half 1, D 1 (three things)": (w) => 2 * count(w, isB) + count(w, isHalf) + count(w, isD),
  "B 2, half 1, F 1, D 1": (w) => 2 * count(w, isB) + count(w, isHalf) + count(w, isD) + count(w, isF),
  "all: B 3, half 1, F 1, D 1, on and on 1, F by D 1": (w) => 3 * count(w, isB) + count(w, isHalf) + count(w, isD) + count(w, isF) + onAndOn(w) + fd(w),
};
const judge = (from: (c: Case) => Case["ways"], score: (w: readonly number[]) => number) =>
  [5, 6, 7].map((n) => {
    const over: number[] = []; let good = 0;
    const g = cases.filter((c) => c.n === n);
    for (const c of g) {
      const least = Math.min(...c.ways.map((v) => v.e));
      const mine = from(c);
      const min = Math.min(...mine.map((v) => score(v.w)));
      const picks = mine.filter((v) => score(v.w) === min);
      over.push(mean(picks.map((v) => v.e)) - least);
      good += picks.filter((v) => v.e < least + NOTICEABLE).length / picks.length;
    }
    return `${n}: +${mean(over).toFixed(2)}, as good ${pct(good, g.length)}`;
  }).join(" | ");
for (const [name, score] of Object.entries(scores)) console.log(name.padEnd(50), judge((c) => c.ways, score));
console.log("somebody who found ONE way and only picks the front for it:");
const oneWay = new Map(cases.map((c) => [c, Math.floor(random() * (c.ways.length / 4))]));
const mine = (c: Case) => c.ways.slice(oneWay.get(c)! * 4, oneWay.get(c)! * 4 + 4);
for (const name of ["chance", "no B", "no B, few half turns", "all: B 3, half 1, F 1, D 1, on and on 1, F by D 1"]) console.log(`  ${name.padEnd(48)}`, judge(mine, scores[name]));
{
  const gain: number[] = []; const wayGain: number[] = []; let none = 0;
  for (const c of cases.filter((x) => x.n >= 6)) {
    const v = mine(c).map((x) => x.e);
    gain.push(mean(v) - Math.min(...v)); wayGain.push(Math.min(...v) - Math.min(...c.ways.map((x) => x.e)));
    if (mine(c).some((x) => !x.w.some(isB))) none++;
  }
  console.log(`  the best front of one way against a front by chance: −${mean(gain).toFixed(2)}; the best way of all against that: −${mean(wayGain).toFixed(2)} more; one way by chance (6, 7) can be held without B: ${pct(none, gain.length)}`);
}

console.log("somebody who finds some ways of the shortest length and takes the one (and the hold) with the least 2 × B + half turns:");
for (const k of [1, 2, 3, 5]) {
  const some = (c: Case) => { const from = Array.from({ length: k }, () => Math.floor(random() * (c.ways.length / 4)) * 4); return c.ways.filter((_, i) => from.some((f) => i >= f && i < f + 4)); };
  console.log(`  ${k} ways`.padEnd(12), judge(some, scores["no B, few half turns"]));
}

h("11 A way with B in every hold: is a turn of the cube in the middle worth it?");
for (const price of [3.5, 2.5, 1.5]) {
  const by: Record<string, [number, number]> = {};
  for (const c of cases.filter((x) => x.n === 6)) {
    for (let g = 0; g < c.ways.length; g += 4) {
      const four = c.ways.slice(g, g + 4);
      const least = four.reduce((a, b) => (b.e < a.e ? b : a));
      const Bs = String(Math.min(2, count(least.w, isB)));
      let turned = Infinity;
      for (const v of four) for (let i = 1; i < v.w.length; i++) for (const y of Y_TURNS) turned = Math.min(turned, effortOf(v.w.slice(0, i)).effort + effortOf(afterRotation(v.w.slice(i), y)).effort + price);
      const x = (by[Bs] ??= [0, 0]); x[0]++; if (turned < least.e - NOTICEABLE) x[1]++;
    }
  }
  console.log(`a turn of the cube costs ${price}:`, Object.entries(by).map(([k, [n, y]]) => `${k}${k === "2" ? "+" : ""} B in the best hold: worth it in ${pct(y, n)} of ${n}`).join(" | "));
}

// ─── lock-up or thinking ───

h("12 A stop, and the same way again: what it was (made-up solver)");
{
  const added = cases.filter((c) => c.n === 6).flatMap((c) => { const w = c.ways.reduce((a, b) => (b.e < a.e ? b : a)).w; return w.slice(1).map((m, i) => addedTurning(w[i - 1], w[i], m)); });
  for (const x of [1.2, 1.5, 1.8, 2]) console.log(`turns of the easiest ways of 6 that add ${x} or more: ${pct(added.filter((v) => v >= x).length, added.length)}`);
}
interface Solver { head: number; hands: number; chance: number; headAgain: number; handsAgain: number; hard: number; base: number }
const solvers: Record<string, Solver> = {
  // per try: a hole in the plan, a hard spot in the way, a slip per turn; how often the first two come back at the same turn; how often a stop of the hands / any turn is at a hard pair
  middle: { head: 0.3, hands: 0.15, chance: 0.02, headAgain: 0.25, handsAgain: 0.6, hard: 0.6, base: 0.25 },
  "plans well, slips often": { head: 0.1, hands: 0.2, chance: 0.05, headAgain: 0.15, handsAgain: 0.6, hard: 0.6, base: 0.25 },
  "turns the way they have just turned (known)": { head: 0.3, hands: 0.15, chance: 0.02, headAgain: 0.1, handsAgain: 0.6, hard: 0.6, base: 0.25 },
  "plans badly": { head: 0.5, hands: 0.1, chance: 0.02, headAgain: 0.5, handsAgain: 0.6, hard: 0.6, base: 0.25 },
};
for (const [name, s] of Object.entries(solvers)) {
  const N = 400_000; const T = 6;
  const seen: Record<string, Record<string, number>> = {};
  const add = (k: string, cause: string) => { const x = (seen[k] ??= {}); x[cause] = (x[cause] ?? 0) + 1; };
  for (let i = 0; i < N; i++) {
    const spot = () => 2 + Math.floor(random() * (T - 1));
    const headAt = random() < s.head ? spot() : 0;
    const handsAt = random() < s.hands ? spot() : 0;
    const slip = (at: number) => random() < s.chance && at > 0;
    // One stop is judged: the longest; which one that is, is a coin.
    const stops: [number, string][] = [];
    if (headAt) stops.push([headAt, "head"]);
    if (handsAt) stops.push([handsAt, "hands"]);
    for (let t = 2; t <= T; t++) if (slip(t)) stops.push([t, "slip"]);
    if (!stops.length) continue;
    const [at, cause] = stops[Math.floor(random() * stops.length)];
    const hard = random() < (cause === "hands" ? s.hard : s.base);
    const again = () => (headAt === at && random() < s.headAgain) || (handsAt === at && random() < s.handsAgain) || slip(at);
    const [one, two] = [again(), again()];
    add("one stop", cause);
    add(hard ? "one stop, hard pair" : "one stop, easy pair", cause);
    add(one ? "again at the same turn" : "gone the next time", cause);
    if (one) add(hard ? "again, hard pair" : "again, easy pair", cause);
    if (!one && !hard) add("gone, easy pair", cause);
    if (one && two) add("three times", cause);
    if (one && two && hard) add("three times, hard pair", cause);
    if (!one && !two) add("gone twice", cause);
  }
  console.log(`\n${name}: ${JSON.stringify(s)}`);
  const total = Object.values(seen["one stop"]).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(seen)) { const n = Object.values(v).reduce((a, b) => a + b, 0); console.log(`  ${k.padEnd(26)} in ${pct(n, total).padStart(7)} of stops: hands (hard spot) ${pct(v.hands ?? 0, n)}, slip ${pct(v.slip ?? 0, n)}, head ${pct(v.head ?? 0, n)}`); }
}
