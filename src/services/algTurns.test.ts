import "../testSetup";
import { expect, test } from "bun:test";
import { drillCase } from "../logic/caseStats";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { weakTurn } from "../logic/algDrill/weakTurn";
import { tokensOf } from "../logic/algDrill/turns";
import { solveCases } from "../logic/solveCases";
import { syntheticHistory } from "../testing/syntheticHistory";
import { traceOfSolve } from "./algTurns";

test("solves say where an algorithm goes wrong", () => {
  const h = syntheticHistory({ solves: 300, seed: 5, plants: { mistakeShare: 1, mistakeMs: 2600, mistakeIn: { step: "pll", at: 6 } } });
  const counts = new Map<string, number>();
  for (const s of h.solves) {
    const p = solveCases(s, "CFOP").pll;
    if (p?.done) counts.set(`${p.name}|${p.done.alg}`, (counts.get(`${p.name}|${p.done.alg}`) ?? 0) + 1);
  }
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  const [name, alg] = top[0].split("|");
  const traces = h.solves.flatMap((s) => traceOfSolve(s, "pll", name, alg) ?? []);
  expect(traces.length).toBeGreaterThanOrEqual(top[1] * 0.9);
  expect(traces.every((t) => t.of === tokensOf(alg).length)).toBe(true);
  // planted at the sixth turn of the PLL; an AUF before it moves it by one
  const w = weakTurn(traces, tokensOf(alg).length);
  expect(w.state).toBe("slip");
  expect([5, 6]).toContain((w as { at: number }).at);
  // another algorithm, another case: nothing
  expect(h.solves.flatMap((s) => traceOfSolve(s, "pll", name, "R U R'") ?? [])).toEqual([]);
  expect(getDefaultVariant(drillCase("pll", name)!)).toBeDefined();
  // 300 whole solves are read: 4 s on a quiet machine
}, 60_000);
