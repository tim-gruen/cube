/**
 * What tells a last-layer case, on the cube as it is held: the top, and the
 * upper row of the front and of the right side. Nothing else is drawn, because
 * nothing else is seen. The stickers a cue speaks of are full size, the others
 * small and faint.
 *
 * Its own small drawing: a page may show eight of them, and none needs WebGL.
 */

import { useId, useMemo } from "react";
import { FACES, type Face, type Frame } from "@wodzik/cubecore/core";
import { useCubeLook } from "../../hooks/useCubeLook";
import { type Cue, type LastLayer, type View, sidesOf } from "../../logic/recognition/cues";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { Named } from "../practice/Named";

type P2 = [number, number];
const [TURN, TILT] = [(33 * Math.PI) / 180, (42 * Math.PI) / 180];
/** x to the right, y to the back, z up; the front left corner of the top is 0. */
const at = (x: number, y: number, z: number): P2 => [x * Math.cos(TURN) + y * Math.sin(TURN), (x * Math.sin(TURN) - y * Math.cos(TURN)) * Math.sin(TILT) - z * Math.cos(TILT)];
const quad = (i: number, inset: number): P2[] => {
  const [a, b] = [inset, 1 - inset];
  const corners = [[a, a], [b, a], [b, b], [a, b]] as const;
  if (i < 9) return corners.map(([u, v]) => at((i % 3) + u, 2 - Math.floor(i / 3) + v, 0));
  if (i < 12) return corners.map(([u, v]) => at(i - 9 + u, 0, -v));
  return corners.map(([u, v]) => at(3, i - 12 + u, -v));
};
const path = (ps: readonly P2[]) => `M${ps.map((p) => p.map((n) => n.toFixed(3)).join(" ")).join("L")}Z`;
const path3 = (ps: readonly (readonly [number, number, number])[]) => ps.map((p) => at(...p));
/** The top, and so many rows of the two sides. */
const body = (rows: number) => [
  path3([[0, 0, 0], [3, 0, 0], [3, 3, 0], [0, 3, 0]]),
  path3([[0, 0, 0], [3, 0, 0], [3, 0, -rows], [0, 0, -rows]]),
  path3([[3, 0, 0], [3, 3, 0], [3, 3, -rows], [3, 0, -rows]]),
];
const boxOf = (parts: readonly P2[][]) => {
  const all = parts.flat();
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return `${x - 0.1} ${y - 0.1} ${Math.max(...xs) - x + 0.2} ${Math.max(...ys) - y + 0.2}`;
};
const ONE = body(1);
const TWO = body(2);
const [ONE_BOX, TWO_BOX] = [boxOf(ONE), boxOf(TWO)];
/** The centres of the front and of the right side, a row further down. */
const CENTRES = (["F", "R"] as const).map((face) => {
  const [a, b] = [1.06, 1.94];
  const side = (u: number, z: number) => (face === "F" ? at(u, 0, z) : at(3, u, z));
  return { face, shape: [side(a, -a), side(b, -a), side(b, -b), side(a, -b)] };
});

/** `marked`: the stickers to look at; left out: all alike. `centres`: the two centres in sight as well, to compare with. */
export function CueCube({ kind, view, frame, marked, centres = false, className = "" }: { kind: LastLayer; view: View; frame: Frame; marked?: readonly number[]; centres?: boolean; className?: string }) {
  const { skin } = useCubeLook();
  const colour = (letter: string) => (kind === "oll" && letter !== "U" ? "#4b4f57" : skin.stickers.colors[FACES.indexOf(frame.face[letter as Face])]);
  return (
    <svg viewBox={centres ? TWO_BOX : ONE_BOX} className={className} aria-hidden>
      {(centres ? TWO : ONE).map((b, i) => (
        <path key={i} d={path(b)} fill="#0b0c0e" stroke="#0b0c0e" strokeWidth={0.12} strokeLinejoin="round" />
      ))}
      {centres && CENTRES.map((c) => <path key={c.face} d={path(c.shape)} fill={colour(c.face)} />)}
      {[...view.stickers].map((letter, i) => {
        const on = !marked || marked.includes(i);
        return <path key={i} d={path(quad(i, on ? 0.06 : 0.24))} fill={colour(letter)} opacity={on ? 1 : 0.5} />;
      })}
    </svg>
  );
}

const colourOf = (face: Face) => BOTTOM_COLOURS.find(([f]) => f === face)![1].toLowerCase();
/** The colour on top, for the words of a cue. */
export const topColour = (frame: Frame) => colourOf(frame.face.U);
export const frontColour = (frame: Frame) => colourOf(frame.face.F);

const WORDS: readonly [word: RegExp, means: string][] = [
  [/^Checkerboard/, "Checkerboard: two colours in turn."],
  [/bookends/i, "Bookends: the far left and the far right sticker have the same colour."],
];
/** What the words mean that not everybody knows, where a cue uses them. */
export function WordsMean({ says }: { says: Cue["says"] }) {
  const means = WORDS.filter(([word]) => says.some((s) => word.test(s.text))).map(([, m]) => m);
  return means.length ? <p className="text-[15px] text-gray-400">{means.join(" ")}</p> : null;
}

/** The statements as sentences. `never`: the one that rules out the case it was taken for. */
export function CueSays({ says, never, className = "" }: { says: Cue["says"]; never?: { text: string; name: string }; className?: string }) {
  return (
    <ul className={`flex flex-col gap-1 ${className}`}>
      {says.map((s) => (
        <li key={s.text}>
          <Named>{`${s.text}.`}</Named>{says.length > 1 && never?.text === s.text && <span className="text-gray-400"> {never.name} never has this.</span>}
        </li>
      ))}
    </ul>
  );
}

/** One case from each side it can come up from, and what tells it there. */
export function CaseCues({ kind, name, frame }: { kind: LastLayer; name: string; frame: Frame }) {
  const id = useId();
  const sides = useMemo(() => sidesOf(kind, name, topColour(frame)), [kind, name, frame]);
  if (!sides.length) return null;
  return (
    <div className="flex flex-col gap-4 pt-2">
      <WordsMean says={sides.flatMap((s) => s.cue.says)} />
      <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2" data-testid="case-cues" aria-label={`${name} from each side`}>
        {sides.map((s, i) => (
          <li key={`${id}${i}`} className="grid grid-cols-[6rem_1fr] items-start gap-4">
            <CueCube kind={kind} view={s.view} frame={frame} marked={s.cue.says.flatMap((x) => x.at)} className="w-24" />
            <CueSays says={s.cue.says} className="text-[15px] leading-snug text-gray-200" />
          </li>
        ))}
      </ul>
    </div>
  );
}
