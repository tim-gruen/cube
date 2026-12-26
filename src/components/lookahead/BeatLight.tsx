/**
 * The beat as light: the whole page gets a little lighter on every beat and
 * falls back. Nothing to look at, so the eyes stay on the cube, and large
 * enough to be noticed from the corner of the eye. Kept faint on purpose
 * (well under the tenth of the brightness range from which flashing can be a
 * problem), and off for whoever asks for less motion.
 *
 * One animation of the browser's own, looping: no frame passes through React.
 */

import { useEffect, useRef } from "react";
import { beatMs } from "../../logic/lookahead/pace";

export function BeatLight({ beat }: { beat: { pace: number; delayMs: number } | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!beat || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const a = ref.current!.animate([{ opacity: 1 }, { opacity: 0.25, offset: 0.35 }, { opacity: 0 }], { duration: beatMs(beat.pace), iterations: Infinity, delay: beat.delayMs });
    return () => a.cancel();
  }, [beat]);
  return <div ref={ref} aria-hidden data-beat={beat?.pace} className="pointer-events-none fixed inset-0 z-40 bg-white/[0.07] opacity-0 [[data-theme=light]_&]:bg-white/[0.05]" />;
}
