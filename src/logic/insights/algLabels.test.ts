import "../../testSetup";
import { describe, expect, test } from "bun:test";
import { lastLayerSolve, quartersOf } from "../../testing/madeSolve";
import { executionsOf } from "../algReport/read";
import { caseInfo } from "../coach/cases";
import { rowOf } from "../coach/rows";
import { traceOfSolve } from "../../services/algTurns";
import { compareAlg, variants } from "./algCompare";
import { computeFacts } from "./facts";
import { placeWords, slipWords } from "./slipWords";
import { buildVerdict } from "./verdict";
import { takeawayOf } from "./takeaway";

/**
 * What an OLL or PLL that went wrong is called. A wrong name sends the user to
 * practise the wrong thing, so each kind has the solve it was once mixed up with.
 */
const T_OLL = "R U R' U' R' F R F'"; // OLL 33
const T_PLL = "R U R' U' R' F R2 U' R' U' R U R' F'";
const chosen = (kind: string, name: string) => variants(kind, name).find((v) => v.isDefault)!.alg;
/** `oll`: in pieces where turns take one another back. */
const made = (oll: string | string[], pll = T_PLL) => {
  const r = lastLayerSolve([oll].flat().flatMap(quartersOf), quartersOf(pll));
  const facts = computeFacts(r, r.cfop)!;
  const unit = (id: "oll" | "pll") => facts.units.find((u) => u.id === id)!;
  const faults = (kind: "oll" | "pll") => executionsOf(r).find((x) => x.kind === kind)!.faults.map((f) => f.kind);
  return { r, facts, unit, faults, row: rowOf(facts, r)! };
};

// r U r' [R U R' U'] r U' r' with other turns in the middle: a listed algorithm of OLL 7 as well, but not the one chosen for it
const WRONG_MIDDLE = "r U r' U R U' R' r U' r'";

describe("the case's own algorithm remembered wrongly, or another case's", () => {
  test("the same beginning and end with other turns in the middle: OLL 16 gone wrong, not OLL 7", () => {
    expect(variants("oll", "OLL 7").some((v) => !v.isDefault && compareAlg("oll", "OLL 7", quartersOf(WRONG_MIDDLE))?.alg === v.alg)).toBe(true);
    const { unit, faults, row, r, facts } = made(`${WRONG_MIDDLE} U2 ${chosen("oll", "OLL 11")}`);
    expect(unit("oll").case).toMatchObject({ name: "OLL 16", done: false });
    const alg = unit("oll").alg!;
    expect(alg).toMatchObject({ kind: "execution", finalCase: "OLL 11", slip: { alg: "r U r' R U R' U' r U' r'", token: 3, right: "R U R' U'", made: "U R U' R'" } });
    expect(faults("oll")).toEqual(["broke"]);
    const slip = row.slips.find((s) => s.stage === "oll")!;
    expect(slip).toMatchObject({ case: "OLL 16", at: { token: 3 } });
    expect(slip.did).toBeUndefined();
    // the drill of the case hears of it, with the turns
    expect(traceOfSolve(r, "oll", "OLL 16", chosen("oll", "OLL 16"))).toEqual({ of: 10, slip: 3, wrong: { right: "R U R' U'", made: "U R U' R'" } });
    // and so does what is said after the solve
    expect(buildVerdict({ rec: r, facts, earlier: [] }).bad[0].evidence).toContain("You turned U R U' R' after r U r'. It is R U R' U'.");
    expect(takeawayOf({ rec: r, facts, baselines: null })?.what).toContain("you turned U R U' R' after r U r'. It is R U R' U'.");
  });
  test("the algorithm the user has for another case: that case", () => {
    const { unit, faults, row } = made(`${chosen("oll", "OLL 5")} U' ${chosen("oll", "OLL 6")}`);
    expect(unit("oll").alg).toMatchObject({ kind: "misrecognition", was: "OLL 37", did: "OLL 5", finalCase: "OLL 6" });
    expect(faults("oll")).toEqual(["wrongAlg"]);
    expect(row.slips.find((s) => s.stage === "oll")).toMatchObject({ case: "OLL 37", did: "OLL 5" });
  });
  test("what is left out is said as left out", () => {
    // r' U' r R' U' R, then r' U r without the U before it; noticed, taken back, and finished
    const { r, facts, row } = made(["r' U' r R' U' R", "r' U r", "r' U' r", "U r' U r"]);
    const slip = { alg: "r' U' r R' U' R U r' U r", token: 6, right: "U", made: "r' U r", leftOut: true };
    expect(facts.mistakes.find((m) => m.unit === "oll")).toMatchObject({ kind: "undo", slip });
    expect(row.slips.find((x) => x.stage === "oll")).toMatchObject({ case: "OLL 15", at: slip });
    expect(traceOfSolve(r, "oll", "OLL 15", slip.alg)).toMatchObject({ slip: 6, wrong: { right: "U", leftOut: true } });
    expect(row.oll.case).toBe("OLL 15");
  });
});

