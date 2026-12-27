/** Every sentence is held against the turns: the general ones for all 190 080 crosses, the ones about a cross for a shortest way of each. */

import { describe, expect, test } from "bun:test";
import { applyMoves, encodeState, reframe, solvedState, unreframe } from "@wodzik/cubecore/core";
import { type CrossState, B, D, EDGES, F, L, R, TOKENS, bottomOffset, crossKey, faceOf, isCrossDone, isHalf, isOpposite, readCross, turn } from "../crossCoach/crossModel";
import { BOTTOM_COLOURS, frameForBottom } from "../trainerCatalog";
import { type Idea, ideaOf } from "./ideas";
import { seenIdea } from "./seen";
import { crossTable } from "./shortScramble";

/** Leaves white-green at the bottom, turned over. */
const FLIPPED = "F R D F";
const NAMES = ["white-red", "white-green", "white-orange", "white-blue"];
const SIDES = ["yellow", "red", "green", "white", "orange", "blue"];
const inMiddle = (v: number) => v >> 1 >= 8;
const onTop = (v: number) => v >> 1 <= 3;
const onBottom = (v: number) => !inMiddle(v) && !onTop(v);
const all = (): CrossState[] => crossTable().byLength.flat();

/** One shortest way: always the first turn that comes closer. */
function shortest(s: CrossState): number[] {
  const { distance } = crossTable();
  const way: number[] = [];
  while (!isCrossDone(s)) {
    const m = TOKENS.findIndex((_, i) => distance[crossKey(turn(s, i))] < distance[crossKey(s)]);
    way.push(m);
    s = turn(s, m);
  }
  return way;
}

describe("what the sentences say in general", () => {
  test("no turn of the bottom and no half turn of a side puts a wrongly turned edge right", () => {
    for (const s of all())
      for (const e of EDGES) {
        if (inMiddle(s[e]) || s[e] % 2 === 0) continue;
        for (let m = 0; m < 18; m++) if (faceOf(m) === D || (isHalf(m) && faceOf(m) % 3 !== 0)) if (bottomOffset(turn(s, m), e) !== null) throw new Error(`${s} ${TOKENS[m]}`);
      }
  });
  test("a half turn puts an edge that is on top the right way round straight in", () => {
    for (let v = 0; v < 8; v += 2) {
      const ends = [R, F, L, B].map((f) => turn([v, v, v, v], f * 3 + 1)[0]);
      expect(ends.filter((x) => onBottom(x) && x % 2 === 0)).toHaveLength(1);
    }
  });
  test("out of the middle layer exactly one turn puts an edge in the right way round", () => {
    for (let v = 16; v < 24; v++) expect(TOKENS.filter((_, m) => bottomOffset(turn([v, v, v, v], m), 0) !== null)).toHaveLength(1);
  });
  test("no turn of the bottom puts right two edges beside each other that have changed places; opposite ones it does", () => {
    for (const s of all())
      for (const [a, b] of [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]) {
        if (s[a] >> 1 !== 4 + b || s[b] >> 1 !== 4 + a) continue;
        const right = [0, 1, 2].some((q) => bottomOffset(turn(s, D * 3 + q), a) !== null && bottomOffset(turn(s, D * 3 + q), a) === bottomOffset(turn(s, D * 3 + q), b));
        if (right !== (b === a + 2 && s[a] % 2 === 0 && s[b] % 2 === 0)) throw new Error(`${s}`);
      }
  });
  test("opposite sides never get in each other's way", () => {
    for (const s of all())
      for (const [x, y] of [[R, L], [F, B]])
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++) if (crossKey(turn(turn(s, x * 3 + i), y * 3 + j)) !== crossKey(turn(turn(s, y * 3 + j), x * 3 + i))) throw new Error(`${s}`);
  });
});

