/**
 * The cube as it has to be held, large: the top and the front to be seen, and
 * with `from` the way there, over and over: the whole cube is turned from how
 * it is held now. Drawn with six squares and no canvas, so it is there at once
 * over any page. Who wants no movement sees where it ends.
 */

import { useEffect, useRef } from "react";
import { FACES, type Face, type Frame } from "@wodzik/cubecore/core";
import { turnBetween } from "../../logic/practice/holdTurn";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";

const COLOUR = Object.fromEntries(BOTTOM_COLOURS.map(([f, , css]) => [f, css])) as Record<Face, string>;
const PLACE: Record<Face, string> = { F: "", B: "rotateY(180deg)", R: "rotateY(90deg)", L: "rotateY(-90deg)", U: "rotateX(90deg)", D: "rotateX(-90deg)" };
/** Rest, turn, rest: long enough to do it along with the picture. */
const TURN_MS = 3200;

export function HoldCube({ frame, from = null, size }: { frame: Frame; from?: Frame | null; size: number }) {
  const box = useRef<HTMLDivElement>(null);
  const around = useRef<HTMLDivElement>(null);
  const start = from ?? frame;
  useEffect(() => {
    const el = box.current;
    const { axis, deg } = turnBetween(start, frame);
    if (!el || !deg) return;
    // the page counts downwards and turns the other way round
    const at = (d: number) => `rotate3d(${axis[0]}, ${-axis[1]}, ${axis[2]}, ${-d}deg)`;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.transform = at(deg);
      return () => void (el.style.transform = "");
    }
    const play = el.animate(
      [
        { transform: at(0), offset: 0 },
        { transform: at(0), offset: 0.2, easing: "cubic-bezier(.5,0,.2,1)" },
        { transform: at(deg), offset: 0.6 },
        { transform: at(deg), offset: 1 },
      ],
      { duration: TURN_MS, iterations: Infinity }
    );
    // it goes out before it begins again, so that nobody sees it turned back (not on the cube itself: see-through things are drawn flat)
    const blink = around.current?.animate([{ opacity: 0, offset: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.95 }, { opacity: 0, offset: 1 }], { duration: TURN_MS, iterations: Infinity });
    return () => {
      play.cancel();
      blink?.cancel();
    };
  }, [start, frame]);
  const half = size * 0.3;
  return (
    <div ref={around} className="grid shrink-0 place-items-center" style={{ width: size, height: size, perspective: size * 3.4 }} aria-hidden data-testid="hold-cube">
      <div style={{ transformStyle: "preserve-3d", transform: "rotateX(-32deg) rotateY(-24deg)" }}>
        <div ref={box} style={{ transformStyle: "preserve-3d", width: half * 2, height: half * 2 }}>
          {FACES.map((f) => (
            <div key={f} className="absolute inset-0 grid grid-cols-3 bg-[#0c0d0f]" style={{ transform: `${PLACE[f]} translateZ(${half}px)`, backfaceVisibility: "hidden", padding: half * 0.04, gap: half * 0.055, borderRadius: half * 0.09 }}>
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} style={{ background: COLOUR[start.face[f]], borderRadius: half * 0.07 }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
