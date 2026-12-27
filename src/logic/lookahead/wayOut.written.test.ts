import { describe, expect, test } from "bun:test";
import { FRAMES, applyMoves, checks, formatAlg, formatMove, invert, parseAlg, simplify, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { gripOf } from "@wodzik/cubecore/bluetooth";
import { seeded, turnedByHand } from "../../testing/hands";
import { advance, crossTurns, followHand, inHand, wayOut } from "./wayOut";

const frame = FRAMES.find((f) => f.face.D === "U" && f.face.F === "F")!;
const reported = (written: string) => simplify(toFaceTurns(written).moves).map(formatMove);

/** The way turned on a cube held in `front`, one report after the other: what is said before each. */
function said(written: string, front: "F" | "R", turns: string[]) {
  const grip = gripOf("D", front);
  const made = turnedByHand(turns, grip, { random: seeded(4), tps: 5 }).moves;
  let left = reported(written);
  const out: string[] = [];
  for (const m of [null, ...made]) {
    if (m) left = crossTurns(frame, [m]).reduce<string[]>((t, x) => advance(t, x), left);
    out.push(inHand({ written }, left, frame, grip)?.tokens.join(" ") ?? left.join(" "));
  }
  return out;
}

describe("the way out as the hands turn it", () => {
  test("after an f the next turn is the R it is written as, not the U it is for the cube", () => {
    expect(said("U f R f'", "F", ["U", "f", "R", "f'"])).toEqual(["U f R f'", "f R f'", "R f'", "f'", ""]);
  });
  test("held with another side in front the letters are those of that hand", () => {
    expect(said("U f R f'", "R", ["U", "r", "B", "r'"])).toEqual(["U r B r'", "r B r'", "B r'", "r'", ""]);
  });
  test("a wrong turn is taken back first, a half turn may be begun", () => {
    expect(said("f R2 f'", "F", ["f", "U", "U'", "R", "R", "f'"])).toEqual(["f R2 f'", "R2 f'", "U' R2 f'", "R2 f'", "R f'", "f'", ""]);
  });
  test("the whole cube turned in the middle: the letters go with it", () => {
    const way = { written: "U f R f'" };
    const [front, right] = [gripOf("D", "F"), gripOf("D", "R")];
    const left = reported("U f R f'");
    expect(followHand(way, left, frame, front, right)).toMatchObject({ hand: { tokens: ["U", "r", "B", "r'"] }, from: { id: right.id } });
    expect(followHand(way, left, frame, front, front).from.id).toBe(front.id);
  });
  test("a way with two-layer turns is kept as it is written, and is the same turns", () => {
    // F2L 1 at the back right: f R' f'
    const start = applyMoves(solvedState(), formatAlg(invert(toFaceTurns("f R' f'").moves)));
    const way = wayOut(start, checks.solvedPairs(start) as never, "BR")!;
    expect(way.written).toBe("f R' f'");
    expect(reported(way.written!).join(" ")).toBe(way.tokens.join(" "));
    expect(parseAlg(way.tokens.join(" ")).length).toBe(3);
  });
});