describe("two steps", () => {
  test("the edges first, with one of the short algorithms for that", () => {
    const { unit, row } = made(`${chosen("oll", "OLL 45")} U ${chosen("oll", "OLL 21")}`);
    expect(unit("oll").alg).toMatchObject({ kind: "twoLook", did: "OLL 45" });
    expect(row.oll.steps).toBe(2);
    expect(unit("oll").mistakeMs).toBe(0);
  });
  test("any other algorithm after which the edges happen to be right was the wrong one, and its time a mistake", () => {
    // after OLL 5's algorithm all edges are right in several cases
    const found = ["", "U", "U2", "U'"].flatMap((a) => ["OLL 21", "OLL 22", "OLL 23", "OLL 24", "OLL 25", "OLL 26", "OLL 27"].map((n) => made(`${chosen("oll", "OLL 5")} ${a} ${chosen("oll", n)}`)));
    const other = found.filter((x) => x.unit("oll").alg?.kind === "misrecognition");
    expect(other.length).toBeGreaterThan(10);
    expect(found.filter((x) => x.unit("oll").alg?.kind === "twoLook" || x.row.oll.steps === 2)).toEqual([]);
    for (const x of other) expect(x.unit("oll").mistakeMs).toBeGreaterThan(500);
  });
});

describe("the right algorithm from the wrong side", () => {
  test("an OLL: named, a mistake, and not an algorithm nobody knows", () => {
    const { unit, faults, row, r, facts } = made(`U ${chosen("oll", "OLL 2")} U2 ${chosen("oll", "OLL 21")}`);
    expect(unit("oll").alg).toMatchObject({ kind: "wrongSide", finalCase: "OLL 21" });
    expect(unit("oll").case?.name).toBe("OLL 2");
    expect(faults("oll")).toEqual(["wrongSide"]);
    expect(row.slips.find((s) => s.stage === "oll")).toMatchObject({ kind: "alg", case: "OLL 2" });
    expect(buildVerdict({ rec: r, facts, earlier: [] }).bad[0].title).toBe("You did OLL 2 from the wrong side");
  });
});

describe("the last turn of the top beside a closing D", () => {
  test.each(["Ga", "Gb", "Gc", "Gd"])("%s with it is the whole algorithm still", (name) => {
    const alg = chosen("pll", name);
    expect(caseInfo("pll", name)).toBeDefined();
    for (const u of ["U", "U'", "U2"]) expect(compareAlg("pll", name, quartersOf(`${alg} ${u}`))?.full).toBe(true);
    for (const u of ["U", "U'", "U2"]) expect(compareAlg("pll", name, quartersOf(`${u} ${alg}`))?.full).toBe(true);
    const { row } = made(T_OLL, `${alg} U`);
    expect(row.pll).toMatchObject({ case: name, steps: 1 });
  });
});

describe("in words", () => {
  const alg = "r U r' R U R' U' r U' r'";
  test("the place by the turns before it, a long way in by the last four", () => {
    expect(placeWords({ alg, token: 0 })).toBe("");
    expect(placeWords({ alg, token: 3 })).toBe("after r U r'");
    expect(placeWords({ alg, token: 8 })).toBe("after … U R' U' r");
  });
  test("other turns, one left out, one taken back", () => {
    expect(slipWords({ right: "R U R' U'", made: "U R U' R'" }, "after r U r'")).toBe("you turned U R U' R' after r U r'. It is R U R' U'");
    expect(slipWords({ right: "U", made: "r' U r", leftOut: true }, "after R")).toBe("you left out the U after R");
    expect(slipWords({ right: "U", made: "U", back: true }, "after R")).toBe("you turned the U after R and took it back");
  });
});
