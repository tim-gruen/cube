/**
 * Finds what a sentence names on the cube: a side, an edge or a pair by its
 * colours ("blue-red", "the white side"), a slot or corner by its place
 * ("back left"), a stage of the solve ("PLL"). The page shows each one beside
 * its words (components/practice/Named), so that the sentences themselves stay
 * plain text everywhere: they are tested, read out loud and stored as such.
 *
 * Only whole words count, and the pieces put together again are always the
 * sentence as it was.
 *
 * Pure.
 */

import type { Face } from "@wodzik/cubecore/core";
import { BOTTOM_COLOURS } from "../trainerCatalog";

export type Corner = "FR" | "FL" | "BR" | "BL";
export type StageName = "Cross" | "F2L" | "OLL" | "PLL";
export type NamedPart = { text: string } & ({ kind: "plain" } | { kind: "colours"; faces: Face[] } | { kind: "place"; corners: Corner[] } | { kind: "stage"; stage: StageName });

const FACE = new Map(BOTTOM_COLOURS.map(([face, name]) => [name.toLowerCase(), face]));
const COLOUR = [...FACE.keys()].join("|");
const FINDS = new RegExp(
  [
    // two or three joined are one piece; "-ish" words and "red-hot" are none
    `(?<colours>(?:${COLOUR})(?:[-–](?:${COLOUR}))*(?![\\w-]))`,
    "(?<place>(?:front|back)[ -](?:left|right)(?!\\w)|(?:both )?(?:front|back) slots)",
    // a cross that is one of the shapes on top ("line, L or cross") is not the stage; "the cross colour" is not its purple
    "(?<stage>F2Ls?|OLLs?|PLLs?|(?<!(?:or|and|a|,) )cross(?:es)?)(?![\\w-]| colour)",
  ].join("|"),
  "gi"
);

const cornersOf = (words: string): Corner[] => {
  const w = words.toLowerCase();
  const row = w.includes("front") ? "F" : "B";
  return w.endsWith("slots") ? [`${row}L`, `${row}R`] : [w.endsWith("left") ? `${row}L` : `${row}R`];
};
const stageOf = (word: string): StageName => (/^cross/i.test(word) ? "Cross" : (word.toUpperCase().replace(/S$/, "") as StageName));

export function named(sentence: string): NamedPart[] {
  const out: NamedPart[] = [];
  let at = 0;
  for (const m of sentence.matchAll(FINDS)) {
    const text = m[0];
    // in the middle of a word
    if (m.index && /[\w-]/.test(sentence[m.index - 1])) continue;
    if (m.index > at) out.push({ kind: "plain", text: sentence.slice(at, m.index) });
    const g = m.groups!;
    if (g.colours) out.push({ kind: "colours", text, faces: text.toLowerCase().split(/[-–]/).map((c) => FACE.get(c)!) });
    else if (g.place) out.push({ kind: "place", text, corners: cornersOf(text) });
    else out.push({ kind: "stage", text, stage: stageOf(text) });
    at = m.index + text.length;
  }
  if (at < sentence.length) out.push({ kind: "plain", text: sentence.slice(at) });
  return out;
}
