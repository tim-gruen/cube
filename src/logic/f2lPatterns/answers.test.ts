import { expect, test } from "bun:test";
import { syntheticF2ls } from "../../testing/syntheticF2l";
import { answers } from "./answers";
import { type Report, type Statement, type WeakCase, patterns } from "./patterns";
import { rawOfAttempt, rowOf } from "./rows";

const weak = (caseId: string, why: WeakCase["why"], cost: number) => ({ caseId, why, cost }) as WeakCase;
const report = (statements: unknown[], w: WeakCase[]) => ({ statements: statements as Statement[], weak: w }) as Report;

test("each statement answers one question, the dearest first", () => {
  const a = answers(report([{ type: "habit", habit: { kind: "slot", cost: 3 } }, { type: "pace", pace: { cost: 2 } }, { type: "case", weak: weak("F2L 4", "long", 1) }], [weak("F2L 4", "long", 1), weak("F2L 9", "late", 0.5)]));
  expect(a.map((x) => x.question)).toEqual(["slots", "when", "cases"]);
  expect(a[2].weak.map((w) => w.caseId)).toEqual(["F2L 4"]);
  // it has a solution, it only comes late
  expect(a[1].statements).toHaveLength(2);
});
test("nothing found: all three questions, the cases first", () => {
  expect(answers(report([], [])).map((x) => x.question)).toEqual(["cases", "slots", "when"]);
});
test("passing over an easier pair is a question of its own, asked only when it was found", () => {
  const a = answers(report([{ type: "choice", choice: { cost: 2 } }, { type: "pace", pace: { cost: 1 } }], []));
  expect(a.map((x) => x.question)).toEqual(["choice", "when", "cases", "slots"]);
  expect(a[0].statements).toHaveLength(1);
  expect(a[1].statements.map((s) => s.type)).toEqual(["pace"]);
});
test("a planted slot comes up under the slots", () => {
  const rows = syntheticF2ls({ tries: 60, seed: 4, miss: 0.12, plants: { slots: { BL: 0.5 } } }).flatMap((m) => rowOf(rawOfAttempt(m.attempt)!) ?? []);
  expect(answers(patterns(rows)).find((x) => x.question === "slots")!.statements).toHaveLength(1);
}, 60_000);
