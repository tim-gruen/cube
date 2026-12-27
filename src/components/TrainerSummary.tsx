/**
 * TrainerSummary: the attempt that just ended: passed or not, the one fact that
 * decided it, and one sentence. Where there was a better way it stands there at
 * once, under the user's own, and plays on the page's cube (crossTraining/
 * CoachedWay); after one that was as short as it gets, an easier one is a quiet
 * line. That much fits the window (scripts/fit.ts).
 *
 * What is for reading at leisure goes into `below`, under the fold: the
 * attempt drawn as time (a pause is a gap), its turns, and after every tenth
 * try what stands out in all of them (crossTraining/Habits).
 *
 * It stays while the next scramble is turned, and goes when that case starts.
 */

import { type RefObject, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Check, Play, X } from "lucide-react";
import { buildMask } from "@wodzik/cubecore/core";
import { pairsOf } from "../logic/trainerCatalog";
import { reviewContext } from "../logic/trainerReview";
import type { FollowOnCubeProps } from "./player/FollowOnCube";
import { SolveLine } from "./SolveLine";
import { stageGroupShades } from "./stageGroups";
import { StillClock } from "./crossTraining/Clocks";
import { formatTimeMs } from "../logic/statistics";
import { Ways, useCoached } from "./crossTraining/CoachedWay";
import { Habits } from "./crossTraining/Habits";
import { QUIET, SECONDARY } from "./crossTraining/ui";
import type { WayPlayer } from "./crossTraining/useWayPlayer";
import { ANOTHER, NextButton, SAME } from "./practice/NextButton";
import type { TrainerAttempt, TrainerMoveAnalysis, TrainerType } from "../types/trainer";
import { lineParts } from "../logic/crossTraining/execution";
import { type WaysBeside, waysBeside } from "../logic/crossTraining/beside";
import { type PassMark, advice, misses, stopText, verdict } from "../logic/crossTraining/passMark";
import { coachSays } from "../logic/crossTraining/coachSays";
import { crossPart, isXCross, pairLine } from "../logic/crossTraining/firstPair";
import type { Habit } from "../logic/crossTraining/habits";
import { type FlowSays, easierFront, holdFirst } from "../logic/crossTraining/fingers";
import { type StopStory, aroundStop, stopOf } from "../logic/crossTraining/stops";
import { openTurns } from "../services/drillNav";
import { type SeenIdea, seenIdea } from "../logic/crossTraining/seen";
import { seenDrill } from "../logic/crossTraining/ideaTry";
import { Named } from "./practice/Named";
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

const wastes = (a: TrainerAttempt) => a.isDNF || a.overhead > 0;

interface TrainerSummaryProps {
  attempt: TrainerAttempt;
  mark: PassMark;
  /** Per-collapsed-move distance verdicts — empty while still computing. */
  analysis: CrossMoveAnalysis[];
  optimalSolutions: string[];
  onRetry?: () => void;
  /** The side four turns of which do what the button says; null: not now. */
  bottom: string | null;
  /** Its button is shown (not after the last one of a block, whose way back is the button then). */
  button?: boolean;
  /** In a block of the coach: the result, one sentence, the better way, one button. */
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
  /** What is known of its stop, from the same turns before. */
  story?: StopStory | null;
  /** It was one of "until it flows": what that says of it, instead of all else. */
  flow?: FlowSays | null;
  /** The turns are known and still stop: these until they flow. Left out: not now. */
  onFlow?: () => void;
  /** The same case comes next by itself: what to do about it is said for that. */
  repeats?: boolean;
  /** Plays a way on the page's cube. */
  player: WayPlayer;
  /** How the gesture plays the better way, and the side it is made with where it is free for that. */
  playRef: RefObject<(() => void) | null>;
  playBottom: string | null;
  /** Where the details go. */
  below: HTMLElement | null;
  /** Another case instead of that. */
  onOther?: () => void;
  /** This attempt on the cube on screen, turn by turn (after following a piece: where it went). */
  onWatch?: () => void;
  /** The place in a better way that is spoken of; null: no longer. */
  onPeek?: (idea: SeenIdea | null) => void;
  /** The user's way of a cross and a better one, for the see-through cubes; null: no longer. */
  onBeside?: (beside: WaysBeside | null) => void;
  /** What was said to do differently. */
  onSaid?: (text: string) => void;
}

