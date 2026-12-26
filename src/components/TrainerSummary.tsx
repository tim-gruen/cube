/**
 * TrainerSummary — the attempt that just ended: passed or not, and the one fact
 * that decided it. A single try teaches little, so nothing more is said unasked.
 * One press away: the same case again, and a better way when there was one.
 * Under "Details": the attempt drawn as time (a pause is a gap), what to do
 * differently, and its moves. After every tenth try comes what stands out in
 * all of them (crossTraining/Habits).
 *
 * It stays while the next scramble is turned, and goes when that case starts.
 */

import { useMemo, useState } from "react";
import { Check, Play, X } from "lucide-react";
import { type Frame, buildMask } from "@wodzik/cubecore/core";
import { pairsOf } from "../logic/trainerCatalog";
import { reviewContext } from "../logic/trainerReview";
import type { SolutionStep } from "../services/crossCoach";
import type { FollowOnCubeProps } from "./player/FollowOnCube";
import { SolveLine } from "./SolveLine";
import { stageGroupShades } from "./stageGroups";
import { StillClock } from "./crossTraining/Clocks";
import { Way, useCoached } from "./crossTraining/CoachedWay";
import { Habits } from "./crossTraining/Habits";
import { PRIMARY, QUIET, SECONDARY } from "./crossTraining/ui";
import type { TrainerAttempt, TrainerMoveAnalysis, TrainerType } from "../types/trainer";
import { lineParts } from "../logic/crossTraining/execution";
import { type PassMark, advice, misses, pauseText, verdict } from "../logic/crossTraining/passMark";
import { coachSays } from "../logic/crossTraining/coachSays";
import { crossPart, isXCross, pairLine, whereWasThePair } from "../logic/crossTraining/firstPair";
import type { Habit } from "../logic/crossTraining/habits";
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
  /** Its button is the page's main one (without a cube, connecting comes first; after a coach's block, the way back to the plan). */
  main: boolean;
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
  habits?: readonly Habit[];
}

