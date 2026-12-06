/**
 * The synthetic records of 05-spec-addendum-mistakes.md 6.2 (A–F), with
 * their stage boundaries from the real stage detection. Record A's U2 is
 * two quarter turns 60 ms apart (later moves shifted by 60 ms), as a smart
 * cube reports it. Prints what the engine finds; with a path, writes the
 * records (src/logic/insights/__fixtures__/synthetic.json).
 *
 *   bun docs/solve-analysis/reference/synthetic.gen.ts [out.json]
 */
import "../../../src/testSetup.ts";
import { writeFileSync } from "fs";
import { applyMoves, solvedState, invert, parseAlg, formatAlg, isSolved } from "@wodzik/cubecore/core";
import { computeStageBoundaries, cfopStageDetector } from "../../../src/logic/stageDetection/methodTracker";
import { computeFacts } from "../../../src/logic/insights/facts";
import { buildVerdict } from "../../../src/logic/insights/verdict";
const sp = (s: string) => s.split(/[ ,]+/).filter(Boolean);
function rec(id: string, moves: string, times: string) {
  const ms = sp(moves), ts = sp(times).map(Number);
  if (ms.length !== ts.length) throw new Error(`${id}: ${ms.length} moves, ${ts.length} times`);
  const mv = ms.map((m, i) => ({ move: m, relativeMs: ts[i], timestamp: ts[i] }));
  const scramble = formatAlg(invert(parseAlg(moves)));
  const start = applyMoves(solvedState(), scramble);
  const cfop = computeStageBoundaries(cfopStageDetector, mv, start);
  const end = applyMoves(start, moves);
  return { id, sessionId: "synthetic", method: "CFOP", startMethod: "cube-move", stopMethod: "cube-solved", timerStartedAt: 0, firstMoveAt: 0, timeToFirstMoveMs: 0, endedAt: 1, timeMs: ts[ts.length - 1] + 200, scramble, scrambleMoves: sp(scramble), moves: mv, reducedMoves: [], moveCount: ms.length, tps: 0, cfop, roux: [], lbl: [], isDNF: false, _solved: isSolved(end) };
}
// A: the U2 split into two quarter turns 60 ms apart, later moves shifted by 60
const A = rec("synthA", "D U B U B' B U' B' U R U R' U U R' U R", "400,1000,1150,1300,1450,2350,2500,2650,3150,3300,3450,3600,4100,4160,4310,4460,4610");
const B = rec("synthB", "D R U R' R U' R' U' R U R' U U R U' R'", "400,1000,1150,1300,2200,2350,2500,2650,2800,2950,3100,3250,3310,3460,3610,3760");
const C = rec("synthC", "D U R U' R' F' U' F U F R' F' R U' U L' U L U' F U F' U' R R D R' U U R D' R' U U R' U U R' U' F' R U R' U' R' F R R U' R' U' R U R' U R U'", "400,1000,1150,1300,1450,1950,2100,2250,3450,3600,3750,3900,4050,4750,4900,5050,5200,5350,5500,5650,5800,5950,6550,6680,6740,6870,7000,7130,7190,7320,7450,7580,7710,7770,7900,8600,8660,8790,8920,9050,9180,9310,9440,9570,9700,9830,9960,10020,10150,10280,10410,10540,10670,10800,10930,11060,11360");
const D = rec("synthD", "D U R U' R' U' R U R'", "400,1000,1150,1300,1450,1950,2100,2250,2400");
const E = rec("synthE", "D R' F R' B B R F' R' B B R R R' F R' B B R F' R' B B R R", "400,1100,1230,1360,1490,1550,1680,1810,1940,2070,2130,2260,2320,3220,3350,3480,3610,3670,3800,3930,4060,4190,4250,4380,4440");
const F = rec("synthF", "D R U R' U' R' F R R U' R' U U' R U R R F' R U R U' R' R U R' U' R' F R R U' R' U' R U R' F'", "400,1100,1230,1360,1490,1620,1750,1880,1940,2070,2200,2330,3130,3260,3390,3520,3580,3710,3840,3970,4100,4230,4360,4960,5090,5220,5350,5480,5610,5740,5800,5930,6060,6190,6320,6450,6580,6710");
const all = { A, B, C, D, E, F };
for (const [k, r] of Object.entries(all)) {
  const f = computeFacts(r as any)!;
  const v = buildVerdict({ rec: r as any, facts: f, earlier: [] });
  console.log(k, "solved", (r as any)._solved, "timeMs", r.timeMs, "cfop", r.cfop.map((b: any) => `${b.stage}@${b.moveIndex}`).join(" "));
  console.log("  mistakes", JSON.stringify(f.mistakes.map(({ fromMs, toMs, ...m }) => m)));
  console.log("  units", f.units.filter((u) => u.pairMistake || u.alg || u.case).map((u) => `${u.id}${u.pairMistake ? " PM" : ""} ${JSON.stringify(u.case ?? {})} ${u.alg ? JSON.stringify(u.alg) : ""}`).join(" | "));
  console.log("  bad", v.bad.map((x) => `${x.id} ${x.ms} "${x.title}" — ${x.evidence}`).join(" || "));
  const sum = f.budget.turningMs + f.budget.mistakesMs + Object.values(f.budget.idle).reduce((a, x) => a + x, 0);
  console.log("  partition", sum === f.timeMs && f.units.every((u) => u.lookMs + u.aufMs + u.pauseMs + u.turnMs + u.mistakeMs === u.totalMs), "pll_recog", f.budget.idle.pll_recog);
}
for (const r of Object.values(all)) delete (r as any)._solved;
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(all, null, 1));
