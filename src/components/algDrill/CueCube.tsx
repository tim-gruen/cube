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
const BODY = [
  [at(0, 0, 0), at(3, 0, 0), at(3, 3, 0), at(0, 3, 0)],
  [at(0, 0, 0), at(3, 0, 0), at(3, 0, -1), at(0, 0, -1)],
  [at(3, 0, 0), at(3, 3, 0), at(3, 3, -1), at(3, 0, -1)],
];
const all = BODY.flat();
const [minX, maxX, minY, maxY] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
const BOX = `${minX - 0.1} ${minY - 0.1} ${maxX - minX + 0.2} ${maxY - minY + 0.2}`;

/** `marked`: the stickers to look at; left out: all alike. */
export function CueCube({ kind, view, frame, marked, className = "" }: { kind: LastLayer; view: View; frame: Frame; marked?: readonly number[]; className?: string }) {
  const { skin } = useCubeLook();
  const colour = (letter: string) => (kind === "oll" && letter !== "U" ? "#4b4f57" : skin.stickers.colors[FACES.indexOf(frame.face[letter as Face])]);
  return (
    <svg viewBox={BOX} className={className} aria-hidden>
      {BODY.map((b, i) => (
        <path key={i} d={path(b)} fill="#0b0c0e" stroke="#0b0c0e" strokeWidth={0.12} strokeLinejoin="round" />
      ))}
      {[...view.stickers].map((letter, i) => {
        const on = !marked || marked.includes(i);
        return <path key={i} d={path(quad(i, on ? 0.06 : 0.24))} fill={colour(letter)} opacity={on ? 1 : 0.5} />;
      })}
    </svg>
  );
}

/** The colour on top, for the words of a cue. */
export const topColour = (frame: Frame) => BOTTOM_COLOURS.find(([f]) => f === frame.face.U)![1].toLowerCase();

/** The statements as sentences. */
export function CueSays({ says, className = "" }: { says: Cue["says"]; className?: string }) {
  if (says.length === 1) return <p className={className}>{says[0].text}.</p>;
  return (
    <ul className={`flex flex-col gap-1 ${className}`}>
      {says.map((s) => (
        <li key={s.text}>{s.text}.</li>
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
    <ul className="grid gap-x-10 gap-y-6 pt-2 sm:grid-cols-2" data-testid="case-cues" aria-label={`${name} from each side`}>
      {sides.map((s, i) => (
        <li key={`${id}${i}`} className="grid grid-cols-[6rem_1fr] items-start gap-4">
          <CueCube kind={kind} view={s.view} frame={frame} marked={s.cue.says.flatMap((x) => x.at)} className="w-24" />
          <CueSays says={s.cue.says} className="text-[15px] leading-snug text-gray-200" />
        </li>
      ))}
    </ul>
  );
}
