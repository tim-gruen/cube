import { describe, expect, test } from "bun:test";
import { FRAMES, formatMove, frameFor, parseAlg } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { heldMoves } from "../frameView";
import { type Flow, SPEED_TRIES, easierFront, flowAfter, flowTask, holdFirst, startFlow } from "./fingers";

const D = frameFor("D");
let id = 0;
/** `gap`: before each turn; `wait`: before the turn `stop`. */
function tried(turns: string, stop: number | null = null, gap = 150, wait = 800, over: Partial<TrainerAttempt> = {}): TrainerAttempt {
  let t = 0;
  const moves = turns.split(" ").map((move, i) => ({ move, timestamp: (t += i === stop ? wait : gap), relativeMs: t, phase: "active" as const }));
  id++;
  return { id: String(id), endedAt: id, type: "cross", face: "D", targetLength: 5, scramble: "", timeMs: t, moves, moveCount: moves.length, optimalLength: 5, overhead: 0, trainMode: "plan", isDNF: false, retry: true, frameId: D.id, ...over };
}

describe("the front", () => {
  test("B turns that go with another front: that front and its turns, the same on the cube", () => {
    const raw = "B' D B R' B";
    const front = easierFront(tried(raw))!;
    expect(front.tokens.some((t) => t[0] === "B")).toBe(false);
    expect(front.text).toMatch(/^With (green|blue|red|orange) in front your turns have no B\.$/);
    // Turned on the model: with that colour in front the letters do what was turned.
    const colour = front.front;
    const same = FRAMES.filter((f) => f.face.D === "D").filter((f) => {
      const turned = heldMoves(parseAlg(raw), f).map((m) => formatMove(m)).join(" ");
      return turned === front.tokens.join(" ");
    });
    expect(same.length).toBe(1);
    expect(same[0].id).toBe(front.frame.id);
    // Before another way, unless that one is clearly easier still.
    expect(holdFirst(front, null)).toBe(true);
    expect(holdFirst(front, { effort: front.effort - 0.4 })).toBe(true);
    expect(holdFirst(front, { effort: front.effort - 2 })).toBe(false);
    expect({ F: "green", B: "blue", R: "red", L: "orange" }[same[0].face.F as "F"]).toBe(colour);
  });
  test("held well, given up, or not read: nothing", () => {
    expect(easierFront(tried("R U R' F L"))).toBeNull();
    expect(easierFront(tried("B' D B R' B", null, 150, 800, { isDNF: true }))).toBeNull();
    expect(easierFront(tried("B' D B R' B", null, 150, 800, { frameId: -1 }))).toBeNull();
  });
  test("a cross that needs all four sides alike says nothing", () => {
    expect(easierFront(tried("R F L B"))).toBeNull();
  });
});

const T = "L' D' F' U' R'";
const play = (f: Flow, ...tries: TrainerAttempt[]) => {
  let at: Flow | null = f;
  return tries.map((a) => {
    const s = flowAfter(at!, a, 500);
    at = s.next;
    return s;
  });
};
const start = () => startFlow(tried(T, 3));

describe("until it flows", () => {
  test("slowly first: long gaps are no stop, one that stands out is", () => {
    expect(flowTask(start())).toBe(`Once slowly, without a stop: ${T}. The time does not count.`);
    expect(play(start(), tried(T, null, 900))[0]).toMatchObject({ good: true, next: { part: "speed" } });
    const [one, two] = play(start(), tried(T, 3, 600, 2000), tried(T, 3, 600, 2000));
    expect(one).toMatchObject({ good: false, why: "At turn 4, U' after F'.", next: { part: "slow", tries: 1 } });
    // Not for ever.
    expect(two.next?.part).toBe("speed");
  });
  test("two in a row at normal speed, and it is over", () => {
    const says = play(start(), tried(T, null, 700), tried(T), tried(T, 2), tried(T), tried(T));
    expect(says.map((s) => s.head)).toEqual(["Even", "No stop", "A stop", "No stop", "It flows"]);
    expect(says.at(-1)!.next).toBeNull();
  });
  test("a second stop at one place: only the turns around it", () => {
    const last = play(start(), tried(T, null, 700), tried(T, 3), tried(T, 3)).at(-1)!;
    expect(last).toMatchObject({ head: "The same place", good: false, next: null, practise: ["D'", "F'", "U'", "R'"] });
  });
  test("at most six tries at speed", () => {
    const long = "L' D' F' U' R' F D";
    const f = { ...startFlow(tried(long, 3)), part: "speed" as const };
    const says = play(f, tried(long, 1), tried(long), tried(long, 2), tried(long), tried(long, 3), tried(long));
    expect(says.length).toBe(SPEED_TRIES);
    expect(says.at(-1)).toMatchObject({ head: "Enough for now", good: null, next: null });
    expect(says.slice(0, -1).every((s) => s.next)).toBe(true);
  });
  test("other turns are said, twice is enough; given up is over", () => {
    const [one, two] = play(start(), tried("L' F' D' U' R'"), tried("L' F' D' U' R'"));
    expect(one).toMatchObject({ head: "Other turns", good: null, next: { others: 1, tries: 0 } });
    expect(two.next).toBeNull();
    expect(play(start(), tried(T, null, 150, 800, { isDNF: true }))[0].next).toBeNull();
  });
});
