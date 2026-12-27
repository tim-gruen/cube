/**
 * TrainerSummary — the attempt that just ended: passed or not, and the one fact
 * that decided it. After a miss one instruction as well, as large, for the same
 * case, which is up next (`repeats`); after a pass nothing more. One press away:
 * a better way when there was one. Where this kind of cross keeps costing moves
 * it is open at once, with the idea in it and the place to look at.
 * Under "Details": the attempt drawn as time (a pause is a gap) and its moves. After every tenth try comes what stands out in
 * all of them (crossTraining/Habits).
 *
 * It stays while the next scramble is turned, and goes when that case starts.
 */

import { useEffect, useMemo, useState } from "react";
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
import { QUIET, SECONDARY } from "./crossTraining/ui";
import { NextButton } from "./practice/NextButton";
import type { TrainerAttempt, TrainerMoveAnalysis, TrainerType } from "../types/trainer";
import { lineParts } from "../logic/crossTraining/execution";
import { type PassMark, advice, misses, pauseText, verdict } from "../logic/crossTraining/passMark";
import { coachSays } from "../logic/crossTraining/coachSays";
import { crossPart, isXCross, pairLine } from "../logic/crossTraining/firstPair";
import type { Habit } from "../logic/crossTraining/habits";
import { type SeenIdea, seenIdea } from "../logic/crossTraining/seen";
import type { SituationId } from "../logic/crossTraining/situations";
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
  /** Its button is the page's main one (without a cube, connecting comes first). */
  main: boolean;
  onRetry?: () => void;
  /** The side four turns of which do what the button says; null: not now. */
  bottom: string | null;
  /** Its button is shown (not after the last one of a block, whose way back is the button then). */
  button?: boolean;
  /** In a block of the coach: the result, one sentence, one button, and a way only where it opens by itself. */
  bare?: boolean;
  onReplay?: (solution?: string, moveIndex?: number) => void;
  /** Look at the coach's solutions. */
  onCoached?: (solutions: CoachedSolution[]) => void;
  /** A solution on the cube, turn by turn. Left out: no cube to do it on. */
  onFollow?: (request: FollowRequest) => void;
  /** Said at the end: a new level, a failed save. */
  note?: string | null;
  habits?: readonly Habit[];
  /** The kind of cross this was, when that kind keeps costing moves. */
  costly?: SituationId | null;
  /** One of several planned too briefly. */
  short?: boolean;
  /** The same case comes next by itself: what to do about it is said for that. */
  repeats?: boolean;
  /** Another case instead of that. */
  onOther?: () => void;
  /** This attempt on the cube on screen, turn by turn (after following a piece: where it went). */
  onWatch?: () => void;
  /** The place in a better way that is spoken of; null: no longer. */
  onPeek?: (idea: SeenIdea | null) => void;
  /** What was said to do differently. */
  onSaid?: (text: string) => void;
}

