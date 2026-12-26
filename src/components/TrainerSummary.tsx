/**
 * TrainerSummary — what there is to learn from the attempt that just ended:
 * passed or not and why, the attempt drawn as time (a pause is a gap), one
 * better way to look at, and the way back to the same case. Everything else is
 * under "Details".
 *
 * It stays while the next scramble is turned, and goes when that case starts.
 */

import { useMemo, useState } from "react";
import { Check, Play, X } from "lucide-react";
import { type Frame, buildMask } from "@wodzik/cubecore/core";
import { reviewContext } from "../logic/trainerReview";
import type { SolutionStep } from "../services/crossCoach";
import type { FollowOnCubeProps } from "./player/FollowOnCube";
import { SolveLine } from "./SolveLine";
import { stageGroupShades } from "./stageGroups";
import { StillClock } from "./crossTraining/Clocks";
import { CoachedWay, Way } from "./crossTraining/CoachedWay";
import { PRIMARY, QUIET, SECONDARY } from "./crossTraining/ui";
import type { TrainerAttempt, TrainerMoveAnalysis, TrainerType } from "../types/trainer";
import { lineParts } from "../logic/crossTraining/execution";
import { type PassMark, advice, misses, pauseText, verdict } from "../logic/crossTraining/passMark";
import { suggest } from "../logic/crossTraining/suggestion";
import { type CoachedSolution, canCoach } from "../services/crossCoach";

/** One of the solver's moves in the verdict: the step's distance before and after it. */
export type CrossMoveAnalysis = TrainerMoveAnalysis;

const STAGE: Partial<Record<TrainerType, string>> = {
  pair: "F2L", f2l: "F2L", oll: "OLL", pll: "PLL", fs: "FB", fb: "FB", fbdr: "FB", ss: "SB", "sb-ls": "SB", cmll: "CMLL", eolr: "LSE", lse: "LSE",
};
/** Every line is at least this long, so one attempt compares with the next. */
const LINE_MS = 4000;
/** Free mode has no pass mark; a pause from here on is worth its number. */
const FREE_LABEL_MS = 600;

/** What FollowOnCube needs. */
export type FollowRequest = Pick<FollowOnCubeProps, "caseState" | "frame" | "tokens" | "steps" | "mask" | "turnsSinceCase">;

interface TrainerSummaryProps {
  attempt: TrainerAttempt;
  mark: PassMark;
  /** Per-collapsed-move distance verdicts — empty while still computing. */
  analysis: CrossMoveAnalysis[];
  optimalSolutions: string[];
  onRetry?: () => void;
  /** How to do the same with the cube. */
  retryHint?: string;
  onReplay?: (solution?: string, moveIndex?: number) => void;
  /** Look at the coach's solutions. */
  onCoached?: (solutions: CoachedSolution[]) => void;
  /** A solution on the cube, turn by turn. Left out: no cube to do it on. */
  onFollow?: (request: FollowRequest) => void;
  /** Said at the end: a new level, a failed save. */
  note?: string | null;
}

