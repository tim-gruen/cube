import { describe, expect, test } from "bun:test";
import { FRAMES } from "@wodzik/cubecore/core";
import { heldMove } from "../algDrill/hold";
import { fingering, handStep, kindOf } from "./fingers";
import { type Judged, STEPS, judgeRep, partAt, saySet, stepAfter } from "./judge";
import { repLine, tryLine } from "./line";
import { type Rep, Repeater } from "./reps";

const HOME = FRAMES[0];
/** Turns with the time before each. */
function play(r: Repeater, turns: readonly (readonly [string, number])[], from = 1000): Rep[] {
  let at = from;
  return turns.flatMap(([m, gap]) => r.push(m, (at += gap)) ?? []);
}
const even = (text: string, gap = 200) => text.split(" ").map((m) => [m, gap] as const);
const SEQ = ["R", "U'", "R'"];

describe("repetitions out of the turns", () => {
  test("one after the other, with nothing between them", () => {
    const reps = play(new Repeater(SEQ, HOME), even("R U' R' R U' R' R U' R'"));
    expect(reps.map((r) => r.gaps)).toEqual([[200, 200], [200, 200], [200, 200]]);
    expect(reps.every((r) => r.slip === null && r.over === null && !r.blind)).toBe(true);
  });
  test("half turns come as two quarters, either way round", () => {
    for (const q of ["U", "U'"]) {
      const [rep] = play(new Repeater(["R", "U2", "R'"], HOME), [["R", 200], [q, 150], [q, 100], ["R'", 200]]);
      expect(rep.gaps).toEqual([250, 200]);
      expect(rep.inner).toEqual([null, 100, null]);
    }
  });
  test("a wrong turn ends it, and nothing has to be undone", () => {
    const reps = play(new Repeater(["R", "U", "R'", "U'"], HOME), even("R U R' F R U R' U'"));
    expect(reps.map((r) => r.slip)).toEqual([3, null]);
  });
  test("one right turn before a wrong one is no try", () => {
    expect(play(new Repeater(SEQ, HOME), even("R F D R U' R'")).map((r) => r.slip)).toEqual([null]);
  });
  test("a turn too far and back is seen, and is no wrong turn", () => {
    const [rep] = play(new Repeater(SEQ, HOME), even("R U' U' U R'", 100));
    expect(rep.slip).toBeNull();
    expect(rep.over).toBe(1);
    expect(rep.gaps).toEqual([300, 100]);
  });
  test("the hand going back with the first turn: it begins with the last of them", () => {
    const reps = play(new Repeater(SEQ, HOME), even("R U' R' R' R R U' R'"));
    expect(reps.map((r) => r.slip)).toEqual([null, null]);
    expect(reps[1].gaps).toEqual([200, 200]);
  });
  test("turns of one packet have no times: such a one is blind", () => {
    expect(play(new Repeater(SEQ, HOME), [["R", 200], ["U'", 0], ["R'", 200]])[0].blind).toBe(true);
    expect(play(new Repeater(SEQ, HOME), even("R U' R' R U' R'").map(([m, g], i) => [m, i === 3 ? 0 : g] as const)).map((r) => r.blind)).toEqual([false, false]);
  });
  test("put down in the middle: forgotten", () => {
    expect(play(new Repeater(SEQ, HOME), [["R", 200], ["U'", 200], ["R'", 9000], ["R", 200], ["U'", 200], ["R'", 200]])).toHaveLength(1);
  });
  test("any side in front, also changed on the way", () => {
    const yellowTop = FRAMES.filter((f) => f.face.D === "U");
    const [a, b] = yellowTop;
    const reported = (f: (typeof FRAMES)[number], text: string) => text.split(" ").map((m) => [["U", "U'", "D", "D'", "R", "R'", "L", "L'", "F", "F'", "B", "B'"].find((x) => heldMove(x, f) === m)!, 200] as const);
    const r = new Repeater(["R", "U", "R'", "U'"], a);
    const reps = play(r, [...reported(b, "R U R' U'"), ...reported(b, "R U R' U'"), ...reported(a, "R U R' U'"), ...reported(a, "R U R' U'")]);
    expect(reps.filter((x) => x.slip === null)).toHaveLength(4);
    expect(r.frame.id).toBe(a.id);
  });
  test("opposite sides in either order", () => {
    expect(play(new Repeater(["R", "L'", "U"], HOME), even("L' R U")).map((x) => x.slip)).toEqual([null]);
  });
});

const rep = (gaps: number[], more: Partial<Rep> = {}): Rep => {
  const times = gaps.reduce((a, g) => [...a, a.at(-1)! + g], [0]);
  return { times, gaps, inner: times.map(() => null), slip: null, over: null, blind: false, ...more };
};
const OWN = [150, 150];