/** Throws when a sentence says something the turns do not do. */
function check(start: CrossState, moves: readonly number[], idea: Idea): void {
  const states = [start];
  for (const m of moves) states.push(turn(states.at(-1)!, m));
  const claim = (ok: boolean, what: string) => {
    if (!ok) throw new Error(`${what}: "${idea.see} ${idea.text}" for ${start}, ${moves.map((m) => TOKENS[m]).join(" ")}`);
  };
  const edge = (name: string) => NAMES.findIndex((n) => n.toLowerCase() === name.toLowerCase());
  /** After this turn only the bottom moves it, and it ends at home: it is in. */
  const goesIn = (e: number, i: number) => states[i][e] !== states[i + 1][e] && moves.slice(i + 1).every((m, k) => faceOf(m) === D || states[i + 1 + k][e] === states[i + 2 + k][e]);
  const words = /^(\S+) (?:takes it (into the middle layer|(?:up )?to the top)|brings it over the (\w+) side|(puts it in))$/;
  const all = `${idea.see} ${idea.text}`;
  const first = all.match(/^White-\w+/)?.[0] ?? "";
  const [e, other] = idea.edges;

  if (idea.kind === "flipped-bottom") claim(onBottom(start[e]) && start[e] % 2 === 1 && edge(first) === e, "where it is");
  if (idea.kind === "flipped-top") claim(onTop(start[e]) && start[e] % 2 === 1 && edge(first) === e, "where it is");
  if (idea.kind === "swapped") claim(start[e] >> 1 === 4 + other && start[other] >> 1 === 4 + e, "in each other's places");
  if (idea.kind === "flipped-bottom" || idea.kind === "flipped-top" || idea.kind === "swapped") {
    const goes = idea.kind === "swapped" ? edge(all.match(/so (white-\w+) comes out first/)![1]) : e;
    let i = 0;
    const [told, also] = [idea.text.split(": ")[1].split(". ")[0].replace(/\.$/, ""), idea.text.match(/(\S+) puts (white-\w+) in as well/)];
    for (const clause of told.split(", ")) {
      const [, token, where, side, isIn] = clause.match(words) ?? [];
      claim(!!token, `cannot be read: ${clause}`);
      while (i < moves.length && (states[i][goes] === states[i + 1][goes] || faceOf(moves[i]) === D)) i++;
      claim(TOKENS[moves[i]] === token, `the turn ${token}`);
      const at = states[i + 1][goes];
      if (where) claim(where.includes("middle") ? inMiddle(at) : onTop(at), clause);
      if (side) claim(onTop(at) && SIDES[[R, F, L, B][at >> 1]] === side, clause);
      if (isIn) claim(goesIn(goes, i), clause);
      i++;
    }
    claim(told.endsWith("puts it in"), "told to the end");
    if (also) claim(moves.some((m, k) => TOKENS[m] === also[1] && goesIn(edge(also[2]), k)), "as well");
    if (idea.kind === "swapped") {
      const leaves = (x: number) => moves.findIndex((m, k) => faceOf(m) !== D && states[k][x] !== states[k + 1][x]);
      const stays = goes === e ? other : e;
      claim(leaves(goes) >= 0 && (leaves(stays) < 0 || leaves(goes) <= leaves(stays)), "comes out first");
    }
  }
  if (idea.kind === "together") {
    const i = idea.at;
    claim(isOpposite(moves[i], moves[i + 1]) && goesIn(e, i) && goesIn(other, i + 1) && all.includes(`${TOKENS[moves[i]]} puts one in, ${TOKENS[moves[i + 1]]} the other`), "together");
  }
  if (idea.kind === "along") {
    const i = idea.at;
    const last = moves.findIndex((_, k) => goesIn(other, k));
    claim(goesIn(e, i) && inMiddle(states[i + 1][other]) && !inMiddle(states[i][other]) && all.endsWith(`where ${TOKENS[moves[last]]} puts it in.`), "along");
    claim(states.slice(i + 1, last + 1).every((s) => inMiddle(s[other])), "straight from the middle layer");
  }
  if (idea.kind === "bottom-turn") {
    const i = idea.at;
    claim(faceOf(moves[i]) === D, "a turn of the bottom");
    if (idea.text.startsWith("That is good enough")) {
      const offs = idea.edges.map((x) => bottomOffset(states[i], x));
      claim(offs.every((o) => o !== null && o !== 0 && o === offs[0]) && idea.edges.every((x) => states[i + 1][x] === 8 + 2 * x), "match each other, then home");
    } else {
      claim(goesIn(e, i + 1), "straight in");
      const without = turn(states[i], moves[i + 1]);
      claim(bottomOffset(without, e) !== null && bottomOffset(without, e) !== bottomOffset(without, other), "not at its own place without it");
    }
  }
}