export function TrainerSummary({ attempt: a, mark, analysis, optimalSolutions, onRetry, bottom, button = true, bare = false, onReplay, onCoached, onFollow, note, habits = [], costly = null, short = false, story = null, flow = null, onFlow, repeats = false, player, playRef, playBottom, below, onOther, onWatch, onPeek, onBeside, onSaid }: TrainerSummaryProps) {
  const plan = a.trainMode === "plan";
  const v = flow ? { passed: flow.good, head: flow.head, why: flow.why } : verdict(a, mark, story);
  // The coach and the solver only speak about the cross.
  const cross = useMemo(() => crossPart(a), [a]);
  // A cross with one idea: the way with it, and the turn that is it.
  const drill = useMemo(() => (a.idea ? seenDrill(a) : null), [a]);
  const coach = canCoach(cross.type) && !drill;
  const missed = plan && !flow ? misses(a, mark) : [];
  // It was about something else than the cross, or the way was looked up.
  const quiet = !!flow || !!a.follow || isXCross(a) || (a.isDNF && !cross.isDNF) || missed[0] === "hint";
  // Turns to be saved, so there is another way to see: known at once, before the coach has it.
  const wasted = !quiet && wastes(a);
  const coached = useCoached(cross, coach && !quiet);
  // Too many moves and nothing else: what to change is read from the better way.
  const long = (coach || !!drill) && ["moves", "idea", "pause"].includes(missed[0]) && (missed.includes("moves") || missed.includes("idea"));
  const tip = flow ? flow.todo : long ? null : advice(a, mark, short, story);
  const wait = stopText(a, plan ? mark.maxPauseMs : undefined);
  const around = useMemo(() => {
    const stop = story?.kind === "hands" ? stopOf(a) : null;
    return flow?.practise ?? (stop && aroundStop(stop));
  }, [a, story, flow]);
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
  const better = useMemo(() => (!quiet && (a.isDNF || a.overhead > 0) && a.optimalLength > 0 && !drill ? suggest(analysis.map((x) => x.move), optimalSolutions) : null), [a, quiet, analysis, optimalSolutions]);
  const facts = [
    plan && a.planMs !== undefined && `Planned for ${(a.planMs / 1000).toFixed(1)} s.`,
    !plan && !a.optimalLength && a.recognitionMs !== undefined && `Recognised in ${(a.recognitionMs / 1000).toFixed(1)} s.`,
    a.firstPair && `The cross took ${(a.firstPair.crossMs / 1000).toFixed(1)} s and ${a.firstPair.crossMoves} turns, and the shortest way is ${a.optimalLength}. With the ${a.secondPair ? "pairs" : "pair"} it was ${a.moveCount} turns.`,
    plan && !a.firstPair && !a.isDNF && `${a.moveCount} turns, and the shortest way is ${a.optimalLength}.`,
    a.caseName && `This was ${a.caseName}.`,
    plan && v.passed && wait && `Your longest stop: ${wait.replace("You stopped for ", "")}.`,
  ].filter(Boolean);
  // What the coach adds, or the solver's nearest way when he has nothing.
  const says = coached && coached !== "none" ? coachSays(coached.comparison, coached.all, { missed: v.passed === false, long: a.overhead > mark.maxOver, told: !!tip }) : null;
  const shortest = coached === "none" ? better : null;
  // The same turns, held better: said where the way itself was right.
  const front = useMemo(() => (coach && !a.firstPair && !quiet && !wastes(a) ? easierFront(a) : null), [a, coach, quiet]);
  const held = front && coached && holdFirst(front, says?.solution) ? front : null;
  const idea = useMemo(() => (drill ? drill.seen : says?.solution ? seenIdea(cross, says.solution, costly) : null), [cross, drill, says?.solution, costly]);
  // Said for this very case. The second time it was missed as well it is enough of it.
  const enough = v.passed === false && !!a.retry && !!onOther && !repeats;
  const seen = idea?.cue ?? null;
  // The way itself was right, or there is nothing about this very cross that would not tell its first turns: then what to look for in any.
  const without = says && !says.solution ? says.text : null;
  // To plan the same scramble with, where the way itself is not in sight.
  const cue = v.passed !== false || enough ? null : long ? (coach && coached === null ? null : (seen ?? without ?? advice(a, mark))) : tip;
  useEffect(() => {
    if (cue) onSaid?.(cue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue]);
  const way = (held && { ...held, steps: undefined }) ?? says?.solution ?? (drill && { ...drill.way, frame: drill.way.frame, front: drill.way.front, steps: undefined }) ?? (shortest && { tokens: shortest.tokens, frame: undefined, front: undefined, steps: undefined });
  const beside = useMemo(() => way && waysBeside(cross, way, coach || !!drill), [cross, way, coach, drill]);
  // One sentence: what to do about the miss, or why the other way is better.
  const reason = idea ? `${idea.seeBeside} ${idea.textBeside}`.trim() : (says?.text ?? null);
  const text = (v.passed === false && !long && (enough && !around ? null : tip)) || (flow ? flow.todo : null) || (wasted ? reason : null) || (enough ? "Leave it at that. The next scramble is a new one." : (cue ?? (bare && held ? held.text : null)));
  const looking = idea && text === reason ? idea : null;
  useEffect(() => {
    if (!looking) return;
    onPeek?.(looking);
    return () => onPeek?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looking]);
  const both = wasted && (coach || !!drill) ? beside : null;
  useEffect(() => {
    if (!both) return;
    onBeside?.(both);
    return () => onBeside?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [both]);
  const onFollowWay = useMemo(() => {
    if (!onFollow || !beside) return undefined;
    try {
      const c = reviewContext(cross);
      return () => onFollow({ caseState: beside.state, frame: beside.frame, tokens: beside.better.tokens, steps: way?.steps, mask: buildMask(c.def.mask(c.variant, c.slots), beside.frame), turnsSinceCase: a.moves.map((m) => m.move) });
    } catch {
      return undefined; // a case that can't be read
    }
  }, [a, cross, onFollow, beside, way]);
  const Mark = v.passed ? Check : X;

  const details = !bare && (
    <section aria-label="This try" data-testid="details" className="mb-14 flex flex-col gap-5">
      {habits.length > 0 && <Habits habits={habits} />}
      <h2 className="text-[22px] font-semibold text-white">This try</h2>
      <div className="flex flex-col gap-5">
          {a.moves.length > 1 && (
            <SolveLine
              parts={parts}
              scaleMs={Math.max(LINE_MS, (parts.at(-1)?.to ?? 0) * 1.02)}
              height={28}
              description={`Turned for ${(a.timeMs / 1000).toFixed(1)} s. ${wait ?? "No stop"}.${a.firstPair ? ` ${v.why}` : ""}`}
            />
          )}
          {says?.text && !says.solution && !held && says.text !== text && (
            <p className="text-[18px] leading-snug text-gray-200 max-w-[50ch]" data-testid="advice">
              <Named>{says.text}</Named>
            </p>
          )}
          {facts.length > 0 && <p className="text-[18px] text-gray-300 max-w-[50ch]"><Named>{facts.join(" ")}</Named></p>}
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
        {onCoached && coached && coached !== "none" && (
          <button className={`${QUIET} -ml-3 self-start`} onClick={() => onCoached(coached.all)}>
            Look at more ways
          </button>
        )}
      </div>
    </section>
  );

  // In one row with what the better way can do, where there is one.
  const next = button && onRetry && (
    <div data-testid="actions">
      <NextButton label={repeats && onOther ? ANOTHER : SAME} onClick={repeats && onOther ? onOther : onRetry} bottom={bottom}>
        {!bare && a.follow?.place && !v.passed && onWatch && (
          <button onClick={onWatch} className={QUIET}>
            Watch where it went
          </button>
        )}
      </NextButton>
    </div>
  );

  return (
    <section aria-label="Last attempt" data-testid="summary" className="flex flex-col gap-4 max-sm:gap-3 [@media(max-height:42rem)]:gap-3">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        {/* The time is what a pass is about. After a miss it stands in small beside it; given up it says nothing. */}
        {v.passed !== false && !wasted && !a.follow && <StillClock ms={a.timeMs} />}
        <div className="min-w-0 max-sm:w-full sm:flex-1 sm:basis-64">
          <h2 className="flex items-center gap-2 text-[28px] font-semibold text-white leading-tight" data-testid="verdict" data-now="verdict">
            {v.passed !== null && <Mark size={28} strokeWidth={3} style={{ color: v.passed ? "var(--insight-fast)" : "var(--insight-slow)" }} aria-hidden />}
            {v.head}
            {(v.passed === false || wasted) && !a.follow && !a.isDNF && <span className="pl-3 font-medium tabular-nums text-gray-300">{formatTimeMs(a.timeMs)}</span>}
          </h2>
          <p className="mt-1 max-w-[56ch] text-[18px] leading-snug text-gray-200 sm:text-[22px]" data-testid="why" data-now="why">
            <Named>{v.why}</Named>
          </p>
          {(text || (wasted && coached === null)) && (
            <p className={`mt-2 min-h-[1.875rem] max-w-[58ch] text-[18px] sm:text-[22px] leading-snug text-pretty ${v.passed === false ? "font-semibold text-white" : "text-gray-200"}`} data-testid="todo" data-now="todo">
              {text && <Named>{text}</Named>}
            </p>
          )}
          {note && (
            <p role="status" className="mt-2 text-[18px] text-gray-200" data-testid="level-note" data-now="note">
              {note}
            </p>
          )}
        </div>
      </div>

      {wasted ? (
        // Its room is there before it is.
        (beside || (coach && coached === null)) && (
          <div className="min-h-19">
            {beside && (
              <Ways beside={beside} label="Better" front={way?.front} player={player} onFollow={onFollowWay} bottom={playBottom} playRef={playRef}>
                {next}
              </Ways>
            )}
          </div>
        )
      ) : (
        beside &&
        (held || says?.solution) &&
        // A stop is looked into with the same turns again: no other way beside that.
        v.passed !== false &&
        !bare && (
          <div>
            <p className="text-[15px] text-gray-400 max-sm:truncate"><Named>{held?.caption ?? says?.text ?? says?.caption}</Named></p>
            <Ways beside={{ ...beside, yours: undefined }} front={way?.front} player={player} playRef={playRef} bottom={playBottom} />
          </div>
        )
      )}

      {!(wasted && beside) && next}
      {around && !bare && around.length > 2 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-now="hands">
          <button className={`${SECONDARY} h-12!`} onClick={() => openTurns(around)}>
            Practise {around.join(" ")}
          </button>
          {onFlow && (
            <button className={QUIET} onClick={onFlow}>
              The whole cross until it flows
            </button>
          )}
        </div>
      )}
      {below && details && createPortal(details, below)}
    </section>
  );
}