describe("one repetition", () => {
  test("slow: only evenness counts, and a half turn may take longer", () => {
    expect(judgeRep(rep([700, 760]), SEQ, "slow", OWN).passed).toBe(true);
    expect(judgeRep(rep([700, 1300]), SEQ, "slow", OWN)).toEqual({ passed: false, late: 2, split: false });
    expect(judgeRep(rep([500, 800, 500]), ["R", "U2", "R'", "U'"], "slow", [150, 200, 150]).passed).toBe(true);
  });
  test("faster: within the step of the user's own time", () => {
    expect(judgeRep(rep([260, 260]), SEQ, "faster", OWN, 0).passed).toBe(true);
    expect(judgeRep(rep([260, 260]), SEQ, "faster", OWN, 1).passed).toBe(false);
    expect(judgeRep(rep([150, 160]), SEQ, "faster", OWN, STEPS.length - 1).passed).toBe(true);
  });
  test("a few hundredths are not a late turn", () => {
    expect(judgeRep(rep([80, 135]), SEQ, "faster", OWN, 3).late).toBeNull();
  });
  test("a half turn in two goes is one, where that is what is practised", () => {
    const two = rep([600, 500], { inner: [null, 420, null] });
    expect(judgeRep(two, ["R", "U2", "R'"], "slow", OWN, 0, 150)).toMatchObject({ passed: false, split: true });
    expect(judgeRep(two, ["R", "U2", "R'"], "slow", OWN).split).toBe(false);
  });
  test("wrong or too far never passes", () => {
    expect(judgeRep(rep([150], { slip: 2 }), SEQ, "slow", OWN).passed).toBe(false);
    expect(judgeRep(rep([150, 150], { over: 1 }), SEQ, "slow", OWN).passed).toBe(false);
  });
});

test("two good ones: a step on, two bad ones: a step back", () => {
  expect(stepAfter([true, true])).toBe(1);
  expect(stepAfter([true, false, true, false])).toBe(0);
  expect(stepAfter([true, true, true, true, false, false])).toBe(1);
  expect(stepAfter(Array(20).fill(true))).toBe(STEPS.length - 1);
});
test("ten slow, fifteen faster, five in an algorithm", () => {
  const parts = (inside: boolean) => Array.from({ length: 30 }, (_, n) => partAt(n, inside));
  expect(parts(true).filter((p) => p === "inside")).toHaveLength(5);
  expect(parts(false).filter((p) => p === "faster")).toHaveLength(20);
});

describe("one thing after a set", () => {
  const kind = () => "trigger" as const;
  const say = (reps: Rep[], k: Parameters<typeof saySet>[2] = kind, tokens: readonly string[] = ["R", "U", "R'", "U'"], own = [150, 150, 150]) => {
    const all: { rep: Rep; judged: Judged }[] = reps.map((r) => ({ rep: r, judged: judgeRep(r, tokens, "slow", own) }));
    return saySet(all, tokens, k);
  };
  const good = Array(6).fill(rep([400, 420, 400]));
  test("the same turn late again and again", () => {
    const s = say([...good, ...Array(4).fill(rep([400, 900, 400]))]);
    expect(s).toMatchObject({ what: "late", turn: 2 });
    expect(s.text).toStartWith("You wait before R' in 4 of 10.");
  });
  test("slowing down at the end", () => expect(say([...good, ...Array(4).fill(rep([400, 400, 900]))]).text).toContain("Go through to the last turn"));
  test("uneven, but nowhere in particular", () => expect(say([...good, rep([900, 400, 400]), rep([400, 900, 400]), rep([400, 400, 900]), rep([900, 400, 400])]).what).toBe("uneven"));
  test("wrong turns come first", () => expect(say([...good, ...Array(3).fill(rep([400], { slip: 2 })), rep([400, 900, 400])]).what).toBe("slips"));
  test("too far", () => expect(say([...good, ...Array(4).fill(rep([400, 420, 400], { over: 1 }))])).toMatchObject({ what: "over", turn: 1 }));
  test("fine", () => expect(say([...good, ...good]).text).toBe("Even in 12 of 12."));
  test("no typography the site does not use", () => {
    for (const s of [say([...good, ...Array(4).fill(rep([400, 900, 400]))]), say(Array(5).fill(rep([400, 420, 400], { over: 1 })))]) expect(s.text).not.toMatch(/→|·|—|undefined/);
  });
});

describe("the drawing", () => {
  test("an even one is solid, a late turn a hole with its time", () => {
    const should = [200, 200];
    expect(repLine([0, 200, 400], should, "red").every((p) => p.colour)).toBe(true);
    const late = repLine([0, 200, 700], should, "red", SEQ);
    const holes = late.filter((p) => !p.colour);
    expect(holes).toHaveLength(1);
    expect(holes[0]).toMatchObject({ label: "0.3 s" });
    expect(holes[0].to - holes[0].from).toBe(300);
  });
  test("any try of an algorithm", () => {
    expect(tryLine([0, 100], "red")).toEqual([]);
    expect(tryLine([0, 150, 300, 450, 1200, 1350], "red").filter((p) => !p.colour)).toHaveLength(1);
  });
});

describe("fingers", () => {
  test("every turn has one", () => {
    for (const f of "URFDLB") for (const by of ["", "'", "2"]) expect(fingering([f + by])[0].who).not.toBe("");
  });
  test("the kind goes by the turn that is hard", () => {
    expect(kindOf(["R", "U'", "R'"])).toBe("trigger");
    expect(kindOf(["R'", "D'", "R"])).toBe("bottom");
    expect(kindOf(["B", "U", "B'"])).toBe("back");
    expect(kindOf(["R", "L'", "U"])).toBe("hands");
    expect(kindOf(["U2"], "double")).toBe("double");
  });
  test("steps are short sentences", () => {
    for (const k of ["double", "back", "bottom", "front", "hands", "trigger"] as const) for (const t of "URFDLB") expect(handStep(k, t).length).toBeLessThan(190);
  });
});
