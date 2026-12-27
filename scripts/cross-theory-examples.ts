/**
 * Real scrambles for docs/coach/17-cross-theory.md: crosses that NEED one idea
 * (without it every way is longer), with the way the coach recommends. Each way
 * is turned on the cube model to check it.
 *
 *   bun scripts/cross-theory-examples.ts [count = 300] [seed = 1] [kind: along, +D, along+D, neither] [hardest ease = 99]
 */

import { applyMoves, formatAlg, frameFor, parseAlg, reframe, solvedState } from "@wodzik/cubecore/core";
import { cubecoreSolver } from "../src/services/cubecoreSolver";
import { coachCross } from "../src/services/crossCoach";
import { type CrossState, B, D, EDGES, crossKey, faceOf, isCrossDone, parseTokens, readCross, turn } from "../src/logic/crossCoach/crossModel";
import { crossTable } from "../src/logic/crossTraining/shortScramble";

const count = Number(process.argv[2] ?? 300);
const seed = Number(process.argv[3] ?? 1);
const only = process.argv[4];
const most = Number(process.argv[5] ?? 99);
const { distance, byLength } = crossTable();
const dist = (s: CrossState) => distance[crossKey(s)];
const need = (v: number) => (v >> 1 >= 8 ? 1 : v >> 1 >= 4 ? (v % 2 ? 2 : 0) : v % 2 ? 2 : 1);
const helped = (f: CrossState, t: CrossState) => EDGES.filter((e) => need(t[e]) < need(f[e])).length;
const seated = (s: CrossState) => s.filter((v) => need(v) === 0).length;
const along = (f: CrossState, t: CrossState) => seated(t) > seated(f) && helped(f, t) >= 2;

function lengths(ok: (f: CrossState, m: number, t: CrossState) => boolean): Int8Array {
  const out = new Int8Array(24 ** 4).fill(-1);
  let layer: CrossState[] = [byLength[0][0]];
  out[crossKey(layer[0])] = 0;
  for (let d = 1; layer.length; d++) {
    const next: CrossState[] = [];
    for (const to of layer) for (let m = 0; m < 18; m++) {
      const from = turn(to, faceOf(m) * 3 + (2 - (m % 3)));
      if (out[crossKey(from)] >= 0 || !ok(from, m, to)) continue;
      out[crossKey(from)] = d;
      next.push(from);
    }
    layer = next;
  }
  return out;
}
const noAlong = lengths((f, _m, t) => !along(f, t));
const dLast = lengths((_f, m, t) => faceOf(m) !== D || dist(t) === 0);
const kind = (s: CrossState) => `${noAlong[crossKey(s)] !== dist(s) ? "along" : ""}${dLast[crossKey(s)] !== dist(s) ? "+D" : ""}` || "neither";
for (const n of [5, 6, 7]) {
  const c: Record<string, number> = {};
  for (const s of byLength[n]) c[kind(s)] = (c[kind(s)] ?? 0) + 1;
  console.log(`${n} turns need:`, Object.entries(c).map(([k, v]) => `${k} ${((100 * v) / byLength[n].length).toFixed(1)} %`).join(", "));
}

const frame = frameFor("U", "F"); // white down, green front
const solver = cubecoreSolver();
const COLOUR = { U: "white", R: "red", F: "green", D: "yellow", L: "orange", B: "blue" } as const;
const PLACE = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];
for (let i = 0; i < count; i++) {
  const { state, moves } = await solver.randomScramble({ seed: seed * 1000 + i });
  const s = readCross(reframe(state, frame))!;
  const n = dist(s);
  if (n < 6) continue;
  const all = await coachCross(state, frame);
  const best = all[0];
  if (best.effort > most || (only && kind(s) !== only)) continue;
  if (best.over || best.tokens.some((t) => t.startsWith("B"))) continue;
  const held = best.frame ?? frame;
  // checked: scramble a solved cube, turn the way as it is held, look at the cross
  const start = readCross(reframe(applyMoves(solvedState(), parseAlg(formatAlg(moves))), held))!;
  const way = parseTokens(best.tokens);
  const states = [start];
  for (const m of way) states.push(turn(states.at(-1)!, m));
  if (!isCrossDone(states.at(-1)!)) throw new Error("not solved");
  if (way.some((m) => faceOf(m) === B)) continue;
  console.log(`\n${kind(s)} | ${n} | ${formatAlg(moves)} | front ${best.front ?? "green"} | ${best.alg} | ease ${best.effort} | no along ${noAlong[crossKey(s)]}, D last ${dLast[crossKey(s)]}`);
  const name = (e: number) => COLOUR[held.face[(["R", "F", "L", "B"] as const)[e]]];
  console.log("  start", EDGES.map((e) => `${name(e)} at ${PLACE[start[e] >> 1]}${need(start[e]) === 2 ? " WRONG" : need(start[e]) === 0 ? " seated" : ""}`).join(", "));
  way.forEach((m, k) => {
    const [f, t] = [states[k], states[k + 1]];
    console.log(`  ${best.tokens[k].padEnd(3)} ${along(f, t) ? "ALONG " : ""}${EDGES.filter((e) => f[e] !== t[e]).map((e) => `${name(e)}→${PLACE[t[e] >> 1]}${need(t[e]) === 2 ? "!" : ""}`).join(" ")}`);
  });
}
solver.terminate();
