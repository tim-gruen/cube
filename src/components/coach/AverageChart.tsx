/**
 * The average of the last 50 solves (12 while there are fewer than 100) at
 * every solve, against the goal. One line, one dashed reference with its
 * name; the values under the pointer or the arrow keys.
 */

import { useMemo, useRef, useState } from "react";
import { rollingAverages } from "../../logic/coach/goal";

const H = 180;
const W = 1000;
const TOP = 12;
const BOTTOM = 10;
const POINTS = 240;
const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function AverageChart({ times, goalMs }: { times: readonly { at: number; ms: number }[]; goalMs: number }) {
  const n = times.length >= 100 ? 50 : 12;
  const points = useMemo(() => {
    const all = rollingAverages(times.map((t) => t.ms), n).flatMap((v, i) => (v === null ? [] : [{ v, at: times[i].at }]));
    const step = Math.max(1, Math.ceil(all.length / POINTS));
    return all.filter((_, k) => k % step === 0 || k === all.length - 1);
  }, [times, n]);
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  if (points.length < 2) return null;
  const lo = Math.min(goalMs, ...points.map((p) => p.v)) - 200;
  const hi = Math.max(goalMs, ...points.map((p) => p.v)) + 200;
  const y = (v: number) => TOP + (H - TOP - BOTTOM) * (1 - (v - lo) / (hi - lo));
  const x = (k: number) => (k / (points.length - 1)) * W;
  const last = points[points.length - 1];
  const at = hover === null ? null : points[Math.min(hover, points.length - 1)];
  const left = hover === null ? 0 : (x(Math.min(hover, points.length - 1)) / W) * 100;
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(((clientX - r.left) / r.width) * (points.length - 1)))));
  };
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-[15px] tabular-nums text-gray-400">{at ? `${day(at.at)}: ${(at.v / 1000).toFixed(2)} s over ${n} solves` : `Average of ${n}, now ${(last.v / 1000).toFixed(2)} s`}</figcaption>
      <div
        ref={box}
        className="relative touch-pan-y"
        style={{ height: H }}
        role="img"
        tabIndex={0}
        aria-label={`Average of ${n} from ${(points[0].v / 1000).toFixed(2)} s on ${day(points[0].at)} to ${(last.v / 1000).toFixed(2)} s on ${day(last.at)}. Goal ${(goalMs / 1000).toFixed(2)} s.`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setHover((h) => Math.min(points.length - 1, Math.max(0, (h ?? points.length - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-gray-100" aria-hidden>
          <line x1={0} x2={W} y1={y(goalMs)} y2={y(goalMs)} stroke="currentColor" strokeWidth={1.5} strokeDasharray="5 5" vectorEffect="non-scaling-stroke" className="text-gray-500" />
          <path d={points.map((p, k) => `${k ? "L" : "M"}${x(k).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="absolute left-0 pb-1 text-[15px] tabular-nums text-gray-400" style={{ bottom: H - y(goalMs) }}>
          Goal {(goalMs / 1000).toFixed(2)}
        </span>
        {at && (
          <>
            <div className="pointer-events-none absolute inset-y-0 w-px bg-white/30" style={{ left: `${left}%` }} />
            <div className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-100" style={{ left: `${left}%`, top: y(at.v) }} />
          </>
        )}
      </div>
      <div className="flex justify-between text-[15px] text-gray-400" aria-hidden>
        <span>{day(points[0].at)}</span>
        <span>{day(last.at)}</span>
      </div>
    </figure>
  );
}
