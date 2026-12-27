/** Where two ways part: every sentence is read back and held against the turns of both. */

import { describe, expect, test } from "bun:test";
import { applyMoves, encodeState, reframe, solvedState, unreframe } from "@wodzik/cubecore/core";
import { seededRandom } from "@wodzik/cubecore/solve";
import { type CrossState, D, EDGES, TOKENS, bottomOffset, crossKey, faceOf, isCrossDone, isOpposite, parseTokens, turn, turnAll } from "../crossCoach/crossModel";
import type { TrainerAttempt } from "../../types/trainer";
import { BOTTOM_COLOURS, frameForBottom } from "../trainerCatalog";
import { type Parting, partingOf } from "./parting";
import { seenIdea } from "./seen";
import { crossTable } from "./shortScramble";

const NAMES = ["white-red", "white-green", "white-orange", "white-blue"];
const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const edge = (n: string) => NAMES.indexOf(n);
const text = (ms: readonly number[]) => ms.map((m) => TOKENS[m]).join(" ");

/** Somebody who puts one edge in after the other, each by a short way of its own, sometimes minding the ones that are in only later. */
function edgeByEdge(start: CrossState, random: () => number): number[] | null {
  const order = [...EDGES].sort(() => random() - 0.5);
  const way: number[] = [];
  let s = start;
  for (let n = 1; n <= 4; n++) {
    const wanted = order.slice(0, n);
    const line = random() < 0.4 || n === 4;
    const good = (x: CrossState) => wanted.every((e) => bottomOffset(x, e) !== null && bottomOffset(x, e) === (line ? 0 : bottomOffset(x, wanted[0])));
    let level: { s: CrossState; way: number[] }[] = [{ s, way: [] }];
    const seen = new Set([crossKey(s)]);
    let found = level.find((x) => good(x.s));
    for (let d = 0; d < 5 && !found; d++) {
      const next: typeof level = [];
      for (const x of level)
        for (const m of [...TOKENS.keys()].sort(() => random() - 0.5)) {
          if (faceOf(m) === 0 && d === 0 && random() < 0.5) continue;
          const to = turn(x.s, m);
          if (seen.has(crossKey(to))) continue;
          seen.add(crossKey(to));
          next.push({ s: to, way: [...x.way, m] });
        }
      level = next;
      found = level.find((x) => good(x.s));
    }
    if (!found) return null;
    way.push(...found.way);
    s = found.s;
  }
  // Two turns of one face in a row are one.
  return isCrossDone(s) && way.every((m, i) => !i || faceOf(m) !== faceOf(way[i - 1])) ? way : null;
}
/** The shortest way that goes along with `own` for longest. */
function closest(start: CrossState, own: readonly number[]): number[] {
  const { distance } = crossTable();
  const way: number[] = [];
  let s = start;
  let along = true;
  while (!isCrossDone(s)) {
    const nearer = (m: number) => distance[crossKey(turn(s, m))] < distance[crossKey(s)];
    along &&= own[way.length] !== undefined && nearer(own[way.length]);
    const m = along ? own[way.length] : TOKENS.findIndex((_, i) => nearer(i));
    way.push(m);
    s = turn(s, m);
  }
  return way;
}