describe("what they say about a cross", () => {
  test("holds for a shortest way of every one of them", () => {
    const seen: Record<string, number> = {};
    let longest = 0;
    for (const s of all()) {
      if (isCrossDone(s)) continue;
      const way = shortest(s);
      const idea = ideaOf(s, way, NAMES, SIDES);
      seen[idea?.kind ?? "none"] = (seen[idea?.kind ?? "none"] ?? 0) + 1;
      if (!idea) continue;
      longest = Math.max(longest, idea.see.length + idea.text.length);
      check(s, way, idea);
    }
    expect(Object.keys(seen).sort()).toEqual(["along", "bottom-turn", "flipped-bottom", "flipped-top", "none", "swapped", "together"]);
    // Nothing to say is the exception, and what is said can be read in one go.
    expect(seen.none / 190_080).toBeLessThan(0.12);
    expect(longest).toBeLessThan(260);
  }, 240_000);
  test("the check itself notices a wrong turn", () => {
    const s = readCross(applyMoves(solvedState(), FLIPPED))!;
    const way = shortest(s);
    const idea = ideaOf(s, way, NAMES, SIDES)!;
    expect(idea.kind).toBe("flipped-bottom");
    check(s, way, idea);
    expect(() => check(s, way.map((m) => (m + 3) % 18), idea)).toThrow();
    expect(() => check(s, way, { ...idea, edges: [(idea.edges[0] + 1) % 4] })).toThrow();
  });
});

test("with the colours and the place of the cube in the hands, whatever is at the bottom", () => {
  for (const [face, name] of BOTTOM_COLOURS) {
    const frame = frameForBottom(face);
    const held = applyMoves(solvedState(), FLIPPED);
    const a = { caseState: encodeState(unreframe(held, frame))!, frameId: frame.id, moves: [], isDNF: false };
    const idea = seenIdea(a, { tokens: shortest(readCross(held)!).map((m) => TOKENS[m]) })!;
    expect(idea.see.toLowerCase()).toContain(`${name.toLowerCase()}-`);
    expect(idea.frame.id).toBe(frame.id);
    const at = idea.caption === "Your scramble" ? held : applyMoves(held, idea.caption.replace("Your scramble after ", ""));
    expect(encodeState(reframe(idea.state, frame))).toBe(encodeState(at));
  }
});

test("before the same cross is planned again only what can be seen in the scramble is said, never the first turns of the way", () => {
  let [early, late] = [0, 0];
  const frame = frameForBottom("U");
  for (const s of crossTable().byLength[5].filter((_, i) => i % 97 === 0)) {
    const way = shortest(s).map((m) => TOKENS[m]);
    // Any cube with this cross: the way backwards from the solved one.
    const held = applyMoves(solvedState(), [...way].reverse().map((t) => (t.includes("2") ? t : t.includes("'") ? t[0] : `${t}'`)).join(" "));
    const caseState = encodeState(unreframe(held, frame))!;
    const idea = seenIdea({ caseState, frameId: frame.id, moves: [], isDNF: false }, { tokens: way });
    if (!idea) continue;
    const said = idea.cue;
    if (said === null) late++;
    else {
      early++;
      expect(idea.caption).toBe("Your scramble");
      expect(encodeState(idea.state)).toBe(caseState);
      expect(said).toBe(`${idea.see} Find a shorter way from there.`);
    }
    expect(said === null).toBe(idea.caption !== "Your scramble");
  }
  expect([early > 0, late > 0]).toEqual([true, true]);
}}, 60_000);
