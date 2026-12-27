/**
 * The tables against cubecore's own, byte for byte. Its slow ones only when
 * asked (ALL_TABLES=1, two minutes): run that after a change to stageTables.
 * Always: on real cubes every distance is one more than the best next to it.
 */

import { describe, expect, test } from "bun:test";
import { MOVES } from "./crossCoach/crossModel";
import { type StageDef, applyMoves, isLseStage, solvedState, toCubies } from "@wodzik/cubecore/core";
import { preloadStageTables, randomState, seededRandom, stageSolver } from "@wodzik/cubecore/solve";
import { drawCase } from "./stageCases";
import { buildTable, mainKey, turnedTable } from "./stageTables";
import { SLOTS, TRAINERS, frameForBottom } from "./trainerCatalog";

const STEPS = TRAINERS.filter((t) => t.levels).flatMap((def) =>
  (def.variants?.options.map(([v]) => v) ?? [""]).flatMap((variant) => {
    const stage = def.stage(variant, SLOTS);
    return stage && !isLseStage(stage) ? [{ def, variant, stage: stage as StageDef }] : [];
  })
);
const mains = new Map<string, Int8Array>();
const made = (key: string): Int8Array => {
  const name = mainKey(key);
  if (!mains.has(name)) mains.set(name, buildTable(name)!);
  return turnedTable(key, mains.get(name)!);
};
/** Every table the steps need, by its name; the solver has ours from then on. */
const names = new Set<string>();
const load = async (stage: StageDef) => preloadStageTables([stage], { get: async (key) => (names.add(key), made(key)), set: async (key) => { throw new Error(`not known: ${key}`); } });
const isBig = (key: string) => key.split("|")[0].split(",").length === 5;

const same = (a: Int8Array, b: Int8Array) => Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer)) === 0;

describe("the solver's tables", () => {
  test.if(!!process.env.ALL_TABLES)("the same as cubecore builds, for every step and every choice in it", async () => {
    const seen = new Set<string>();
    for (const { stage } of STEPS)
      await preloadStageTables([stage], {
        get: async () => null,
        set: async (key, want) => {
          if (!seen.has(key) && !same(made(key), want)) throw new Error(key);
          seen.add(key);
        },
      });
    expect([...seen].filter(isBig).length).toBeGreaterThan(20);
  }, 900_000);

  test("on real cubes each distance is one more than the best next to it, and few tables have to be kept", async () => {
    for (const { stage } of STEPS) await load(stage);
    const random = seededRandom(7);
    for (const key of names) {
      const [pieces, ...more] = key.slice(3).split("|");
      const goals = more.find((x) => x.startsWith("g:"))?.slice(2).split(";").map((g) => g.split(".").map(Number));
      const only = more.find((x) => x.startsWith("m:"))?.slice(2).split(".").map(Number);
      const list = pieces.split(",").map((p) => ({ kind: p[0], id: Number(p.slice(1)) }));
      const values = (s: ReturnType<typeof solvedState>) => {
        const c = toCubies(s)!;
        return list.map(({ kind, id }) => (kind === "e" ? c.ep.indexOf(id) * 2 + c.eo[c.ep.indexOf(id)] : c.cp.indexOf(id) * 3 + c.co[c.cp.indexOf(id)]));
      };
      const table = made(key);
      const at = (s: ReturnType<typeof solvedState>) => table[values(s).reduce((sum, v, i) => sum + v * 24 ** i, 0)];
      const isGoal = (s: ReturnType<typeof solvedState>) => (goals ?? [values(solvedState())]).some((g) => g.join() === values(s).join());
      const moves = only ? only.map((i) => MOVES[i]) : MOVES;
      // Few turns from the goal, and anywhere.
      for (let i = 0; i < 60; i++) {
        let s = solvedState();
        if (i % 2 && !only) s = randomState({ random });
        else for (let k = 0; k < i / 5; k++) s = applyMoves(s, [moves[Math.floor(random() * moves.length)]]);
        const best = Math.min(...moves.map((m) => at(applyMoves(s, [m]))));
        if (at(s) !== (isGoal(s) ? 0 : best + 1)) throw new Error(`${key}: ${at(s)}, best next ${best}`);
      }
    }
    const big = [...names].filter(isBig);
    expect(big.length).toBeGreaterThan(20);
    expect(new Set(big.filter((k) => !k.includes("|")).map(mainKey)).size).toBeLessThanOrEqual(5);
  }, 120_000);

  test("a case drawn takes exactly the turns asked for, on any colour", async () => {
    for (const { def, variant, stage } of STEPS) {
      await load(stage);
      for (const bottom of ["U", "R"] as const) {
        const frame = frameForBottom(bottom);
        const state = drawCase(stage, def.levels!.default, frame, seededRandom(3));
        const [way] = stageSolver(stage).solve(state!, { frame, all: true, limit: 1 });
        expect([def.id, variant, way.length]).toEqual([def.id, variant, def.levels!.default]);
        expect(stageSolver(stage).distance(applyMoves(state!, way), { frame })).toBe(0);
      }
    }
  }, 120_000);

  test("another version's table is not guessed at", () => {
    expect(buildTable("v2:e4,e5,e6,e7,e8")).toBeNull();
    expect(mainKey("v2:e4,e5,e6,e7,e8")).toBe("v2:e4,e5,e6,e7,e8");
  });
});
