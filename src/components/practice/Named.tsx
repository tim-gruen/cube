/**
 * A sentence with what it names on the cube shown beside the words
 * (logic/practice/named): a side, edge or pair by its stickers, a slot by its
 * place in a cube seen from above (the front is at the bottom), a stage in its
 * colour of the solve line. The words always stay: nobody has to tell colours
 * apart, and a screen reader hears the sentence as it is.
 */

import type { CSSProperties } from "react";
import type { Face } from "@wodzik/cubecore/core";
import { type Corner, named } from "../../logic/practice/named";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { stageGroupShades } from "../stageGroups";

export const stickerColour = (face: Face): string => BOTTOM_COLOURS.find(([f]) => f === face)![2];

/** The stickers of one piece, side by side; as high as the text around them unless told otherwise. */
export function Stickers({ faces, size = "0.8em", className = "" }: { faces: readonly Face[]; size?: string; className?: string }) {
  return (
    <span aria-hidden data-stickers={faces.join("")} className={`inline-flex shrink-0 overflow-hidden rounded-[0.16em] ring-1 ring-black/45 ${className}`}>
      {faces.map((f) => (
        <span key={f} style={{ width: size, height: size, background: stickerColour(f) }} />
      ))}
    </span>
  );
}

const AT: Record<Corner, [col: number, row: number]> = { BL: [0, 0], BR: [2, 0], FL: [0, 2], FR: [2, 2] };
function Place({ corners }: { corners: readonly Corner[] }) {
  return (
    <svg aria-hidden viewBox="0 0 30 30" className="mr-[0.3em] inline-block size-[0.95em] align-[-0.1em]" data-place={corners.join("+")}>
      {Array.from({ length: 9 }, (_, i) => {
        const lit = corners.some((c) => AT[c][0] === i % 3 && AT[c][1] === Math.floor(i / 3));
        return <rect key={i} x={(i % 3) * 10 + 0.5} y={Math.floor(i / 3) * 10 + 0.5} width={9} height={9} rx={1.6} fill={lit ? stageGroupShades("F2L")[1] : "currentColor"} opacity={lit ? 1 : 0.25} />;
      })}
    </svg>
  );
}

export function Named({ children }: { children: string | null | undefined }) {
  if (!children) return null;
  // shown once is enough: "The back left pair comes late: look for the back left corner"
  const shown = new Set<string>();
  const again = (what: string) => shown.has(what) || !shown.add(what);
  return (
    <>
      {named(children).map((p, i) => {
        if (p.kind === "plain") return p.text;
        if (p.kind === "stage") {
          const [base, light] = stageGroupShades(p.stage);
          return (
            <span key={i} className="stage-word" style={{ "--stage": base, "--stage-light": light } as CSSProperties}>
              {p.text}
            </span>
          );
        }
        if (again(p.kind === "colours" ? p.faces.join("") : p.corners.join("+"))) return p.text;
        return (
          // never parted from its picture
          <span key={i} className="whitespace-nowrap">
            {p.kind === "colours" ? <Stickers faces={p.faces} className="mr-[0.3em] align-[-0.06em]" /> : <Place corners={p.corners} />}
            {p.text}
          </span>
        );
      })}
    </>
  );
}
