import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { draftBlock } from "../coach/plan";
import { drillCase } from "../caseStats";
import { NEXT, PRACTICE_IDS, type PracticeRef, howTo, instruction, skillOf } from "./howTo";

/** Each entry as its callers use it, and bare: a caller may not know the case. */
const REFS: PracticeRef[] = [
  ...PRACTICE_IDS.map((id): PracticeRef => ({ id })),
  { id: "case-slow", kind: "pll", name: "T" },
  { id: "case-new", kind: "oll", name: "OLL 44" },
  { id: "case-new", kind: "pll", name: "Ga" },
  { id: "case-long", kind: "f2l", name: "F2L 5" },
  { id: "case-late", kind: "f2l", name: "F2L 5", slots: ["BL"] },
  { id: "alg-wrong", kind: "oll", name: "OLL 33" },
  { id: "alg-wrong", kind: "f2l", name: "F2L 5" },
  { id: "misread", kind: "pll", name: "Ja", did: "Jb" },
  { id: "misread", kind: "pll", name: "Gc", did: "Ga" },
  { id: "misread", kind: "oll", name: "OLL 7", did: "OLL 33" },
  { id: "oll-see", kind: "oll", name: "OLL 33" },
  { id: "pll-see", kind: "pll", name: "V" },
  { id: "slot-slow", slots: ["BR", "BL"] },
  { id: "slot-slow", slots: ["FL"] },
  { id: "slot-unseen", slots: ["BL"] },
  { id: "slot-unseen", slots: ["FR"] },
  { id: "pace-limit", holds: 110, breaks: 120 },
  { id: "late-pair", pair: 3 },
  { id: "late-pair", pair: 4 },
  { id: "late-pair", pair: 2 },
  { id: "slow-turns", sequence: ["R", "U'", "D"] },
  { id: "cross-stops", easier: true },
  { id: "first-pair", easier: true },
  { id: "second-pair", easier: true },
  { id: "find-first", easier: true },
  { id: "slow-turns", sequence: ["U2"], within: ["R", "U2", "R'"], turns: "double" },
  { id: "slow-turns", sequence: ["D'"], within: ["R'", "D'", "R"], turns: "turn" },
  { id: "slow-turns", sequence: ["U", "B'"], within: ["B", "U", "B'"] },
  { id: "slow-turns", sequence: ["R'", "F"], within: ["R'", "F", "R"] },
  { id: "slow-turns", sequence: ["R", "L'"], within: ["R", "L'", "U"] },
  { id: "slow-turns", sequence: ["R", "D"] },
];

describe("how to practise", () => {
  test("at most three short steps, each something the hands or eyes do", () => {
    for (const r of REFS) {
      const h = howTo(r);
      expect(h.how.length).toBeGreaterThan(0);
      expect(h.how.length).toBeLessThanOrEqual(3);
      for (const s of [...h.how, h.cue, h.check]) {
        expect(s).toMatch(/^[A-Z].*[.?]$/);
        expect(s.length).toBeLessThan(190);
        // goals, not steps; unknown words; typography the site does not use
        expect(s).not.toMatch(/be (more )?careful|look ahead more|make fewer|try harder|focus on|concentrate|undefined|null|lookahead|AUF|→|·|—/i);
      }
      expect(h.kind === "drill" ? h.exercise : true).toBeTruthy();
    }
  });

  test("what keeps happening is one sentence with what to do", () => {
    const args: Partial<Record<keyof typeof NEXT, readonly unknown[]>> = { slot: ["FR", "FL", "BR", "BL"], order: [1, 2, 3, 4] };
    for (const [k, v] of Object.entries(NEXT))
      for (const a of args[k as keyof typeof NEXT] ?? [null]) {
        const s = typeof v === "string" ? v : (v as (x: unknown) => string)(a);
        expect(s).toMatch(/^[A-Z][^.?]*: [^.?]*\.$/);
        expect(instruction(s)).toMatch(/^[A-Z][^:]*\.$/);
        expect(s.length).toBeLessThan(130);
        expect(s).not.toMatch(/undefined|lookahead|focus on|→|·|—/i);
      }
  });

  test("an exercise in the app is one the coach can build, with a number and what counts", () => {
    for (const r of REFS) {
      const skill = skillOf(r);
      if (!skill) continue;
      const b = draftBlock(skill, { rows: [], level: 12, history: [] });
      expect(b.target).toBeGreaterThanOrEqual(8);
      expect(b.need).toBeLessThanOrEqual(b.target);
      expect(b.goal).toMatch(new RegExp(`in ${b.need} of (the )?${b.target}`));
      if (b.spec.type === "drill") expect(drillCase(b.spec.kind, b.spec.name)).toBeTruthy();
    }
  });
});
