import { describe, expect, test } from "bun:test";
import { ALL_GRIPS, type Grip, GripTracker, IDENTITY_GRIP, gripOf, rotationBetween, heldTokens as cubecoreTokens } from "@wodzik/cubecore/bluetooth";
import type { RotationRecord } from "../types/solve";
import oll from "../algs/formatted_oll.json";
import pll from "../algs/formatted_pll.json";
import { seeded, turnedByHand } from "../testing/hands";
import { tokensOf } from "./algDrill/turns";
import { heldByAlgorithm, heldTurns, recordOf, regripsIn } from "./heldTurns";
import { rotationCount, displayItems, heldTokens } from "./solveRotations";

const YELLOW_UP = gripOf("D", "F");
type Made = ReturnType<typeof turnedByHand>;
/** As the app read it until December 2026: holds that settled, and a rotation near a turn. */
function before({ moves, track }: Made): string {
  const tracker = new GripTracker(35, 150);
  let start: Grip | null = null;
  const rotations: RotationRecord[] = [];
  for (const { t, q } of track) {
    const change = tracker.update(q, t);
    start ??= tracker.grip;
    if (change) rotations.push({ after: moves.filter((m) => m.relativeMs + 60 <= change.at).length, t: change.at, move: change.rotation });
  }
  const tokens = cubecoreTokens(moves.map((m) => ({ move: m.move, t: m.relativeMs })), start ? rotationBetween(IDENTITY_GRIP, start) : "", rotations);
  return displayItems(tokens, 0, moves.length).map((d) => d.move).join(" ");
}
function now({ moves, track }: Made, algs?: readonly string[]): string {
  const known = algs && heldByAlgorithm(algs, moves.map((m) => m.move), 0, "U")[0]?.known;
  const read = heldTurns({ track, moves, cross: "U", ...(known && { known }) })!;
  return displayItems(heldTokens({ moves: moves as never, ...recordOf(read, moves) })!, 0, moves.length).map((d) => d.move).join(" ");
}
/** As shown: half turns without a direction, two quarters as a half. */
const written = (alg: string) => {
  const out: string[] = [];
  for (const t of tokensOf(alg).map((x) => x.replace("2'", "2"))) {
    if (out.at(-1) === t && !t.includes("2")) out[out.length - 1] = `${t[0]}2`;
    else out.push(t);
  }
  return out.join(" ");
};
const isWide = (t: string) => /^[rlfbudMES]/.test(t);
/** How many two-layer turns and slices were read (`hit` of `wide`), and how many of the turns read as one were none. */
function compare(truth: string, read: string) {
  const [a, b] = [truth.split(" "), read.split(" ")];
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let [i, j, hit, wrong] = [0, 0, 0, 0];
  while (i < a.length && j < b.length)
    if (a[i] === b[j]) {
      if (isWide(a[i])) hit++;
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else if (isWide(b[j++])) wrong++;
  for (; j < b.length; j++) if (isWide(b[j])) wrong++;
  return { hit, wide: a.filter(isWide).length, wrong, plain: a.length - a.filter(isWide).length, whole: truth === read ? 1 : 0, of: 1 };
}
const all = [...oll, ...pll] as { algList: { alg: string }[] }[];
const algorithms = [...new Set(all.flatMap((c) => c.algList.map((v) => v.alg)))].filter((a) => tokensOf(a).every((t) => /^[RLUDFBrlfbudMESxyz](2'?|')?$/.test(t)) && !/^[xyzU]| [xyz]| U2 U| U U2/.test(a));
const WITH_WIDE = algorithms.filter((a) => tokensOf(a).some(isWide));
const PLAIN = algorithms.filter((a) => !tokensOf(a).some(isWide));

type Sum = ReturnType<typeof compare>;
const sum = (rows: Sum[]) => rows.reduce((a, r) => ({ hit: a.hit + r.hit, wide: a.wide + r.wide, wrong: a.wrong + r.wrong, plain: a.plain + r.plain, whole: a.whole + r.whole, of: a.of + r.of }));
/** Each algorithm between two turns of the top, `times` over, at 5 to 10 turns a second. */
function series(algs: readonly string[], how: "before" | "gyro" | "known", options: { times?: number; yaw?: number; wobble?: number } = {}): Sum {
  const random = seeded(4711);
  const rows: Sum[] = [];
  for (let k = 0; k < (options.times ?? 1); k++)
    for (const alg of algs) {
      const made = turnedByHand(["U", ...tokensOf(alg)], YELLOW_UP, { random, tps: 5 + random() * 5, yaw: (random() - 0.5) * 2 * (options.yaw ?? 15), wobble: options.wobble });
      rows.push(compare(written(`U ${alg}`), how === "before" ? before(made) : now(made, how === "known" ? [alg] : undefined)));
    }
  return sum(rows);
}

/** The same for the readings but for when: one turn, or a turn of the top and then the whole cube. */
const BOTH = [["d", "U y'"], ["d'", "U' y"], ["u", "D y"], ["u'", "D' y'"]] as const;
function tops(what: string, times: number) {
  const random = seeded(815);
  const pair = BOTH.find((x) => x.includes(what as never))!;
  let [asWritten, asOther] = [0, 0];
  for (let k = 0; k < times; k++) {
    const read = now(turnedByHand(["R", "U'", "R'", ...what.split(" "), "L'", "U", "L"], YELLOW_UP, { random, tps: 5 + random() * 5, yaw: 10 }));
    if (read === `R U' R' ${what} L' U L`) asWritten++;
    else if (read === `R U' R' ${pair.find((x) => x !== what)} L' U L`) asOther++;
    else if (process.env.HAND_NUMBERS && k < 40) console.log(what, "|", read);
  }
  return { asWritten, asOther };
}

// The numbers: HAND_NUMBERS=1 bun test src/logic/heldTurns.test.ts
if (process.env.HAND_NUMBERS) {
  const say = (name: string, r: Sum) => console.log(name.padEnd(34), `two-layer read ${((100 * r.hit) / Math.max(1, r.wide)).toFixed(1)}% of ${r.wide}, made up ${((100 * r.wrong) / r.plain).toFixed(2)} per 100 plain turns, whole algorithm right ${((100 * r.whole) / r.of).toFixed(1)}% of ${r.of}`);
  for (const [a, b] of BOTH) {
    const [r, q] = [tops(a, 300), tops(b, 300)];
    console.log(`${a}: ${r.asWritten} of 300 read so, ${r.asOther} as a turn and a y.   ${b}: ${q.asWritten} of 300 read so, ${q.asOther} as ${a}`);
  }
  for (const [name, o] of [["usual", {}], ["front 30 off", { yaw: 30 }], ["shaky", { wobble: 2 }]] as const)
    for (const how of ["before", "gyro", "known"] as const) {
      say(`${name}, ${how}, wide`, series(WITH_WIDE, how, { times: 4, ...o }));
      say(`${name}, ${how}, plain`, series(PLAIN, how, { times: 2, ...o }));
    }
}

describe("what the hands did", () => {
  test("two-layer turns in fast algorithms, told by the algorithm", () => {
    const r = series(WITH_WIDE.filter((_, i) => i % 8 === 0), "known");
    expect(r.hit / r.wide).toBeGreaterThan(0.95);
  });
  test("and by the gyroscope alone: far more than by holds that settle", () => {
    const some = WITH_WIDE.filter((_, i) => i % 8 === 0);
    const [was, is] = [series(some, "before"), series(some, "gyro")];
    expect(is.hit / is.wide).toBeGreaterThan(0.75);
    expect(is.hit).toBeGreaterThan(was.hit * 1.5);
  });
  test("nothing is made up where every turn is one of a side, not even by shaky hands", () => {
    expect(series(PLAIN.filter((_, i) => i % 4 === 0), "gyro", { wobble: 2 }).wrong).toBe(0);
  });
  test("d is a d, and a turn of the top with a y after it stays two things", () => {
    for (const [a, b] of BOTH) {
      expect(tops(a, 40).asOther).toBeLessThanOrEqual(4);
      expect(tops(b, 40).asOther).toBeLessThanOrEqual(4);
    }
  });
  test("a two-layer turn is one turn and no regrip", () => {
    const made = turnedByHand(tokensOf("f R U R' U' f' y R U R'"), YELLOW_UP, { random: seeded(3), tps: 6 });
    const read = recordOf(heldTurns({ ...made, cross: "U" })!, made.moves);
    const tokens = heldTokens({ moves: made.moves as never, ...read })!;
    expect(tokens.map((t) => t.move).join(" ")).toBe("f R U R' U' f' y R U R'");
    expect(rotationCount(tokens)).toBe(1);
    expect(regripsIn(read.rotations).map((r) => r.move)).toEqual(["y"]);
    expect(regripsIn(read.rotations)[0].ms).toBeGreaterThan(100);
  });
  test("a kind that is not wanted stays a turn of a side and a rotation", () => {
    const made = turnedByHand(["r", "U", "r'"], YELLOW_UP, { random: seeded(5), tps: 5 });
    const read = recordOf(heldTurns({ ...made, cross: "U" })!, made.moves);
    expect(heldTokens({ moves: made.moves as never, ...read }, { wide: [], slices: [] })!.map((t) => t.move).join(" ")).toBe("L x U L' x'");
  });
});

describe("what an algorithm says of the hold", () => {
  const moves = (tokens: string) => turnedByHand(tokensOf(tokens), YELLOW_UP, { random: seeded(8), tps: 6 }).moves.map((m) => m.move);
  test("f and F of the same shape are told apart, whatever the front", () => {
    const algs = ["F R U R' U' F'", "f R U R' U' f'"];
    for (const begin of ALL_GRIPS.filter((g) => g.face.D === "U")) {
      const { moves } = turnedByHand(tokensOf(`U2 ${algs[1]}`), begin, { random: seeded(8), tps: 6 });
      const known = heldByAlgorithm(algs, moves.map((m) => m.move), 0, "U")[0]?.known;
      expect(known.get(2)!.grip).toBe(begin.id);
      expect(known.get(3)!.grip).not.toBe(begin.id);
    }
  });
  test("two that are the same turns for the cube are both named", () => {
    expect(heldByAlgorithm(["L' U' L U L F' L' F", "r' F' r U r U' r' F"], moves("r' F' r U r U' r' F"), 0, "U")).toHaveLength(2);
  });
  test("another algorithm, or one not turned to its end, says nothing", () => {
    expect(heldByAlgorithm(["R U R' U R U2 R'"], moves("F R U R' U' F'"), 0, "U")).toEqual([]);
    expect(heldByAlgorithm(["R U R' U R U2 R'"], moves("R U R' U R"), 0, "U")).toEqual([]);
  });
});
