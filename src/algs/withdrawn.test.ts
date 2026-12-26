import { beforeEach, describe, expect, test } from "bun:test";
import "../testSetup";
import { applyMoves, invert, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { recognizePll } from "@wodzik/cubecore/cfop";
import pllJson from "./formatted_pll.json";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { bundledCases, loadAlgGroup, stableVariantId } from "../services/algorithmStore";
import { isWithdrawn } from "./withdrawn";

/** The case an algorithm solves: what its inverse makes of a solved cube. */
const solves = (alg: string): string | null => {
  try {
    return recognizePll(applyMoves(solvedState(), invert(toFaceTurns(alg).moves)))?.id ?? null;
  } catch {
    return null; // not even a last-layer case
  }
};

describe("bundled PLLs", () => {
  beforeEach(() => localStorage.clear());

  test("every one offered solves its case", () => {
    const wrong = bundledCases("pll").flatMap((c) => c.algList.filter((v) => solves(v.alg) !== c.name).map((v) => `${c.name}: ${v.alg}`));
    expect(wrong).toEqual([]);
  });

  test("the withdrawn ones do not, and leave every other place as it was", () => {
    let out = 0;
    pllJson.forEach((raw, i) => {
      const offered = bundledCases("pll")[i].algList;
      raw.algList.forEach((v, j) => {
        const at = offered.find((o) => o.legacyId === `pll-${i}-${j}`);
        if (isWithdrawn(raw.name, v.alg)) {
          out++;
          expect(solves(v.alg)).not.toBe(raw.name);
          expect(at).toBeUndefined();
        } else expect(at?.alg).toBe(v.alg);
      });
    });
    expect(out).toBe(2);
  });

  const ua = pllJson.findIndex((c) => c.name === "Ua");
  const bad = pllJson[ua].algList.find((v) => isWithdrawn("Ua", v.alg))!.alg;
  const fallsBack = () => {
    const c = loadAlgGroup("pll")[ua];
    expect(c.algList.some((v) => isWithdrawn("Ua", v.alg))).toBe(false);
    expect(getDefaultVariant(c)?.id).toBe(getDefaultVariant(bundledCases("pll")[ua])!.id);
  };

  test("whoever chose one gets the default", () => {
    localStorage.setItem("alg_group_pll", JSON.stringify({ v: 2, defaults: { Ua: stableVariantId("Ua", bad) } }));
    fallsBack();
  });

  test("nor does it come back from an old full copy", () => {
    const full = pllJson.map((c, i) => ({ ...c, algList: c.algList.map((v, j) => ({ ...v, id: `pll-${i}-${j}`, isDefault: i === ua ? v.alg === bad : v.isDefault, times: [], learningStatus: "not-started" })) }));
    localStorage.setItem("alg_group_pll", JSON.stringify({ full }));
    fallsBack();
  });
});
