import { describe, expect, test } from "bun:test";
import { FRAMES, applyMoves, frameFor, invert, solvedState, toFaceTurns, toFaceletString, unreframe } from "@wodzik/cubecore/core";
import { OLL_CASES, PLL_CASES, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { type Cue, notThe, recognise, sidesOf, viewOf } from "./cues";

/**
 * The words are read again here, by rules of their own, against the cube's
 * stickers: a cue is not right because the code that made it says so.
 */
const OPP: Record<string, string> = { F: "B", B: "F", R: "L", L: "R" };
function isTrue(text: string, facelets: string, top = "yellow"): boolean {
  // the row of six as one sees it, from left to right
  const row = facelets.slice(18, 21) + facelets.slice(9, 12);
  const colours = new Set(row).size;
  const up = (k: number) => facelets[k] === "U";
  const edges = [1, 3, 5, 7].filter(up).join();
  const corners = [0, 2, 6, 8].filter(up).join();
  const Top = top[0].toUpperCase() + top.slice(1);

  const side = /^(Front|Right side|Both sides): (.*)$/.exec(text);
  if (side) {
    const sides = { Front: [0], "Right side": [3], "Both sides": [0, 3] }[side[1]]!;
    return sides.every((from) => {
      const [l, m, r] = row.slice(from, from + 3);
      const beside = (a: string, b: string, word: string) => (word === "opposite" ? OPP[a] === b : word === "adjacent" && a !== b && OPP[a] !== b);
      const [what, more] = side[2].split(", ");
      const [cl, cr] = from === 0 ? [up(18), up(20)] : [up(9), up(11)];
      switch (what) {
        case "3-bar":
          return row.slice(from, from + 3) === l.repeat(3);
        case "headlights":
          return l === r && l !== m && (!more || beside(m, l, more.replace(" colour between", "")));
        case "2-bar on the left":
          return l === m && m !== r && (!more || beside(r, m, more.replace(" colour beside it", "")));
        case "2-bar on the right":
          return m === r && l !== m && (!more || beside(l, m, more.replace(" colour beside it", "")));
        case "no two equal":
          if (more && !["corners opposite", "left two opposite", "right two opposite"].includes(more)) break;
          return l !== m && m !== r && l !== r && (!more || (more.startsWith("corners") ? OPP[l] === r : more.startsWith("left") ? OPP[l] === m : OPP[m] === r));
        case `${top} headlights`:
          return cl && cr;
        case `no ${top} corner`:
          return !cl && !cr;
        case `${top} on the left corner`:
          return cl && !cr;
        case `${top} on the right corner`:
          return cr && !cl;
      }
      throw new Error(`not understood: ${text}`);
    });
  }
  const turns = (from: number, to: number) => {
    for (let i = from; i <= to; i++) if (row[i] !== row[from + ((i - from) % 2)] || (i > from && row[i] === row[i - 1])) return false;
    return true;
  };
  const board = /^Checkerboard: (.*)$/.exec(text)?.[1];
  if (board) {
    const [from, to] = { "the four on the left": [0, 3], "the four in the middle": [1, 4], "the four on the right": [2, 5], "five, all but the far right one": [0, 4], "five, all but the far left one": [1, 5], "all six": [0, 5] }[board] ?? [-1, -1];
    // no longer than it says
    if (from >= 0) return turns(from, to) && !(from > 0 && turns(from - 1, to)) && !(to < 5 && turns(from, to + 1));
    if (board === "only three, round the corner") return (turns(1, 3) || turns(2, 4)) && ![0, 1, 2].some((i) => turns(i, i + 3));
  }
  switch (text) {
    case "Bookends":
      return row[0] === row[5];
    case "No bookends":
      return row[0] !== row[5];
    case "Only three colours":
      return colours === 3;
    case "All four colours":
      return colours === 4;
    case "The two on the far left again on the far right":
      return row.slice(0, 2) === row.slice(4);
    // OLL
    case `Dot: no ${top} edge`:
      return edges === "";
    case `${Top} cross`:
      return edges === "1,3,5,7";
    case `${Top} line, front to back`:
      return edges === "1,7";
    case `${Top} line, left to right`:
      return edges === "3,5";
    case `${Top} L, back left`:
      return edges === "1,3";
    case `${Top} L, back right`:
      return edges === "1,5";
    case `${Top} L, front left`:
      return edges === "3,7";
    case `${Top} L, front right`:
      return edges === "5,7";
    case `No ${top} corner on top`:
      return corners === "";
    case `All four corners ${top}`:
      return corners === "0,2,6,8";
  }
  const where = new RegExp(`^(One|Two) ${top} corners? on top, (.*)$`).exec(text);
  const places: Record<string, string> = { "back left": "0", "back right": "2", "front left": "6", "front right": "8", "both at the back": "0,2", "both in front": "6,8", "both on the left": "0,6", "both on the right": "2,8", "front right and back left": "0,8", "front left and back right": "2,6" };
  if (where && places[where[2]] && places[where[2]].split(",").length === (where[1] === "One" ? 1 : 2)) return corners === places[where[2]];
  throw new Error(`not understood: ${text}`);
}

const AUFS = ["", "U", "U2", "U'"];
const caseState = (alg: string) => applyMoves(solvedState(), invert(toFaceTurns(alg).moves));
/** Every last layer of the kind, from every side: for OLL with each PLL under it once. */
const pictures = {
  pll: PLL_CASES.flatMap((c) => AUFS.flatMap((a) => AUFS.map((b) => ({ name: c.id, state: caseState(`${a} ${c.alg} ${b}`) })))),
  oll: OLL_CASES.flatMap((c) => AUFS.flatMap((a) => PLL_CASES.map((p) => ({ name: c.id, state: caseState(`${a} ${c.alg} ${p.alg}`) })))),
};
const holds = (says: Cue["says"], facelets: string) => says.every((s) => isTrue(s.text, facelets));

for (const kind of ["pll", "oll"] as const)
  describe(kind.toUpperCase(), () => {
    const all = pictures[kind].map((p) => ({ ...p, facelets: toFaceletString(p.state) }));
    test("from every side: the right name, and a cue that is true", () => {
      for (const p of all) {
        expect((kind === "pll" ? recognizePll(p.state) : recognizeOll(p.state))?.id).toBe(p.name);
        const r = recognise(kind, viewOf(p.state))!;
        expect(r.name).toBe(p.name);
        for (const s of r.cue.says) if (!isTrue(s.text, p.facelets)) throw new Error(`${p.name}: ${s.text}`);
      }
    });
    test("no other case fits the cue, from any side", () => {
      const seen = new Map(all.map((p) => [recognise(kind, viewOf(p.state))!.cue.says.map((s) => s.text).join("|"), { name: p.name, says: recognise(kind, viewOf(p.state))!.cue.says }]));
      // the stickers in sight are all that counts: each picture once
      const each = [...new Map(all.map((p) => [viewOf(p.state).stickers.replace(kind === "oll" ? /[^U]/g : /x/g, "."), p])).values()];
      for (const { name, says } of seen.values()) for (const q of each) if (q.name !== name && holds(says, q.facelets)) throw new Error(`${name} and ${q.name}: ${says.map((s) => s.text).join(" + ")}`);
    });
    test("short enough to be looked for: one or two things at the sides, and a third only to count the colours", () => {
      for (const c of kind === "pll" ? PLL_CASES : OLL_CASES)
        for (const s of sidesOf(kind, c.id)) {
          const says = s.cue.says.map((x) => x.text);
          if (kind === "oll") {
            expect(says.length).toBeGreaterThanOrEqual(2);
            expect(says.length).toBeLessThanOrEqual(4);
          } else {
            expect(says.length).toBeGreaterThan(0);
            if (says.length > 2) expect([says.length, says[2]]).toEqual([3, "All four colours"]);
          }
          for (const t of says) expect(t.length).toBeLessThanOrEqual(60);
        }
    });
    test("told apart from one other case: true here, and there from no side", () => {
      const cases = kind === "pll" ? PLL_CASES : OLL_CASES;
      for (const c of cases)
        for (const s of sidesOf(kind, c.id)) {
          const here = all.find((p) => p.name === c.id && viewOf(p.state).stickers.replace(kind === "oll" ? /[^U]/g : /x/g, ".") === s.view.stickers.replace(kind === "oll" ? /[^U]/g : /x/g, "."))!;
          for (const d of cases) {
            if (d.id === c.id) continue;
            const says = notThe(kind, s.view, d.id)!;
            expect(holds(says, here.facelets)).toBe(true);
            for (const t of sidesOf(kind, d.id)) {
              // an OLL is only taken for one whose top looks the same
              if (kind === "oll" && says[0].at[0] > 8 && t.view.stickers.slice(0, 9) !== s.view.stickers.slice(0, 9)) continue;
              const f = `${t.view.stickers.slice(0, 9)}${t.view.stickers.slice(12)}......${t.view.stickers.slice(9, 12)}`;
              if (holds(says, f)) throw new Error(`${c.id} not ${d.id}: ${says.map((x) => x.text).join(" + ")}`);
            }
          }
        }
    });
  });

test("held with white down it reads the same, with the colour on top as asked", () => {
  const F = frameFor("U", "F");
  const s = unreframe(caseState("R U R' U' R' F R F'"), F);
  const r = recognise("oll", viewOf(s, F))!;
  expect(r.name).toBe("OLL 33");
  expect(r.cue.says[0].text).toBe("Yellow line, left to right");
  expect(recognise("oll", viewOf(s, F), "white")!.cue.says[0].text).toBe("White line, left to right");
});
test("an OLL with another top: the one thing on top that tells, not both", () => {
  const seen = sidesOf("oll", "OLL 46")[0].view;
  expect(notThe("oll", seen, "OLL 27")!.map((s) => s.text)).toEqual(["Yellow line, front to back"]);
});
test("whatever colour is on top and in front: the cue is true of what is seen, and names that colour", () => {
  for (const f of FRAMES)
    for (const kind of ["pll", "oll"] as const)
      for (const c of kind === "pll" ? PLL_CASES : OLL_CASES)
        for (const auf of AUFS) {
          const held = caseState(`${auf} ${c.alg}`);
          const r = recognise(kind, viewOf(unreframe(held, f), f), "red")!;
          expect(r.name).toBe(c.id);
          for (const s of r.cue.says) if (!isTrue(s.text, toFaceletString(held), "red")) throw new Error(`${c.id} ${f.id}: ${s.text}`);
        }
});
test("the stickers of a side cue are on that side", () => {
  for (const kind of ["pll", "oll"] as const)
    for (const c of kind === "pll" ? PLL_CASES : OLL_CASES)
      for (const { cue } of sidesOf(kind, c.id))
        for (const { text, at } of cue.says) {
          if (text.startsWith("Front")) expect(at.every((i) => i >= 9 && i < 12)).toBe(true);
          else if (text.startsWith("Right side")) expect(at.every((i) => i >= 12)).toBe(true);
          else if (kind === "oll") expect(at.every((i) => i < 9)).toBe(true);
        }
});
test("in the words cubers use", () => {
  const says = (name: string, auf = "") => sidesOf("pll", name).find((s) => s.auf === auf)!.cue.says.map((s) => s.text);
  expect(says("H")).toEqual(["Both sides: headlights, opposite colour between"]);
  expect(says("Z")).toEqual(["Checkerboard: all six"]);
  expect(says("F")).toEqual(["Checkerboard: the four in the middle", "Bookends"]);
  expect(says("Ja", "U")).toEqual(["Front: 3-bar", "Right side: 2-bar on the left"]);
  expect(says("Y")).toEqual(["Front: 2-bar on the left", "Right side: 2-bar on the right"]);
});
test("solved, or no last layer: nothing to say", () => {
  expect(recognise("pll", viewOf(solvedState()))).toBeNull();
  expect(notThe("pll", viewOf(caseState("M2 U' M2 U2 M2 U' M2")), "H")).toBeNull();
});
test("the two corners of each side sort the PLLs, as the steps say (logic/practice/howTo, pll-see)", () => {
  const kin = (a: string, b: string) => (a === b ? "same" : OPP[a] === b ? "opposite" : "adjacent");
  for (const p of pictures.pll) {
    const f = toFaceletString(p.state);
    const sides = [kin(f[18], f[20]), kin(f[9], f[11])];
    const group = sides.every((s) => s === "same") ? "same" : sides.every((s) => s === "opposite") ? "opposite" : "else";
    expect(group).toBe(/^[UHZ]/.test(p.name) ? "same" : /^[ENVY]/.test(p.name) ? "opposite" : "else");
  }
});
