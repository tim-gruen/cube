/** The cube as the harness turns it, and a solver's way on from there: never the scramble backwards. */
import { decodeState, applyMoves, solvedState, formatAlg, view, isSolved, toFaceTurns, transformMoves } from "@wodzik/cubecore/core";
import { lseSolver } from "../../node_modules/@wodzik/cubecore/solve/lse.js";
import { stageSolver as pieces } from "@wodzik/cubecore/solve";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { recognizeCmll } from "@wodzik/cubecore/roux";
import { pairStage } from "../../src/logic/insights/pairEfficiency";
import { TRAINERS, frameForBottom } from "../../src/logic/trainerCatalog";
const stageSolver = (d: any): any => (d.pieces ? pieces(d) : lseSolver(d));
let s: any = solvedState();
export const reset = () => void (s = solvedState());
export const did = (m: string) => void (s = applyMoves(s, m));
export const put = (e: string) => void (s = decodeState(e));
export const state = () => s;
let frame = frameForBottom("U" as any);
export const bottom = (c: string) => void (frame = frameForBottom((c === "yellow" ? "D" : "U") as any));
const split = (ms: any[] | string) => { const t = typeof ms === "string" ? ms : formatAlg(ms); return toFaceTurns(t).moves.map((m: any) => formatAlg([m])).flatMap((m: string) => (m.includes("2") ? [m[0], m[0]] : [m])); };
const SLOTS = ["FR", "FL", "BR", "BL"] as const;
const inPlace = (st: any, stage: any) => stageSolver(stage).distance(st, { frame }) === 0;
export async function way(kind: string, variant = ""): Promise<string[]> {
  const out: string[] = []; let st = s;
  const go = (ms: string[]) => { out.push(...ms); st = applyMoves(st, ms.join(" ")); };
  const stage = (d: any) => { if (d.pieces) return plain(d);
    // the blocks may be turned by x against the centres: the letters are the solver's as held, the cube reports by centres
    const w = split(stageSolver(d).solve(st, { frame, limit: 1 })[0] ?? []); const X: any = { U: "F", F: "D", D: "B", B: "U", L: "L", R: "R" };
    for (let k = 0, m = w; k < 4; k++, m = m.map((t) => X[t[0]] + t.slice(1))) if (stageSolver(d).distance(applyMoves(st, m.join(" ")), { frame }) === 0) return go(m);
    throw new Error("no way that fits"); };
  const plain = (d: any) => go(split(stageSolver(d).solve(st, { frame, limit: 1 })[0] ?? []));
  const held = (alg: string) => go(transformMoves(toFaceTurns(alg).moves, frame).map((m: any) => formatAlg([m])).flatMap((m: string) => (m.includes("2") ? [m[0], m[0]] : [m])));
  const cross = () => stage((TRAINERS as any[]).find((d) => d.id === "cross").stage("", []));
  const pairs = (n: number) => {
    const done = SLOTS.filter((x) => inPlace(st, pairStage([], x)));
    while (n-- > 0 && done.length < 4) {
      const best = SLOTS.filter((x) => !done.includes(x)).map((x) => ({ x, ms: stageSolver(pairStage(done, x)).solve(st, { frame, limit: 1 })[0] })).sort((a, b) => a.ms.length - b.ms.length)[0];
      go(split(best.ms)); done.push(best.x);
    }
  };
  const ll = () => {
    const o = recognizeOll(view(st, frame)); if (o) held(`${o.preAuf} ${o.alg}`.trim());
    const p = recognizePll(view(st, frame)); if (p) held(`${p.preAuf} ${p.alg}`.trim());
    for (const u of ["U", "U2", "U'"]) if (!isSolved(st) && isSolved(applyMoves(view(st, frame), u))) held(u);
  };
  if (kind === "cross") cross();
  else if (["corner", "pair", "pairs", "f2l", "f2lmoves", "f2ltime", "solve"].includes(kind)) { cross(); pairs(kind === "corner" || kind === "pair" ? 1 : kind === "pairs" ? 2 : 4); if (kind === "solve") ll(); }
  else if (kind === "ll") ll();
  else if (kind === "cmll") { const m = recognizeCmll(view(st, frame)); if (m) held(`${m.preAuf} ${m.alg}`.trim()); }
  else stage((TRAINERS as any[]).find((d) => d.id === kind).stage(variant, []));
  return out;
}