function check(start: CrossState, own: readonly number[], better: readonly number[], p: Parting): void {
  const claim = (ok: boolean, what: string) => {
    if (!ok) throw new Error(`${what}: "${p.see} ${p.text}" for ${start}, own ${text(own)}, better ${text(better)}`);
  };
  const { distance } = crossTable();
  const path = (ms: readonly number[]) => ms.reduce<CrossState[]>((a, m) => [...a, turn(a.at(-1)!, m)], [start]);
  const [mine, theirs] = [path(own), path(better)];
  /** After this many turns only the bottom moves it any more. */
  const inAfter = (states: readonly CrossState[], ms: readonly number[], e: number) => ms.reduce((last, m, i) => (faceOf(m) !== D && states[i][e] !== states[i + 1][e] ? i + 1 : last), 0);

  const said = p.see.match(/^Your first (?:turn was|(\w+) turns were) the same\. Then you /);
  const k = said ? (said[1] ? NUMBERS.indexOf(said[1]) : 1) : 0;
  claim(k === p.shared && [...own.slice(0, k)].sort().join() === [...better.slice(0, k)].sort().join(), "the same turns");
  claim(!said === /^You /.test(p.see), "begins");
  claim(distance[crossKey(mine[k])] + k <= better.length, "on the better way");
  claim(own.length > better.length, "longer");
  const what = p.see.replace(/^.*?(?:Then you|You) /, "");
  let m: RegExpMatchArray | null;
  if ((m = what.match(/^took (white-\w+) out of the bottom; it can stay there\.$/))) {
    const e = edge(m[1]);
    claim(own.some((_, i) => i >= k && bottomOffset(mine[i], e) !== null && bottomOffset(mine[i + 1], e) === null), "taken out");
    claim(better.every((x, i) => i < k || faceOf(x) === D || theirs[i][e] === theirs[i + 1][e]), "stays");
  } else if ((m = what.match(/^put (white-\w+) in alone; it goes in together with (white-\w+)\.$/))) {
    const [a, b] = [edge(m[1]), edge(m[2])];
    const [i, j] = [inAfter(mine, own, a), inAfter(mine, own, b)];
    claim(i > k && i < j && !(j === i + 1 && isOpposite(own[i - 1], own[j - 1])), "alone");
    const [x, y] = [inAfter(theirs, better, a), inAfter(theirs, better, b)].sort();
    claim(y === x + 1 && isOpposite(better[x - 1], better[y - 1]) && p.text.endsWith(`${TOKENS[better[x - 1]]} puts one in, ${TOKENS[better[y - 1]]} the other.`), "together");
  } else if ((m = what.match(/^put (white-\w+) in( first)?; here (white-\w+) comes before it\.$/))) {
    const [a, b] = [edge(m[1]), edge(m[3])];
    claim(!m[2] === k > 0, "first of all");
    for (const [states, ms, e] of [[mine, own, a], [theirs, better, b]] as const) {
      const at = inAfter(states, ms, e);
      claim(at > k && EDGES.every((x) => x === e || inAfter(states, ms, x) <= k || inAfter(states, ms, x) > at), "first");
    }
    if (p.text) {
      const [, one, x, y] = p.text.match(/^(\S+) puts (\S+) in and brings (\S+) along\.$/)!;
      const [i, j] = [inAfter(theirs, better, b), inAfter(theirs, better, a)];
      claim(TOKENS[better[i - 1]] === one && edge(x) === b && edge(y) === a && theirs[i][a] >> 1 >= 8 && theirs[i - 1][a] >> 1 < 8 && j > i, "along");
    }
  } else if ((m = what.match(/^needed (\w+) turns for (white-\w+); (\w+) (?:is|are) enough\.$/))) {
    const e = edge(m[2]);
    claim(inAfter(mine, own, e) - k === NUMBERS.indexOf(m[1]) && inAfter(theirs, better, e) - k === NUMBERS.indexOf(m[3]), "how many");
    claim(p.text.startsWith(text(better.slice(k, inAfter(theirs, better, e)))), "which");
  } else if ((m = what.match(/^turned the bottom (\w+)(?: times)?; (?:it needs (no) turn|(once|twice|\w+(?= times)).* enough)\.$/))) {
    const count = (ms: readonly number[]) => ms.slice(k).filter((x) => faceOf(x) === D).length;
    const few = m[2] ? 0 : ["", "once", "twice"].indexOf(m[3]) > 0 ? ["", "once", "twice"].indexOf(m[3]) : NUMBERS.indexOf(m[3]);
    claim(count(own) === (m[1] === "twice" ? 2 : NUMBERS.indexOf(m[1])) && count(better) === few, "how often");
    if (p.text) claim(faceOf(better.at(-1)!) === D && new Set(EDGES.map((e) => bottomOffset(theirs[better.length - 1], e))).size === 1 && p.text.includes(`One ${TOKENS[better.at(-1)!]} at the end`), "at the end");
  } else claim(false, "cannot be read");
}

