/**
 * The rhythm of a few turns, as the solve line: turning solid, waiting an
 * empty gap. Even turns are one strip, a late finger is a hole in it. Under it,
 * thin, the ones before at the same scale, so a hole that keeps coming back
 * stands below itself.
 */

import { SolveLine } from "../SolveLine";
import { type Rhythm, repLine, tryLine } from "../../logic/turning/line";

const INK = "var(--color-gray-200)";

/** `goalMs`: the strip has to end before this line, from the end of the first turn on. */
export function RhythmLine({ now, before, tokens, goalMs, description }: { now: Rhythm | null; before: readonly Rhythm[]; tokens: readonly string[]; goalMs: number | null; description: string }) {
  const parts = now ? repLine(now, INK, tokens) : [];
  const older = before.map((r) => repLine(r, INK));
  const longest = Math.max(0, ...[parts, ...older].map((ps) => ps.at(-1)?.to ?? 0));
  const lead = parts[0]?.to ?? older[0]?.[0].to ?? 0;
  const goal = goalMs === null ? null : lead + goalMs;
  // much too slow runs out of the picture: the line it has to end before must stay a place, not wander
  const scale = Math.max(600, goal === null ? longest * 1.04 : Math.min(Math.max(longest * 1.04, goal * 1.25), goal * 2));
  return (
    <div className="relative" data-testid="rhythm">
      <SolveLine parts={parts} scaleMs={scale} height={64} description={description} className={parts.length ? "" : "pt-7"} />
      <div className="mt-3 flex flex-col gap-1.5 opacity-50" aria-hidden>
        {older.map((ps, i) => (
          <SolveLine key={i} parts={ps} scaleMs={scale} height={6} description="" />
        ))}
      </div>
      {goal !== null && <div className="absolute top-6 bottom-0 w-0.5 bg-white" style={{ left: `${(goal / scale) * 100}%` }} aria-hidden />}
    </div>
  );
}

/** After any try of an algorithm: where it stood still. */
export function TryRhythm({ times }: { times: readonly number[] }) {
  const parts = tryLine(times, INK);
  if (!parts.length) return null;
  const waits = parts.filter((p) => !p.colour && p.to - p.from >= 100).length;
  return <SolveLine parts={parts} scaleMs={parts.at(-1)!.to} height={16} description={waits ? `The turns of this try, with ${waits} ${waits === 1 ? "wait" : "waits"} between them` : "The turns of this try, without a wait"} />;
}
