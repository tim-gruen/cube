/**
 * The average of the last 50 solves (12 while there are fewer than 100) at
 * every solve. The scale is the average's own, so its ups and downs can be
 * seen: with a goal seconds away in the picture the line would be flat and
 * most of the picture empty. The goal is drawn once it is close, before that
 * the text says how far it is. At least MIN_SPAN from top to bottom: a
 * quarter of a second must not look like a mountain.
 */

import { useMemo, useRef, useState } from "react";
import { rollingAverages } from "../../logic/coach/goal";

const H = 160;
const W = 1000;
const POINTS = 240;
const MIN_SPAN = 1500;
const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const s2 = (ms: number) => (ms / 1000).toFixed(2);

export function AverageChart({ times, goalMs, overMs }: { times: readonly { at: number; ms: number }[]; goalMs: number; overMs: number }) {
  const n = times.length >= 100 ? 50 : 12;
  const points = useMemo(() => {
    const all = rollingAverages(times.map((t) => t.ms), n).flatMap((v, i) => (v === null ? [] : [{ v, at: times[i].at }]));
    const step = Math.max(1, Math.ceil(all.length / POINTS));
    return all.filter((_, k) => k % step === 0 || k === all.length - 1);
  }, [times, n]);
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  if (points.length < 2) return null;
  const values = points.map((p) => p.v);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const goalNear = goalMs > lo - MIN_SPAN / 2 && goalMs < hi + MIN_SPAN / 2;
  if (goalNear) [lo, hi] = [Math.min(lo, goalMs), Math.max(hi, goalMs)];
  const pad = Math.max((hi - lo) * 0.08, (MIN_SPAN - (hi - lo)) / 2);
  [lo, hi] = [lo - pad, hi + pad];
  const step = hi - lo > 6000 ? 2000 : hi - lo > 2500 ? 1000 : 500;
  const lines: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) lines.push(v);
  const y = (v: number) => H * (1 - (v - lo) / (hi - lo));
  const x = (k: number) => (k / (points.length - 1)) * W;
  const last = points[points.length - 1];
  const at = hover === null ? null : points[Math.min(hover, points.length - 1)];
  const left = hover === null ? 0 : (x(Math.min(hover, points.length - 1)) / W) * 100;
  const away = !goalNear && overMs > 0 ? `You are ${(overMs / 1000).toFixed(1)} s above your goal.` : "";
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(((clientX - r.left) / r.width) * (points.length - 1)))));
  };
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="text-[15px] tabular-nums text-gray-400">{at ? `${day(at.at)}: ${s2(at.v)} s over ${n} solves` : `Average of ${n}, in seconds. ${away}`}</figcaption>
      <div className="flex gap-3">
        <div className="relative w-9 shrink-0 text-right text-[15px] leading-none tabular-nums text-gray-400" style={{ height: H }} aria-hidden>
          {lines.map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: y(v) }}>
              {(v / 1000).toFixed(step < 1000 ? 1 : 0)}
            </span>
          ))}
        </div>
        <div
          ref={box}
          className="relative min-w-0 flex-1 touch-pan-y"
          style={{ height: H }}
          role="img"
          tabIndex={0}
          aria-label={`Average of ${n} from ${s2(points[0].v)} s on ${day(points[0].at)} to ${s2(last.v)} s on ${day(last.at)}. Goal ${s2(goalMs)} s.`}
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
            {lines.map((v) => (
              <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke" className="text-white/10" />
            ))}
            {goalNear && <line x1={0} x2={W} y1={y(goalMs)} y2={y(goalMs)} stroke="currentColor" strokeWidth={1.5} strokeDasharray="5 5" vectorEffect="non-scaling-stroke" className="text-gray-400" />}
            <path d={points.map((p, k) => `${k ? "L" : "M"}${x(k).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {goalNear && (
            <span className="absolute left-0 pb-1 text-[15px] tabular-nums text-gray-300" style={{ bottom: H - y(goalMs) }}>
              Goal {s2(goalMs)}
            </span>
          )}
          {at && (
            <>
              <div className="pointer-events-none absolute inset-y-0 w-px bg-white/30" style={{ left: `${left}%` }} />
              <div className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-100" style={{ left: `${left}%`, top: y(at.v) }} />
            </>
          )}
        </div>
      </div>
      <div className="flex justify-between pl-12 text-[15px] text-gray-400" aria-hidden>
        <span>{day(points[0].at)}</span>
        <span>{day(last.at)}</span>
      </div>
    </figure>
  );
}
