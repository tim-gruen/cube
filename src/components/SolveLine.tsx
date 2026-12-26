/**
 * SolveLine — a stretch of solving drawn as time: turning is solid, waiting
 * is an empty gap, the goal is a vertical line the strip crosses or does
 * not (docs/coach/02-design.md). The same drawing for a solve, a cross, an
 * average, a focus set, so it is learned once.
 *
 * Purely a drawing: callers decide what counts as waiting, and which gaps
 * are worth a number (`label` — normally one, the longest that matters).
 * Several lines under each other compare only at the same `scaleMs`.
 */

export interface SolveLinePart {
  /** Ms from the start. */
  from: number;
  to: number;
  /** The colour of the turning; left out: waiting (drawn as nothing). */
  colour?: string;
  /** Written above the part: a gap's length, a stage's name. */
  label?: string;
}

interface SolveLineProps {
  parts: readonly SolveLinePart[];
  goalMs?: number | null;
  /** What the full width stands for; default: whatever is longer, the strip or the goal, and a little air. */
  scaleMs?: number;
  height?: number;
  /** What it shows, in words, for screen readers: "14.28 s, longest wait 1.4 s before pair 2". */
  description: string;
  className?: string;
}

export function SolveLine({ parts, goalMs = null, scaleMs, height = 32, description, className = "" }: SolveLineProps) {
  const end = parts.reduce((m, p) => Math.max(m, p.to), 0);
  const scale = Math.max(1, scaleMs ?? Math.max(end, goalMs ?? 0) * 1.04);
  const pct = (ms: number) => `${(Math.min(Math.max(ms, 0), scale) / scale) * 100}%`;
  const labelled = goalMs !== null || parts.some((p) => p.label);
  return (
    <div role="img" aria-label={description} className={`relative w-full ${labelled ? "pt-7" : ""} ${className}`}>
      <div className="relative" style={{ height }}>
        {parts.map((p, i) => (
          <div key={i} className="absolute inset-y-0" style={{ left: pct(p.from), width: `calc(${pct(p.to)} - ${pct(p.from)})` }}>
            {/* a hair of ground between two solid parts, so neighbours of one colour stay two */}
            {p.colour && <div className="absolute inset-y-0 left-0 right-px min-w-px" style={{ background: p.colour }} />}
            {p.label && <span className="absolute bottom-full left-1/2 -translate-x-1/2 pb-1.5 text-[15px] font-semibold tabular-nums whitespace-nowrap text-gray-100">{p.label}</span>}
          </div>
        ))}
        {goalMs !== null && (
          <div className="absolute -inset-y-1.5 w-0.5 bg-white" style={{ left: pct(goalMs) }}>
            <span className="absolute bottom-full right-0 translate-x-1/2 pb-0.5 text-[15px] tabular-nums text-gray-400">{(goalMs / 1000).toFixed(2)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