export function TrainerSummary({ attempt: a, mark, analysis, optimalSolutions, main, onRetry, retryHint, onReplay, onCoached, onFollow, note, habits = [] }: TrainerSummaryProps) {
  const [details, setDetails] = useState(false);
  // Given up: then a way is what is wanted.
  const [showWay, setShowWay] = useState(a.isDNF);
  const plan = a.trainMode === "plan";
  const v = verdict(a, mark);
  // The coach and the solver only speak about the cross.
  const cross = useMemo(() => crossPart(a), [a]);
  const coach = canCoach(cross.type);
  const missed = plan ? misses(a, mark) : [];
  // The cross was not what went wrong (or it was looked up): no other way to do it.
  const quiet = isXCross(a) || (a.isDNF && !cross.isDNF) || missed[0] === "wait" || missed[0] === "second" || missed[0] === "hint";
  const coached = useCoached(cross, coach && !quiet);
  // Too many moves and nothing else: the coach's sentence says what to change, so no general one.
  const tip = coach && missed[0] === "moves" ? null : advice(a, mark);
  const wait = pauseText(a);
  const parts = useMemo(() => {
    const colour = stageGroupShades(STAGE[a.type] ?? "Cross")[0];
    const from = plan ? mark.maxPauseMs + 0.001 : FREE_LABEL_MS;
    if (a.firstPair) {
      const pairColour = stageGroupShades("F2L")[0];
      return pairLine(a, a.firstPair, from).map(({ turning, pair, ...p }) => (turning ? { ...p, colour: pair ? pairColour : colour } : p));
    }
    return lineParts(a.moves, from).map(({ turning, ...p }) => (turning ? { ...p, colour } : p));
  }, [a, plan, mark.maxPauseMs]);
  // Only when there was a better way.
  const better = useMemo(() => (!quiet && (a.isDNF || a.overhead > 0) && a.optimalLength > 0 ? suggest(analysis.map((x) => x.move), optimalSolutions) : null), [a, quiet, analysis, optimalSolutions]);
  const facts = [
    plan && a.planMs !== undefined && `Planned for ${(a.planMs / 1000).toFixed(1)} s.`,
    !plan && !a.optimalLength && a.recognitionMs !== undefined && `Recognised in ${(a.recognitionMs / 1000).toFixed(1)} s.`,
    a.firstPair && `The cross took ${(a.firstPair.crossMs / 1000).toFixed(1)} s and ${a.firstPair.crossMoves} moves, and the shortest way is ${a.optimalLength}. With the ${a.secondPair ? "pairs" : "pair"} it was ${a.moveCount} moves.`,
    plan && !a.firstPair && !a.isDNF && `${a.moveCount} moves, and the shortest way is ${a.optimalLength}.`,
    a.caseName && `This was ${a.caseName}.`,
    plan && v.passed && wait && `Your longest pause: ${wait.replace("You paused ", "")}.`,
  ].filter(Boolean);
  const follow = useMemo(() => {
    if (!onFollow) return undefined;
    try {
      const c = reviewContext(cross);
      return (tokens: string[], frame: Frame = c.frame, steps?: SolutionStep[]) =>
        onFollow({ caseState: c.state, frame, tokens, steps, mask: buildMask(c.def.mask(c.variant, c.slots), frame), turnsSinceCase: a.moves.map((m) => m.move) });
    } catch {
      return undefined; // a case that can't be read
    }
  }, [a, cross, onFollow]);
  // What the coach adds, or the solver's nearest way when he has nothing.
  const says = coached && coached !== "none" ? coachSays(coached.comparison, coached.all, { missed: v.passed === false, long: a.overhead > mark.maxOver, told: !!tip }) : null;
  const shortest = coached === "none" ? better : null;
  const way = says?.solution ?? (shortest && { tokens: shortest.tokens, frame: undefined, steps: undefined });
  // Yours was as short as it gets: another one can only be easier to turn.
  const wayName = !a.isDNF && a.overhead <= 0 ? "easier way" : "better way";
  const where = missed.includes("wait") ? whereWasThePair(a) : missed.includes("second") ? whereWasThePair(a, "second") : null;
  const Mark = v.passed ? Check : X;

  return (
    <section aria-label="Last attempt" data-testid="summary" className="flex flex-col gap-6">
      <div>
        <StillClock ms={a.timeMs} />
        <h2 className="flex items-center gap-2 text-[28px] font-semibold text-white mt-5 leading-tight" data-testid="verdict">
          {v.passed !== null && <Mark size={28} strokeWidth={3} style={{ color: v.passed ? "var(--insight-fast)" : "var(--insight-slow)" }} aria-hidden />}
          {v.head}
        </h2>
        <p className="text-[22px] leading-snug text-gray-200 mt-1 max-w-[36ch]" data-testid="why">
          {v.why}
        </p>
      </div>

      {(onRetry || way) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3" data-testid="actions">
          {onRetry && (
            <button onClick={onRetry} className={main ? PRIMARY : `${SECONDARY} h-12! px-6!`}>
              Try this case again
            </button>
          )}
          {way && !a.isDNF && (
            <button onClick={() => setShowWay(!showWay)} aria-expanded={showWay} className={`${SECONDARY} h-12! px-6!`}>
              {showWay ? `Hide the ${wayName}` : `Show ${wayName === "better way" ? "a" : "an"} ${wayName}`}
            </button>
          )}
          {onRetry && retryHint && <p className="text-[15px] text-gray-400">{retryHint}</p>}
        </div>
      )}
      {showWay && way && (
        <div data-testid="coach">
          {says?.solution ? (
            <>
              {says.text && <p className="text-[18px] leading-snug text-gray-200 max-w-[46ch]">{says.text}</p>}
              {says.caption && <p className="text-[15px] text-gray-400">{says.caption}</p>}
              <Way tokens={says.solution.tokens} frame={says.solution.frame} front={says.solution.front} onStep={onCoached && coached && coached !== "none" ? () => onCoached(coached.all) : undefined} />
            </>
          ) : (
            shortest && (
              <>
                <p className="text-[15px] text-gray-400">{shortest.shared > 0 ? `${shortest.tokens.length} moves, starting like yours` : `A way in ${shortest.tokens.length} moves`}</p>
                <Way tokens={shortest.tokens} quietFirst={shortest.shared} onStep={onReplay && (() => onReplay(shortest.alg))} />
              </>
            )
          )}
          {follow && (
            <button onClick={() => follow(way.tokens, way.frame, way.steps)} className={`${SECONDARY} mt-3`}>
              Follow the {wayName} on my cube
            </button>
          )}
        </div>
      )}
      {note && (
        <p role="status" className="text-[18px] text-gray-200">
          {note}
        </p>
      )}

      {habits.length > 0 && <Habits habits={habits} />}

      <div>
        <button className={`${QUIET} -ml-3`} aria-expanded={details} onClick={() => setDetails(!details)}>
          {details ? "Hide details" : "Details"}
        </button>
        {details && (
          <div className="mt-2 flex flex-col gap-5">
            {a.moves.length > 1 && (
              <SolveLine
                parts={parts}
                scaleMs={Math.max(LINE_MS, (parts.at(-1)?.to ?? 0) * 1.02)}
                height={28}
                description={`Turned for ${(a.timeMs / 1000).toFixed(1)} s. ${wait ?? "No pause"}.${a.firstPair ? ` ${v.why}` : ""}`}
              />
            )}
            {(where || tip || (says?.text && !says.solution)) && (
              <p className="text-[18px] leading-snug text-gray-200 max-w-[50ch]" data-testid="advice">
                {[where, tip, says && !says.solution ? says.text : null].filter(Boolean).join(" ")}
              </p>
            )}
            {facts.length > 0 && <p className="text-[18px] text-gray-300 max-w-[50ch]">{facts.join(" ")}</p>}
            {analysis.length > 0 && (
              <div>
                <p className="text-[15px] text-gray-400">{pairsOf(a.type) ? "Your cross" : "Your moves"}{(a.wastedMoveCount ?? 0) > 0 ? ". The underlined ones brought it no closer." : ""}</p>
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