test("on the cube in the hands: the user's own turns, whatever is at the bottom, and the cue tells no turn", () => {
  const { byLength } = crossTable();
  const random = seededRandom(3);
  let said = 0;
  for (const [face, name] of BOTTOM_COLOURS)
    for (let i = 0; i < 12; i++) {
      const frame = frameForBottom(face);
      const start = byLength[5][Math.floor(random() * byLength[5].length)];
      const own = edgeByEdge(start, random);
      if (!own || own.length < 6) continue;
      const better = closest(start, own);
      const held = applyMoves(solvedState(), text([...better].reverse().map((m) => faceOf(m) * 3 + (2 - (m % 3)))));
      // As the cube sends them: its own faces, quarter turns.
      const moves = own.flatMap((m) => (m % 3 === 1 ? [m - 1, m - 1] : [m])).map((m, k) => ({ move: `${frame.face[TOKENS[m][0] as "F"]}${TOKENS[m].slice(1)}`, timestamp: k * 170 })) as TrainerAttempt["moves"];
      const a = { caseState: encodeState(unreframe(held, frame))!, frameId: frame.id, moves, isDNF: false };
      const p = partingOf(start, own, better, NAMES);
      const idea = seenIdea(a, { tokens: better.map((m) => TOKENS[m]) });
      // An idea the cross needs and this way did without is worth more.
      if (!p || idea!.see.match(/^(One in, one along|Turn the bottom first)\.$/)) continue;
      said++;
      expect(idea!.see.replace(/\w+-\w+/g, "x")).toBe(p.see.replace(/\w+-\w+/g, "x"));
      if (p.edges.length) expect(idea!.see).toContain(`${name.toLowerCase()}-`);
      expect(idea!.cue).not.toMatch(/\b[URFDLB][2']?(?=[ .,])/);
      expect(encodeState(reframe(idea!.state, frame))).toBe(encodeState(applyMoves(held, text(own.slice(0, p.shared)))));
      expect(seenIdea({ ...a, isDNF: true }, { tokens: better.map((m) => TOKENS[m]) })?.see).not.toBe(p.see);
    }
  expect(said).toBeGreaterThan(20);
}, 30_000);

describe("where the ways part", () => {
  test("every sentence is true of both ways, and most lost moves get one", () => {
    const random = seededRandom(11);
    const { byLength } = crossTable();
    const kinds: Record<string, number> = {};
    let tries = 0;
    let slowest = 0;
    while (tries < 350) {
      const length = 4 + Math.floor(random() * 4);
      const start = byLength[length][Math.floor(random() * byLength[length].length)];
      const own = edgeByEdge(start, random);
      if (!own || own.length < length + 1) continue;
      tries++;
      const better = closest(start, own);
      const before = performance.now();
      const p = partingOf(start, own, better, NAMES);
      slowest = Math.max(slowest, performance.now() - before);
      kinds[p?.kind ?? "none"] = (kinds[p?.kind ?? "none"] ?? 0) + 1;
      if (p) check(start, own, better, p);
      if (p && process.env.SHOW && kinds[p.kind] <= 4) console.log(p.see, "|", p.text, "|", text(own), "|", text(better), "|", start.join());
    }
    if (process.env.SHOW) console.log(kinds, slowest);
    for (const kind of ["out", "together", "first", "turns", "bottom"]) expect(kinds[kind] ?? 0).toBeGreaterThan(5);
    expect(kinds.none / tries).toBeLessThan(0.3);
  }, 60_000);

  test("nothing where there is nothing to say: as short, the same, not finished", () => {
    const start = turnAll([8, 10, 12, 14], parseTokens(["L'", "R"]));
    const way = parseTokens(["R'", "L"]);
    expect(partingOf(start, way, way, NAMES)).toBeNull();
    expect(partingOf(start, parseTokens(["L", "R'"]), way, NAMES)).toBeNull();
    expect(partingOf(start, parseTokens(["L", "F", "R"]), way, NAMES)).toBeNull();
  });

  test("the sentence asked for", () => {
    const p = partingOf([22, 19, 10, 1], parseTokens("R' F D' F' D' R2 F'".split(" ")), parseTokens("D' R F' B'".split(" ")), NAMES)!;
    expect(p.see).toBe("You put white-blue in alone; it goes in together with white-green.");
    expect(p.text).toBe("Opposite sides: F' puts one in, B' the other.");
    const q = partingOf([4, 7, 3, 0], parseTokens("B' R D2 R F' D L F2 R' F2".split(" ")), parseTokens("R2 F U' F2 D L F'".split(" ")), NAMES)!;
    expect(`${q.see} ${q.text}`).toBe("You needed four turns for white-blue; one is enough. R2 puts it in.");
  });
});
