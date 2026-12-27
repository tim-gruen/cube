import { describe, expect, test } from "bun:test";
import { applyMoves, encodeState, frameFor, solvedState } from "@wodzik/cubecore/core";
import { seededRandom } from "@wodzik/cubecore/solve";
import type { TrainerAttempt } from "../../types/trainer";
import { DEFAULT_PASS_MARK, advice, stopText, verdict } from "./passMark";
import { habits } from "./habits";
import { stepResults } from "./progression";
import { shortScramble } from "./shortScramble";
import { aroundStop, stopOf, stopStory } from "./stops";

const D = frameFor("D");
const CASE = applyMoves(solvedState(), "R U F D L");
let id = 0;
/** `stop`: the raw turn it waited before. */
function tried(turns: string, stop: number | null, over: Partial<TrainerAttempt> = {}): TrainerAttempt {
  let t = 0;
  const moves = turns.split(" ").map((move, i) => ({ move, timestamp: (t += i === stop ? 800 : 150), relativeMs: t, phase: "active" as const }));
  const ms = Math.max(...moves.slice(1).map((m, i) => m.timestamp - moves[i].timestamp));
  id++;
  return { id: String(id), endedAt: id, type: "cross", face: "D", targetLength: 5, scramble: "", timeMs: t, moves, moveCount: moves.length, optimalLength: 5, overhead: 0, trainMode: "plan", difficulty: "auto", passed: ms <= 500, longestPauseMs: ms, isDNF: false, caseState: encodeState(CASE)!, frameId: D.id, ...over };
}
const story = (list: TrainerAttempt[]) => stopStory(list.at(-1)!, list, 500);
const again = { retry: true };
const says = (list: TrainerAttempt[]) => advice(list.at(-1)!, DEFAULT_PASS_MARK, false, story(list));

describe("a stop", () => {
  test("one has a place and a length, and no cause", () => {
    const list = [tried("L' D' F' U' R'", 3)];
    expect(stopText(list[0], 500)).toBe("You stopped for 0.8 s at turn 4");
    expect(story(list)?.kind).toBe("once");
    expect(says(list)).toBe("Your turns again. Does it stop there once more?");
  });
  test("three at the same turn of the same turns are the hands; two are not yet", () => {
    const list = [tried("L' D' F' U' R'", 3), tried("L' D' F' U' R'", 3, again)];
    expect(story(list)?.kind).toBe("again");
    expect(says(list)).toBe("Again at turn 4. The same turns once more: a third stop there means it is your hands.");
    list.push(tried("L' D' F' U' R'", 3, again));
    expect(story(list)).toMatchObject({ kind: "hands", first: { id: list[0].id } });
    expect(says(list)).toBe("Three stops at turn 4, U' after F'. That is your hands. Practise those turns.");
    expect(aroundStop(stopOf(list[2])!)).toEqual(["D'", "F'", "U'", "R'"]);
  });
  test("other turns, another place, or another case say nothing", () => {
    const first = [tried("L' D' F' U' R'", 3), tried("L' D' F' U' R'", 3, again)];
    expect(story([...first, tried("L' D' F' U' R'", 2, again)])?.kind).toBe("once");
    expect(story([...first, tried("L' F' D' U' R'", 3, again)])?.kind).toBe("once");
    expect(story([...first, tried("L' D' F' U' R'", 3, { ...again, caseState: encodeState(solvedState())! })])?.kind).toBe("once");
    expect(story([...first, tried("L' D' F' U' R'", 3)])?.kind).toBe("once");
  });
  test("a short scramble brings other pieces with the same cross: it is the same case", () => {
    const other = shortScramble(applyMoves(solvedState(), "U2 R2 U R2 B L2"), D, 5, { like: CASE, random: seededRandom(3) }).state;
    expect(encodeState(other)).not.toBe(encodeState(CASE));
    expect(story([tried("L' D' F' U' R'", 3), tried("L' D' F' U' R'", 3, { ...again, caseState: encodeState(other)! })])?.kind).toBe("again");
  });
  test("gone the next time is said, without a why", () => {
    const list = [tried("L' D' F' U' R'", 3), tried("L' D' F' U' R'", null, again)];
    expect(story(list)?.kind).toBe("gone");
    expect(verdict(list[1], DEFAULT_PASS_MARK, story(list)).why).toBe("No stop any more, the shortest way.");
  });
  test("inside a half turn it is the hands at once", () => {
    const a = tried("L' D R R U'", 3);
    expect(stopText(a, 500)).toBe("Turn 3, R2, got stuck halfway for 0.8 s");
    expect(says([a])).toBe("That was your hands, not the plan. Do it as one movement.");
  });
  test("the letters are those the cube was held with, where it says so", () => {
    const front = tried("L' D' F' U' R'", 3, { startRotation: "y", rotations: [] });
    expect(stopOf(front)!.turns).toEqual(["B'", "D'", "L'", "U'", "F'"]);
  });
  test("held up by the hands, the first try counts as planned", () => {
    const list = [tried("L' D' F' U' R'", 3), tried("L' D' F' U' R'", 3, again), tried("L' D' F' U' R'", 3, again)];
    const at = { length: 5, limit: 0, since: 0 };
    const scope = { type: "cross", variant: "", virtual: false, trainMode: "plan" } as const;
    expect(stepResults(list.slice(0, 2), scope, at, DEFAULT_PASS_MARK)).toEqual([false]);
    expect(stepResults(list, scope, at, DEFAULT_PASS_MARK)).toEqual([true]);
    // Too long as well: not the hands alone.
    expect(stepResults(list.map((a) => ({ ...a, overhead: 3 })), scope, at, DEFAULT_PASS_MARK)).toEqual([false]);
  });
});

test("over many crosses: the same two turns are the hands, and nothing is found where stops come anywhere", () => {
  const random = seededRandom(5);
  const F = ["U", "R", "F", "D", "L", "B"];
  const cross = (hands: boolean) => {
    const turns: string[] = [];
    while (turns.length < 6) {
      const f = F[Math.floor(random() * 6)];
      if (turns.at(-1)?.[0] !== f && !(turns.length && "UD RL FB".split(" ").some((o) => o.includes(f) && o.includes(turns.at(-1)![0])))) turns.push(f + (random() < 0.5 ? "'" : ""));
    }
    if (random() < 0.4) turns.splice(2, 2, "D", "F");
    const at = turns.findIndex((t, i) => t === "F" && turns[i - 1] === "D");
    const stop = hands ? (at > 0 && random() < 0.8 ? at : null) : random() < 0.4 ? 1 + Math.floor(random() * 5) : null;
    return tried(turns.join(" "), stop);
  };
  const found = habits(Array.from({ length: 50 }, () => cross(true)), DEFAULT_PASS_MARK);
  expect(found.map((h) => h.id)).toContain("stops-pair");
  expect(found.find((h) => h.id === "stops-pair")!.text).toMatch(/^\d+ of \d+ stops were at . after .\. Practise that, or hold the cube another way\.$/);
  let spoke = 0;
  for (let i = 0; i < 200; i++) if (habits(Array.from({ length: 50 }, () => cross(false)), DEFAULT_PASS_MARK).some((h) => h.id === "stops-pair")) spoke++;
  expect(spoke).toBeLessThan(6);
});