export function TrainerSummary({ attempt: a, mark, analysis, optimalSolutions, main, onRetry, bottom, button = true, bare = false, onReplay, onCoached, onFollow, note, habits = [], costly = null, short = false, repeats = false, onOther, onWatch, onPeek, onSaid }: TrainerSummaryProps) {
  const [details, setDetails] = useState(false);
  // Given up: then a way is what is wanted.
  const [chosen, setShowWay] = useState<boolean | null>(null);
  const plan = a.trainMode === "plan";
  const v = verdict(a, mark);
  // The coach and the solver only speak about the cross.
  const cross = useMemo(() => crossPart(a), [a]);
  const coach = canCoach(cross.type);
  const missed = plan ? misses(a, mark) : [];
  // The cross was not what went wrong (or it was looked up): no other way to do it.
  const quiet = !!a.follow || isXCross(a) || (a.isDNF && !cross.isDNF) || missed[0] === "wait" || missed[0] === "second" || missed[0] === "hint";
  const coached = useCoached(cross, coach && !quiet);
  // Too many moves and nothing else: what to change is read from the better way.
  const long = coach && missed[0] === "moves";
  const tip = long ? null : advice(a, mark, short);
  const wait = pauseText(a);
  const parts = useMemo(() => {
    const colour = stageGroupShades(STAGE[a.type] ?? "Cross")[0];
    const from = plan ? mark.maxPauseMs + 0.001 : FREE_LABEL_MS;
    if (a.firstPair) {
      const pairColour = stageGroupShades("F2L")[0];
      return pairLine(a, a.firstPair, from).map(({ turning, pair, ...p }) => (turning ? { ...p, colour: pair ? pairColour : colour } : p));
    }
    return lineParts(a.follow ? cross.moves : a.moves, from).map(({ turning, ...p }) => (turning ? { ...p, colour } : p));
  }, [a, cross, plan, mark.maxPauseMs]);
  // Only when there was a better way.
  const better = useMemo(() => (!quiet && (a.isDNF || a.overhead > 0) && a.optimalLength > 0 ? suggest(analysis.map((x) => x.move), optimalSolutions) : null), [a, quiet, analysis, optimalSolutions]);
  const facts = [
    plan && a.planMs !== undefined && `Planned for ${(a.planMs / 1000).toFixed(1)} s.`,
    !plan && !a.optimalLength && a.recognitionMs !== undefined && `Recognised in ${(a.recognitionMs / 1000).toFixed(1)} s.`,
    a.firstPair && `The cross took ${(a.firstPair.crossMs / 1000).toFixed(1)} s and ${a.firstPair.crossMoves} turns, and the shortest way is ${a.optimalLength}. With the ${a.secondPair ? "pairs" : "pair"} it was ${a.moveCount} turns.`,
    plan && !a.firstPair && !a.isDNF && `${a.moveCount} turns, and the shortest way is ${a.optimalLength}.`,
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
  const idea = useMemo(() => (says?.solution ? seenIdea(cross, says.solution, costly) : null), [cross, says?.solution, costly]);
  // Only where the moves were what went wrong: beside "go through moves 3 and 4" another way would be a second instruction.
  const teach = !!costly && long && v.passed === false;
  const showWay = chosen ?? (a.isDNF || teach);
  // Said for this very case. The second time it was missed as well it is enough of it.
  const enough = v.passed === false && !!a.retry && !!onOther && !repeats;
  const seen = idea?.cue ?? null;
  // The way itself was right, or there is nothing about this very cross that would not tell its first turns: then what to look for in any.
  const without = says && !says.solution ? says.text : null;
  const todo = v.passed !== false ? null : enough ? "Leave it at that. The next scramble is a new one." : long ? (coached === null ? null : (seen ?? without ?? advice(a, mark))) : tip;
  const spoken = todo !== null && !enough ? todo : null;
  useEffect(() => {
    if (spoken) onSaid?.(spoken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spoken]);
  // Beside the sentence that speaks of it, or the open way.
  const looking = idea && (showWay || (seen !== null && todo === seen)) ? idea : null;
  useEffect(() => {
    if (!looking) return;
    onPeek?.(looking);
    return () => onPeek?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looking]);
  const way = says?.solution ?? (shortest && { tokens: shortest.tokens, frame: undefined, steps: undefined });
  // Yours was as short as it gets: another one can only be easier to turn.
  const wayName = !a.isDNF && a.overhead <= 0 ? "easier way" : "better way";
  const Mark = v.passed ? Check : X;

  return (
    <section aria-label="Last attempt" data-testid="summary" className="flex flex-col gap-6">
      <div>
        {/* Where a way is shown at once, that is what is to be read, without scrolling. Given up: the time says nothing, and after one turn it was 0.000. */}
        {!a.follow && !teach && !a.isDNF && <StillClock ms={a.timeMs} />}
        <h2 className={`flex items-center gap-2 text-[28px] font-semibold text-white leading-tight ${a.follow || teach ? "" : "mt-5"}`} data-testid="verdict">
          {v.passed !== null && <Mark size={28} strokeWidth={3} style={{ color: v.passed ? "var(--insight-fast)" : "var(--insight-slow)" }} aria-hidden />}
          {v.head}
        </h2>
        <p className="text-[22px] leading-snug text-gray-200 mt-1 max-w-[36ch]" data-testid="why">
          {v.why}
        </p>
        {(todo || (repeats && !long) || (long && coached === null)) && (
          <p className="min-h-[3.75rem] text-[22px] leading-snug font-semibold text-white mt-3 max-w-[36ch]" data-testid="todo">
            {(todo || !long) && `${repeats ? "Same scramble again. " : ""}${idea && seen !== null && todo === seen && showWay ? `${idea.see} Do it the way below.` : (todo ?? "")}`}
          </p>
        )}
      </div>

      {((button && onRetry) || way) && (
        <div className="flex flex-col items-start gap-4" data-testid="actions">
          {button && onRetry && <NextButton label={repeats && onOther ? "Next" : "Again"} onClick={repeats && onOther ? onOther : onRetry} bottom={bottom} main={main} />}
          {!bare && ((a.follow?.place && !v.passed && onWatch) || (way && !a.isDNF)) && (
            <div className="-ml-3 flex flex-wrap items-center gap-x-1">
              {a.follow?.place && !v.passed && onWatch && (
                <button onClick={onWatch} className={QUIET}>
                  Watch where it went
                </button>
              )}
              {way && !a.isDNF && (
                <button onClick={() => setShowWay(!showWay)} aria-expanded={showWay} className={QUIET}>
                  {showWay ? `Hide the ${wayName}` : `Show ${wayName === "better way" ? "a" : "an"} ${wayName}`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {showWay && way && (
        <div data-testid="coach">
          {says?.solution ? (
            <>
              {says.caption && <p className="text-[15px] text-gray-400">{says.caption}</p>}
              <Way tokens={says.solution.tokens} frame={says.solution.frame} front={says.solution.front} onStep={onCoached && coached && coached !== "none" ? () => onCoached(coached.all) : undefined} />
              {idea ? (
                <p className="text-[22px] leading-snug text-gray-200 mt-2 max-w-[40ch]" data-testid="idea">
                  {seen !== null && todo === seen ? idea.text : `${idea.see} ${idea.text}`}
                </p>
              ) : (
                says.text && says.text !== todo && <p className="text-[18px] leading-snug text-gray-200 max-w-[46ch]">{says.text}</p>
              )}
            </>
          ) : (
            shortest && (
              <>
                <p className="text-[15px] text-gray-400">{shortest.shared > 0 ? `${shortest.tokens.length} turns, starting like yours` : `A way in ${shortest.tokens.length} turns`}</p>
                <Way tokens={shortest.tokens} quietFirst={shortest.shared} onStep={onReplay && (() => onReplay(shortest.alg))} />
              </>
            )
          )}
          {follow && !bare && (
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

      {!bare && habits.length > 0 && <Habits habits={habits} />}

      {!bare && (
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
            {says?.text && !says.solution && says.text !== todo && (
              <p className="text-[18px] leading-snug text-gray-200 max-w-[50ch]" data-testid="advice">
                {says.text}
              </p>
            )}
            {facts.length > 0 && <p className="text-[18px] text-gray-300 max-w-[50ch]">{facts.join(" ")}</p>}
            {analysis.length > 0 && (
              <div>
                <p className="text-[15px] text-gray-400">{pairsOf(a.type) ? "Your cross" : "Your turns"}{(a.wastedMoveCount ?? 0) > 0 ? ". The underlined ones brought it no closer." : ""}</p>
                <div className="flex flex-wrap items-center -ml-2">
                  {analysis.map((m, i) => (
                    <button
                      key={i}
                      onClick={() => onReplay?.(undefined, i)}
                      disabled={!onReplay}
                      aria-label={`Turn ${i + 1}, ${m.move}${m.wasted ? ", no closer" : ""}. Show the shortest way from here`}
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
            {!coach && optimalSolutions.length > 0 && (
              <div>
                <p className="text-[15px] text-gray-400">{a.optimalLength ? `Ways in ${a.optimalLength} ${a.optimalLength === 1 ? "turn" : "turns"}` : "The algorithm"}</p>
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
      )}
    </section>
  );
}
