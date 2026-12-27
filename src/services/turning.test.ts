import { expect, test } from "bun:test";
import "../testSetup";
import { FRAMES } from "@wodzik/cubecore/core";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { drillCase } from "../logic/caseStats";
import { analyse, readSolve } from "../logic/turnSpeed";
import { syntheticHistory } from "../testing/syntheticHistory";
import { algorithmFor, knownHolds } from "./turning";

const { solves } = syntheticHistory({ solves: 60, seed: 5 });

test("a last layer done with an algorithm of the app says how the cube was held", () => {
  const holds = solves.map((s) => knownHolds({ ...s, startRotation: undefined }));
  const all = holds.flat();
  expect(all.length).toBeGreaterThan(60);
  for (const h of all) expect(FRAMES[h.frame].face.D).toBe("U");
  const read = solves.flatMap((s, i) => readSolve({ ...s, startRotation: undefined }, holds[i]) ?? []);
  expect(analyse(read).used).toBeGreaterThan(35);
});

test("an algorithm of the user's to practise the turns in", () => {
  const a = algorithmFor(["R", "U'", "R'"])!;
  expect(a.tokens.slice(a.at, a.at + 3)).toEqual(["R", "U'", "R'"]);
  expect(getDefaultVariant(drillCase(a.kind, a.name)!)!.alg.replace(/[()]/g, "").split(/\s+/)[0][0]).toBe(a.tokens[0][0]);
});
