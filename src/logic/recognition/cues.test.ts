import { describe, expect, test } from "bun:test";
import { applyMoves, frameFor, invert, solvedState, toFaceTurns, toFaceletString, unreframe } from "@wodzik/cubecore/core";
import { OLL_CASES, PLL_CASES, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { type Cue, notThe, recognise, sidesOf, viewOf } from "./cues";

/**
 * The words are read again here, by rules of their own, against the cube's
 * stickers: a cue is not right because the code that made it says so.
 */
const OPP: Record<string, string> = { F: "B", B: "F", R: "L", L: "R" };
function isTrue(text: string, facelets: string): boolean {
  const front = [...facelets.slice(18, 21)];
  const right = [...facelets.slice(9, 12)];
  // outside, edge, inside
  const F = front;
  const R = [right[2], right[1], right[0]];
  const side = /in front|front$/.test(text) ? F : R;
  const other = side === F ? R : F;
  const [o, e, i] = side;
  const diff = new Set(side).size === 3;
  const all = new Set([...F, ...R]).size;
  const up = (k: number) => facelets[k] === "U";
  if (/^A bar of three/.test(text)) return o === e && e === i;
  if (/^Headlights/.test(text)) return o === i && o !== e && (/with the opposite/.test(text) ? OPP[e] === o : /not the opposite/.test(text) ? OPP[e] !== o : true);
  if (/^A block of two/.test(text)) {
    const [mate, rest] = /on the inside/.test(text) ? [i, o] : [o, i];
    return e === mate && rest !== e && (/does not have the opposite/.test(text) ? OPP[rest] !== e : /has the opposite/.test(text) ? OPP[rest] === e : true);
  }
  if (/^Three different/.test(text)) return diff;
  if (/^The two corners/.test(text)) return OPP[o] === i;
  const edge = /^The edge .* has the (opposite )?colour of the (.*)$/.exec(text);
  if (edge) return edge[1] ? OPP[e] === (edge[2] === "outside corner" ? o : i) : e === other[/outside/.test(edge[2]) ? 0 : 2];
  if (/^The two outside corners show the same/.test(text)) return F[0] === R[0];
  if (/^The two outside corners show opposite/.test(text)) return OPP[F[0]] === R[0];
  if (/^The two edges have opposite/.test(text)) return OPP[F[1]] === R[1];
  if (/^The two edges do not/.test(text)) return OPP[F[1]] !== R[1];
  if (/^Only two colours/.test(text)) return all === 2;
  if (/^Only three colours/.test(text)) return all === 3;
  if (/^All four colours/.test(text)) return all === 4;
  // OLL
  const [back, left, rightEdge, near] = [1, 3, 5, 7].map(up);
  const edges = [back, left, rightEdge, near].filter(Boolean).length;
  if (text === "No yellow edge on top") return edges === 0;
  if (text === "All four edges on top are yellow") return edges === 4;
  if (/line towards you/.test(text)) return edges === 2 && back && near;
  if (/line from left/.test(text)) return edges === 2 && left && rightEdge;
  const pair = /^Two yellow edges on top, (at the back|in front) and on the (left|right)$/.exec(text);
  if (pair) return edges === 2 && (pair[1] === "in front" ? near : back) && (pair[2] === "left" ? left : rightEdge);
  const corners = /^Corners on top in yellow: (.*)$/.exec(text)?.[1];
  if (corners) {
    const places = { "back left": 0, "back right": 2, "front left": 6, "front right": 8 };
    const at = Object.entries(places).flatMap(([name, k]) => (up(k) ? [name] : []));
    if (corners === "none") return at.length === 0;
    if (corners === "all") return at.length === 4;
    if (corners.startsWith("one, ")) return at.length === 1 && at[0] === corners.slice(5);
    const word = /^two, (?:both (?:at the |on the |in )(\w+)|(.*) and (.*))$/.exec(corners)!;
    return at.length === 2 && (word[1] ? at.every((x) => x.split(" ").includes(word[1])) : at.includes(word[2]) && at.includes(word[3]));
  }
  const [a, b] = /in front/.test(text) ? [18, 20] : [9, 11];
  if (/^Yellow headlights/.test(text)) return up(a) && up(b);
  if (/^No yellow corner/.test(text)) return !up(a) && !up(b);
  const one = /^Yellow (?:in front|on the right) on the (\w+) corner/.exec(text);
  if (one) return /left|front/.test(one[1]) ? up(a) && !up(b) : up(b) && !up(a);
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
    test("short enough to be looked for", () => {
      for (const c of kind === "pll" ? PLL_CASES : OLL_CASES)
        for (const s of sidesOf(kind, c.id)) {
          expect(s.cue.says.length).toBeGreaterThan(0);
          expect(s.cue.says.length).toBeLessThanOrEqual(4);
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
  expect(r.cue.says[0].text).toBe("The yellow edges on top are a line from left to right");
  expect(recognise("oll", viewOf(s, F), "white")!.cue.says[0].text).toContain("white");
});
test("solved, or no last layer: nothing to say", () => {
  expect(recognise("pll", viewOf(solvedState()))).toBeNull();
  expect(notThe("pll", viewOf(caseState("M2 U' M2 U2 M2 U' M2")), "H")).toBeNull();
});