export function TrainerSummary({ attempt: a, mark, analysis, optimalSolutions, onRetry, retryHint, onReplay, onCoached, onFollow, note }: TrainerSummaryProps) {
  const [details, setDetails] = useState(false);
  const plan = a.trainMode === "plan";
  const v = verdict(a, mark);
  const coach = canCoach(a.type);
  const missed = plan ? misses(a, mark) : [];
  // Too many moves and nothing else: the coach's sentence says what to change, so no general one.
  const tip = coach && missed[0] === "moves" ? null : advice(a, mark);
  const wait = pauseText(a);
  const parts = useMemo(() => {
    const colour = stageGroupShades(STAGE[a.type] ?? "Cross")[0];
    return lineParts(a.moves, plan ? mark.maxPauseMs + 0.001 : FREE_LABEL_MS).map(({ turning, ...p }) => (turning ? { ...p, colour } : p));
  }, [a, plan, mark.maxPauseMs]);
  // Only when there was a better way.
  const better = useMemo(() => (a.overhead > 0 && a.optimalLength > 0 ? suggest(analysis.map((x) => x.move), optimalSolutions) : null), [a, analysis, optimalSolutions]);
  const facts = [
    plan && a.planMs !== undefined && `Planned for ${(a.planMs / 1000).toFixed(1)} s.`,
    !plan && !a.optimalLength && a.recognitionMs !== undefined && `Recognised in ${(a.recognitionMs / 1000).toFixed(1)} s.`,
    plan && `${a.moveCount} moves, and the shortest way is ${a.optimalLength}.`,
    a.caseName && `This was ${a.caseName}.`,
    plan && v.passed && wait && `Your longest pause: ${wait.replace("You paused ", "")}.`,
  ].filter(Boolean);
  /** The better way is the thing to do next, when there is one. */
  const [coachHasWay, setCoachHasWay] = useState(false);
  const follow = useMemo(() => {
    if (!onFollow) return undefined;
    try {
      const c = reviewContext(a);
      return (tokens: string[], frame: Frame = c.frame, steps?: SolutionStep[]) =>
        onFollow({ caseState: c.state, frame, tokens, steps, mask: buildMask(c.def.mask(c.variant, c.slots), frame), turnsSinceCase: a.moves.map((m) => m.move) });
    } catch {
      return undefined; // a case that can't be read
    }
  }, [a, onFollow]);
  const followable = !!follow && (coach ? coachHasWay : !!better);
  const Mark = v.passed ? Check : X;
  const shortest = better && (
    <div>
      <p className="text-[15px] text-gray-400">{better.shared > 0 ? `${better.tokens.length} moves, starting like yours` : `A way in ${better.tokens.length} moves`}</p>
      <Way tokens={better.tokens} quietFirst={better.shared} onStep={onReplay && (() => onReplay(better.alg))} onFollow={follow && (() => follow(better.tokens))} />
    </div>
  );

  return (
    <section aria-label="Last attempt" data-testid="summary" className="flex flex-col gap-6">
      <div>
        <StillClock ms={a.timeMs} />
        <h2 className="flex items-center gap-2 text-[28px] font-semibold text-white mt-5 leading-tight" data-testid="verdict">
          {v.passed !== null && <Mark size={28} strokeWidth={3} style={{ color: v.passed ? "var(--insight-fast)" : "var(--insight-slow)" }} aria-hidden />}
          {v.head}
        </h2>
        <p className="text-[22px] leading-snug text-gray-200 mt-1 max-w-[36ch]" data-testid="why">
          {v.why} {tip}
        </p>
      </div>

      {a.moves.length > 1 && (
        <SolveLine
          parts={parts}
          scaleMs={Math.max(LINE_MS, (parts.at(-1)?.to ?? 0) * 1.02)}
          height={28}
          description={`Turned for ${(a.timeMs / 1000).toFixed(1)} s. ${wait ?? "No pause"}.`}
        />
      )}

      {coach ? <CoachedWay attempt={a} withAdvice={!tip} onStep={onCoached} onFollow={follow && ((s) => follow(s.tokens, s.frame, s.steps))} onFound={setCoachHasWay} fallback={shortest} /> : shortest}

      {onRetry && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button onClick={onRetry} className={followable ? SECONDARY : PRIMARY}>
            Try this case again
          </button>
          {retryHint && <p className="text-[15px] text-gray-400">{retryHint}</p>}
        </div>
      )}
      {note && (
        <p role="status" className="text-[18px] text-gray-200">
          {note}
        </p>
      )}

      <div>
        <button className={`${QUIET} -ml-3`} aria-expanded={details} onClick={() => setDetails(!details)}>
          {details ? "Hide details" : "Details"}
        </button>
        {details && (
          <div className="mt-2 flex flex-col gap-5">
            {facts.length > 0 && <p className="text-[18px] text-gray-300 max-w-[50ch]">{facts.join(" ")}</p>}
            {analysis.length > 0 && (
              <div>
                <p className="text-[15px] text-gray-400">Your moves{(a.wastedMoveCount ?? 0) > 0 ? ". The underlined ones brought it no closer." : ""}</p>
                <div className="flex flex-wrap items-center -ml-2">
                  {analysis.map((m, i) => (
                    <button
                      key={i}
                      onClick={() => onReplay?.(undefined, i)}
                      disabled={!onReplay}
                      aria-label={`Move ${i + 1}, ${m.move}${m.wasted ? ", no closer" : ""}. Show the shortest way from here`}
                      title="Show the shortest way from here"
                      className={`h-10 min-w-10 px-2 rounded-lg text-[18px] font-medium tabular-nums text-gray-200 hover:bg-white/[0.08] ${m.wasted ? "underline decoration-2 underline-offset-4" : ""}`}
                      style={m.wasted ? { textDecorationColor: "var(--insight-slow)" } : undefined}
                    >
                      {m.move}
                    </button>
                  ))}
                  {onReplay && (
                    <button className={QUIET} onClick={() => onReplay()}>
                      <Play size={16} /> Look at this attempt
                    </button>
                  )}
                </div>
              </div>
            )}
            {optimalSolutions.length > 0 && (
              <div>
                <p className="text-[15px] text-gray-400">{a.optimalLength ? `Ways in ${a.optimalLength} ${a.optimalLength === 1 ? "move" : "moves"}` : "The algorithm"}</p>
                <ul>
                  {optimalSolutions.map((sol) => (
                    <li key={sol} className="flex items-center gap-1 text-[18px] tabular-nums text-gray-200">
                      <span className="min-w-0">{sol}</span>
                      {onReplay && (
                        <button className={`${QUIET} px-2.5!`} aria-label={`Step through ${sol}`} title="Step through it" onClick={() => onReplay(sol)}>
                          <Play size={16} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
