/**
 * SolveAnalysis — modal breakdown of a single completed solve.
 *
 * Opened by tapping the just-finished solve on the Solve page (optionally
 * at a verdict item or a stage — `initialFocus`), or any past solve in the
 * history list — same component either way, since both cases boil down to
 * "here's a SolveRecord, render it". Also the read-only view of a share link.
 *
 * Content, for the solve's own method (logic/insights — no solver beyond
 * the cross's optimal length, nothing for Roux / ZZ):
 *   0. the takeaway (what cost the most, what to do next time), the cross
 *      with its planning time and the waits in F2L one by one (SolveWaits);
 *   1. compared with the user's own solves — ✓ rows, ✗ cards with "Show me" (the replay
 *      loops that moment) and "Train" (the matching trainer / drill);
 *   2. where the seconds went — turning / waiting / mistakes, and the
 *      solve's timeline;
 *   3. the stages as a scorecard (vs the user's usual, or vs a sub-X level);
 *   4. the solve's moves;
 *   5. other views — the stages as another method would split them (the
 *      plain per-stage list, boundaries only), and the Analyze page.
 * A real-time replay of the solve (scramble -> solved) on cubecore's
 * <cube-player> sits beside it (above it, sticky, on phones). Under it, two
 * pills: Focus (the step's pieces in colour, its slot turned to you) and,
 * for a solve with a recorded orientation track, Gyro (the cube turned as
 * it was held — SolveReplay; the gyro's view wins over the focus's turn, the
 * focus keeps its colours; off while a step compare is open, which has its
 * own fixed view).
 *
 * Gyroscope solves (rotations recorded): the moves everywhere are as held,
 * the y / x / z among them; the header counts the y regrips, the budget has
 * their waiting as "Cube rotations" and the stage rows say which pair had
 * them (logic/insights/rotations). Its step
 * caption offers, for the cross and each F2L pair (desktop only), "Compare
 * with Optimal · Algorithm": the pane widens (eased) and the replay and a
 * second cube of the same size play the step side by side from its start,
 * under one header and one transport (analysis/StepCompare).
 *
 * IMPORTANT: the replay is built from the RAW move list
 * (record.moves), not record.reducedMoves. StageBoundary.moveIndex (and
 * therefore StageTiming.startMoveIndex/endMoveIndex) is an index into the
 * raw, one-quarter-turn-per-entry stream that stage detection actually
 * walked — reducedMoves collapses runs (R,R -> R2) purely for display/
 * counting, which shortens and shifts indices. Feeding the player anything
 * other than the raw stream makes every stage-jump land on the wrong move
 * as soon as the solve contains any double/triple turn before that point.
 *
 * CFOP, Roux, and LBL boundaries are always present on the record (tracked
 * in parallel, see logic/stageDetection); the analysis is of record.method
 * (the session's configured solving method — see StoredSession.solveMethod,
 * chosen by the user, not auto-detected), the other two are plain stage
 * lists under "Other views".
 */

import { useMoveReading } from "../hooks/useMoveReading";
import { type CurrentItem, type DisplayItem, displayItems, heldTokens, isCurrent, plainTokens, playbackItems, rotationCount } from "../logic/solveRotations";
import { stopOfRaw, turnStops } from "../logic/turnSnap";
import { cubeLabel } from "../services/cubeRegistry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Play, RotateCcw, Trash2, Link2, Check, Columns2 } from "lucide-react";
import { openAnalyze } from "../services/analyzeNav";
import type { SolveMethod, SolveRecord } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import { SolveReplay, type SolveReplayRef } from "./SolveReplay";
import { SolveTimeline } from "./SolveTimeline";
import { METHOD_DETECTORS } from "../logic/stageDetection/methodRegistry";
import { lblStageDetector } from "../logic/stageDetection/lblStages";
import { cfopStageDetector, rouxStageDetector, computeStageBoundaries, startStateOf } from "../logic/stageDetection/methodTracker";
import { ROUX_DETAIL_VERSION } from "../logic/stageDetection/rouxStages";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";
import { computeStageTimings, type StageTiming } from "../logic/stageDetection/stageTiming";
import { formatTimeMs } from "../logic/statistics";
import { patchSolve } from "../services/solveStore";
import { buildShareUrl, shareBlocker } from "../logic/shareLink";
import { copyText } from "../logic/clipboard";
import { stageDescription } from "./stageDescriptions";
import { type StageCase, caseLocation, caseTitle, crossCaseOf, isRealCase, solveCases } from "../logic/solveCases";
import { drillCase } from "../logic/caseStats";
import { openDrill } from "../services/drillNav";
import { openTrainer } from "../services/trainerNav";
import { CaseAlgorithmsModal } from "./CaseAlgorithmsModal";
import { useSolveInsights } from "../hooks/useSolveInsights";
import { useSolverFacts } from "../hooks/useSolverFacts";
import { resolveDrill } from "../services/insightDrill";
import { buildTimeline, plainTimeline } from "../logic/insights/timelineModel";
import { crossDownFrame, crossFaceOf, heldLetter, heldName } from "../logic/insights/held";
import type { PairEfficiency } from "../logic/insights/pairEfficiency";
import { pairMovesItems } from "../logic/insights/pairMovesItems";
import { boundariesOf } from "../logic/insights/facts";
import { SolveWaits } from "./analysis/SolveWaits";
import { useLevelChoice, useTakeaway } from "../hooks/useTakeaway";
import { saveLevelChoice } from "../services/goalLevel";
import { type Level, autoLevel } from "../logic/insights/levels";
import { MIN_SAMPLES, type FocusTarget, type Slot, type UnitFacts, type VerdictItem } from "../logic/insights/types";
import { VerdictCards } from "./analysis/VerdictCards";
import { BudgetBar } from "./analysis/BudgetBar";
import { StageScorecard } from "./analysis/StageScorecard";
import { stepFocuses, turnedView } from "../logic/stepFocus";
import { frameQuaternion } from "../logic/frameView";
import { compareJob } from "../logic/insights/stepCompare";
import { COMPARE_GRID, COMPARE_REPLAY_CELL, type CompareMode, StepCompare } from "./analysis/StepCompare";
import { useReplayFocus, useReplayGyro } from "../hooks/useReplayFocus";
import { useSolveTrack } from "../hooks/useSolveTrack";
import { stageGroupShades } from "./stageGroups";

interface SolveAnalysisProps {
  record: SolveRecord;
  onClose: () => void;
  /** Re-scramble to this exact solve's scramble and attempt it again — omit to hide the button. */
  onUseScramble?: (scramble: string) => void;
  /** Sessions this solve can be moved to (the caller excludes the one it's already in) — omit/empty to hide the move control. */
  moveTargets?: { id: string; name: string }[];
  onMoveToSession?: (sessionId: string) => void;
  /** "Create a brand-new session and move this solve into it" — appended as the last option of the move select. */
  onMoveToNewSession?: () => void;
  /** Delete this solve permanently (double-click confirmed here) — omit to hide the button. */
  onDelete?: () => void;
  /** Leave this solve out of the averages and the comparisons, or count it again; omit to hide the button. */
  onToggleCount?: () => void;
  /** Hide time (header, TPS, per-stage recog/exec/total) and show move count instead — see StoredSession.moveCountOnly. */
  moveCountOnly?: boolean;
  /** A solve opened from a share link: nothing is written to storage and there is no share button. */
  readOnly?: boolean;
  /** Small label next to the result, e.g. "Shared solve". */
  notice?: string;
  /** Open at a verdict item (selected, the replay parked a second before it) or at a stage's row. Nothing plays by itself. */
  initialFocus?: FocusTarget;
}

type DisplayMethod = Exclude<SolveMethod, "unknown">;
const METHODS: DisplayMethod[] = ["CFOP", "LBL", "Roux"];
// Return type is `| undefined` deliberately: solves recorded by a build
// older than a method's tracking lack that field in localStorage, whatever
// the (present-tense) SolveRecord type claims — currently only `lbl`, which
// shipped later than cfop/roux. See the healing effect in the component.
const BOUNDARIES_BY_METHOD: Record<DisplayMethod, (record: SolveRecord) => StageBoundary[] | undefined> = {
  CFOP: (record) => record.cfop,
  Roux: (record) => record.roux,
  LBL: (record) => record.lbl,
};

/** The replay's timings in a move-count-only session: one array, so its effects do not re-run on each render (review A4). */
const NO_TIMINGS: readonly StageTiming[] = [];
function formatMs(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

/** A cube rotation (gyroscope) among the moves: bold yellow on a tint, so it stands out. */
function RotationMark({ move, title = "Cube rotation", current = false }: { move: string; title?: string; current?: boolean }) {
  return (
    <span className={`font-bold rotation-mark rotation-mark-bg rounded px-1 ${current ? "ring-1 ring-amber-400" : ""}`} title={title}>
      {move}
    </span>
  );
}

/** Moves, the rotations among them marked, and the one the replay is at framed. */
function MoveText({ items, current }: { items: readonly DisplayItem[]; current: CurrentItem | null }) {
  return (
    <>
      {items.map((m, i) => {
        const now = isCurrent(m, current);
        return (
          <span key={i}>
            {i > 0 && " "}
            {m.rotation ? (
              <RotationMark move={m.move} current={now} />
            ) : now ? (
              <span className="rounded px-0.5 -mx-0.5 bg-sky-400/20 text-white ring-1 ring-sky-400/70">{m.move}</span>
            ) : (
              m.move
            )}
          </span>
        );
      })}
    </>
  );
}

/** Which of the case's algorithms the stage's moves did (by effect), and the moves before it — or "own way". */
function DoneWith({ stageCase }: { stageCase: StageCase }) {
  const d = stageCase.done;
  if (!d) {
    return (
      <span className="text-[10px] text-gray-500 italic" title="The moves did none of this case's algorithms — intuitive, or one you haven't added to the set">
        own way
      </span>
    );
  }
  // Variant names start with the case's ("OLL 39 [Main] - (R U F)"): the rest says which.
  const short = d.variantName.startsWith(stageCase.name) ? d.variantName.slice(stageCase.name.length).replace(/^\s*-?\s*/, "") : d.variantName;
  return (
    <span className="text-[10px] text-emerald-300/90" title={`Done with ${d.variantName}: ${d.alg}${d.setup ? ` — after ${d.setup} setup ${d.setup === 1 ? "move" : "moves"}` : ""}`}>
      ✓ {short || "its algorithm"}
      {d.setup > 0 && <span className="text-gray-400"> · {d.setup} setup</span>}
    </span>
  );
}

/** The step caption's way into the compare (desktop only): Optimal · Algorithm — the compare's own header switches and closes it. */
function CompareChoice({ cross, hasAlg, onPick }: { cross: boolean; hasAlg: boolean; onPick: (m: CompareMode) => void }) {
  const opt = (label: string, value: CompareMode, title: string) => (
    <button onClick={() => onPick(value)} title={title} className="rounded-md px-2 py-0.5 font-semibold text-gray-300 border border-white/10 bg-white/[0.03] hover:text-white hover:bg-white/[0.07] hover:border-white/20 transition-colors">
      {label}
    </button>
  );
  return (
    <div className="hidden sm:flex w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 -mt-2 text-[11px]">
      <Columns2 size={12} className="text-gray-500" />
      <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mr-1">Compare with</span>
      {opt("Optimal", "optimal", `The fewest moves for this ${cross ? "cross" : "pair"} from where it started, side by side with yours`)}
      {!cross && (
        <>
          {hasAlg ? (
            opt("Algorithm", "alg", "The case's standard algorithm (with its pre-AUF), side by side with yours")
          ) : (
            <span className="text-gray-500 px-1" title="A piece was stuck in another slot, or the case wasn't recognised">
              no standard algorithm for this case
            </span>
          )}
        </>
      )}
    </div>
  );
}

// The steps as a table: the time columns (recog / exec, total), the same width in the header and in each row.
const RECOG_EXEC_COL = "w-[6.75rem] shrink-0 text-right";
const TOTAL_COL = "w-12 shrink-0 text-right";

function StageTimingRow({
  timing,
  onJump,
  moveCountOnly = false,
  stageCase,
  onOpenCase,
  cross,
  practise,
  items,
  current,
}: {
  timing: StageTiming;
  /** The stage's moves as seen, rotations included (a solve with rotations recorded). */
  items: DisplayItem[];
  /** Where the replay is. */
  current: CurrentItem | null;
  onJump: (stage: string, moveIndex: number) => void;
  moveCountOnly?: boolean;
  /** The algorithm case this stage started from (F2L / OLL / PLL / CMLL). */
  stageCase?: StageCase;
  onOpenCase?: (c: StageCase) => void;
  /** The cross (CFOP): its optimal length (null: still computing). */
  cross?: { optimal: number | null };
  /** Practise this stage's exact case in Steps (the cross, an F2L pair, OLL, PLL). */
  practise?: { onClick: () => void; title: string };
}) {
  const reached = timing.startMoveIndex !== null;
  // A stage with 0 moves either completed as a side effect of the previous
  // stage's last move (cascade — one turn satisfied two stages at once) or
  // was already done before the solve even started (e.g. cross pre-solved
  // by the scramble). Either way there's no dedicated execution to jump to.
  const skipped = timing.moveCount === 0;

  return (
    <div
      className={`group relative px-2.5 py-2 rounded-lg transition-colors ${
        reached ? "hover:bg-white/[0.05] cursor-pointer" : "opacity-60"
      }`}
      onClick={reached ? () => onJump(timing.stage, timing.startMoveIndex!) : undefined}
      title={reached ? "Jump the player to this stage" : undefined}
    >
      {reached && (
        <Play
          size={9}
          className="absolute left-0.5 top-3 opacity-0 group-hover:opacity-100 transition-opacity"
          style={{ color: "var(--accent-bright)" }}
          fill="currentColor"
        />
      )}
      {/* Line 1: the step, its case and how it was done. Line 2: its moves, and the times in the table's columns. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-semibold text-gray-100">{stageDescription(timing.stage, timing.detail)}</span>
        {skipped ? (
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400/80">Skip</span>
        ) : (
          <span className="whitespace-nowrap text-[11px] text-gray-400 font-mono tabular-nums">{timing.moveCount} moves</span>
        )}
        {!skipped && isRealCase(stageCase) && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenCase?.(stageCase);
            }}
            className="text-[11px] font-semibold rounded-md px-1.5 py-0.5 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-colors"
            title="This case's algorithms and your stats for it"
          >
            {caseTitle(stageCase)}
          </button>
        )}
        {!skipped && stageCase?.after ? (
          <span className="text-[10px] text-gray-400" title="A piece of the pair was stuck in another slot: the case came up once it was out">
            after {stageCase.after} {stageCase.after === 1 ? "move" : "moves"}
          </span>
        ) : null}
        {!skipped && isRealCase(stageCase) && stageCase.done !== undefined && (
          <DoneWith stageCase={stageCase} />
        )}
        {!skipped && cross && (
          <>
            {cross.optimal === null ? (
              <span className="text-[10px] text-gray-500">optimal …</span>
            ) : timing.moveCount <= cross.optimal ? (
              <span className="whitespace-nowrap text-[11px] font-semibold rounded-md px-1.5 py-0.5 bg-emerald-500/10 text-emerald-300" title={`The shortest cross here is ${cross.optimal} moves — yours too`}>
                optimal ✓
              </span>
            ) : (
              <span
                className="whitespace-nowrap text-[11px] font-semibold rounded-md px-1.5 py-0.5 bg-amber-500/10 text-amber-300"
                title={`The shortest cross here is ${cross.optimal} moves — yours took ${timing.moveCount}`}
              >
                optimal {cross.optimal} (+{timing.moveCount - cross.optimal})
              </span>
            )}
          </>
        )}
        {!skipped && stageCase?.name === "other" && (
          <span className="text-[10px] text-gray-500" title="Not one of the set's cases (e.g. a piece was in another slot)">
            not a standard case
          </span>
        )}
        {!skipped && practise && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              practise.onClick();
            }}
            className="ml-auto whitespace-nowrap text-[11px] font-semibold rounded-md px-1.5 py-0.5 text-gray-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            title={practise.title}
          >
            Practise →
          </button>
        )}
      </div>
      {(items.length > 0 || (!skipped && !moveCountOnly)) && (
        <div className="flex items-baseline gap-2 mt-0.5 text-[11px] font-mono">
          <p className="flex-1 min-w-0 text-gray-400 truncate">
            <MoveText items={items} current={current} />
          </p>
          {!skipped && !moveCountOnly && (
            <>
              <span className={`${RECOG_EXEC_COL} tabular-nums text-gray-400`} title="Recognition / execution time">
                {timing.stage !== "auf" && (
                  <>
                    {formatMs(timing.recognitionMs)}
                    <span className="text-gray-600"> / </span>
                    <span className="text-gray-300">{formatMs(timing.executionMs)}</span>
                  </>
                )}
              </span>
              <span className={`${TOTAL_COL} tabular-nums text-gray-100 font-semibold`} title="Total time for this stage">
                {formatMs(timing.totalMs)}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const isPhone = () => typeof window !== "undefined" && !window.matchMedia("(min-width: 640px)").matches;

export function SolveAnalysis({
  record,
  onClose,
  onUseScramble,
  moveTargets,
  onMoveToSession,
  onMoveToNewSession,
  onDelete,
  onToggleCount,
  moveCountOnly = false,
  readOnly = false,
  notice,
  initialFocus,
}: SolveAnalysisProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  // Shown when the clipboard is unavailable, so the link can still be copied by hand.
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const shareUnavailable = shareBlocker(record) !== null;

  async function handleShare() {
    const url = buildShareUrl(record, { moveCountOnly });
    if (!url) return;
    if (await copyText(url)) {
      setManualUrl(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setManualUrl(url);
    }
  }
  // Display text: collapsed, compact (R2 instead of R R).
  // Rotations (gyroscope): the moves as seen, with the x / y / z between them.
  const reading = useMoveReading();
  const held = useMemo(() => heldTokens(record, reading), [record, reading]);
  const rotations = held ? rotationCount(held) : null;
  // Without rotations: lettered with the cross on the bottom, like the verdict's texts and the note under them (UX M3).
  const tokens = useMemo(() => {
    if (held) return held;
    const face = crossFaceOf(boundariesOf(record));
    const frame = face ? crossDownFrame(face) : null;
    return plainTokens(record).map((t) => (frame && t.kind === "move" ? { ...t, move: heldLetter(frame, t.move) } : t));
  }, [held, record]);
  const displayMoves = useMemo(() => displayItems(tokens, 0, record.moves.length), [tokens, record.moves.length]);
  // A raw move's name as the move list letters it (the verdict's texts); without rotations,
  // lettered with the cross on the bottom (UX M3).
  const nameOf = useMemo(() => {
    if (!held) return heldName(record, boundariesOf(record));
    const names = new Map<number, string>();
    for (const t of held) if (t.kind === "move" && !names.has(t.index)) names.set(t.index, t.move);
    return (i: number) => names.get(i) ?? record.moves[i]?.move ?? "";
  }, [held, record]);
  // The move the replay is at, framed in the lists.
  const [current, setCurrent] = useState<CurrentItem | null>(null);
  // Snapping the timeline to turns: the replay's own items (a merged U U is one stop), and the one it shows now.
  const turns = useMemo(() => turnStops(playbackItems(tokens), (i) => record.moves[i]?.relativeMs), [tokens, record.moves]);
  const playheadMs = current ? (turns[stopOfRaw(turns, current.rotation ? current.after - 1 : current.last)]?.ms ?? null) : null;
  const ownMethod: DisplayMethod = record.method !== "unknown" ? record.method : "CFOP";
  const [method, setMethod] = useState<DisplayMethod>(ownMethod);
  const cubeRef = useRef<SolveReplayRef>(null);
  const replayBoxRef = useRef<HTMLDivElement>(null);

  // Self-heal solves recorded by older builds: no `lbl` field at all (which
  // used to white-screen this modal — undefined.map in computeStageTimings),
  // or CFOP/LBL boundaries without the face/slot details the stage cases
  // and the cross face depend on. Roux's own stageDetail encoding is
  // versioned separately (ROUX_DETAIL_VERSION) rather than presence-checked
  // like cfop/lbl: it has already changed shape twice (detail added, then
  // sb/cmll's exact letters redefined) since the `roux` field itself
  // shipped, and each time, a record already healed under the OLDER shape
  // has real-looking detail strings that a bare "is detail present" check
  // can't tell apart from current data — it would stay stuck on the stale
  // details forever instead of healing on next open. The full move log +
  // scramble are on the record, so the boundaries are recomputed exactly,
  // shown, and written back to storage (re-stamped with the current
  // version) — a one-time cost per record each time this needs re-running.
  const [healed, setHealed] = useState<{ cfop: StageBoundary[]; lbl: StageBoundary[]; roux: StageBoundary[] } | null>(null);
  useEffect(() => {
    setHealed(null);
    const lacksDetail = (bs: StageBoundary[] | undefined, stage: string) => {
      const b = bs?.find((x) => x.stage === stage);
      return b !== undefined && b.detail === undefined;
    };
    if (
      record.lbl !== undefined &&
      !lacksDetail(record.cfop, "cross") &&
      !lacksDetail(record.lbl, "cross") &&
      record.rouxDetailVersion === ROUX_DETAIL_VERSION &&
      record.stagesVersion === STAGES_VERSION
    )
      return;
    const startState = startStateOf(record.scramble);
    const timedMoves = record.moves.map((m) => ({ move: m.move, relativeMs: m.relativeMs }));
    const cfop = computeStageBoundaries(cfopStageDetector, timedMoves, startState);
    const lbl = computeStageBoundaries(lblStageDetector, timedMoves, startState);
    const roux = computeStageBoundaries(rouxStageDetector, timedMoves, startState);
    setHealed({ cfop, lbl, roux });
    if (!readOnly) patchSolve(record.id, { cfop, lbl, roux, rouxDetailVersion: ROUX_DETAIL_VERSION, stagesVersion: STAGES_VERSION });
  }, [record, readOnly]);

  const HEALED_KEY: Record<DisplayMethod, keyof NonNullable<typeof healed>> = { CFOP: "cfop", LBL: "lbl", Roux: "roux" };
  const boundariesFor = (m: DisplayMethod) => healed?.[HEALED_KEY[m]] ?? BOUNDARIES_BY_METHOD[m](record) ?? [];
  // memoised: the replay's segment and focus effects depend on `timings`, and this re-renders on every move played (review A4)
  const boundaries = useMemo(() => boundariesFor(method), [healed, record, method]); // eslint-disable-line react-hooks/exhaustive-deps
  const ownBoundaries = useMemo(() => boundariesFor(ownMethod), [healed, record, ownMethod]); // eslint-disable-line react-hooks/exhaustive-deps
  const timings = useMemo(() => computeStageTimings(METHOD_DETECTORS[method].stages, boundaries, record.moves), [method, boundaries, record.moves]);
  // Which algorithm case each stage started from (CFOP: F2L / OLL / PLL; Roux: CMLL).
  const cases = useMemo(() => solveCases(record, method, boundaries), [record, method, boundaries]);
  const ownCases = useMemo(() => (method === ownMethod ? cases : solveCases(record, ownMethod, ownBoundaries)), [method, ownMethod, cases, record, ownBoundaries]);

  // The insights (facts, baselines, verdict) of the solve's own method; nothing for a move-count-only session.
  const insights = useSolveInsights(moveCountOnly ? null : record, { readOnly, nameOf });
  const { facts, baselines, verdict, rest, pending } = insights;
  const { takeaway } = useTakeaway(moveCountOnly ? null : record, { readOnly });
  const solverFacts = useSolverFacts(record, ownBoundaries, facts);
  const crossOptimal = solverFacts?.cross?.optimal ?? null;
  // F2L pair move efficiency (user feedback 5): null while the solver works.
  const pairEfficiency = solverFacts?.pairEfficiency ?? null;
  const crossCase = useMemo(() => (record.method === "CFOP" ? crossCaseOf(record, ownBoundaries) : null), [record, ownBoundaries]);
  const analysed = !moveCountOnly && !!facts && !!verdict && method === ownMethod && record.method !== "unknown";
  const model = useMemo(() => {
    if (!facts || !verdict) return null;
    const m = buildTimeline(record, facts, baselines, verdict, "fit");
    // still comparing: no differences yet (UX S1); a PB: no pins — its one ✗ is a neutral "Next:" (N3 / S11)
    if (pending && !readOnly && verdict.state !== "broken" && verdict.state !== "dnf") return plainTimeline(m);
    return verdict.state === "pb" ? { ...m, pins: [], blocks: m.blocks.map(({ itemId: _, ...b }) => b) } : m;
  }, [record, facts, baselines, verdict, pending, readOnly]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openUnit, setOpenUnit] = useState<string | null>(null);
  const [mode, setMode] = useState<"you" | "level">("you");
  const storedChoice = useLevelChoice();
  // a shared solve writes nothing (N4): its choice holds for this modal only
  const [ownChoice, setOwnChoice] = useState<Level | "auto" | null>(null);
  const levelChoice = ownChoice ?? storedChoice;
  const usual = baselines && baselines.n >= MIN_SAMPLES ? baselines.total.median : null;
  const level = levelChoice === "auto" ? autoLevel(usual) : levelChoice;
  const changeLevel = (l: number | "auto") => {
    const next = l === "auto" ? "auto" : (l as Level);
    if (readOnly) setOwnChoice(next);
    else saveLevelChoice(next);
  };

  // pairs that took too many moves: appended after the verdict, never ranked into it
  const lateBad = useMemo(() => (facts && !moveCountOnly && record.method === "CFOP" ? pairMovesItems(record, facts, pairEfficiency) : []), [record, facts, pairEfficiency, moveCountOnly]);
  const allItems = useMemo(
    () => (verdict ? [...verdict.bad, ...verdict.good, ...(rest?.bad ?? []), ...(rest?.good ?? []), ...(rest?.focus ? [rest.focus] : []), ...lateBad] : []),
    [verdict, rest, lateBad]
  );
  // Step focus in the replay (stepFocus.ts): the step's pieces, its slot turned to face you, a caption.
  const [focusOn, toggleFocus] = useReplayFocus();
  // Gyro in the replay: the cube turned as it was held (the solve's orientation track, read in the background).
  const [gyroOn, toggleGyro] = useReplayGyro();
  const track = useSolveTrack(record);
  const focuses = useMemo(() => {
    if (moveCountOnly || method !== "CFOP" || ownMethod !== "CFOP") return null;
    const f = stepFocuses(record, ownBoundaries, ownCases, pairEfficiency, facts?.units);
    return Object.keys(f).length ? f : null;
  }, [moveCountOnly, method, ownMethod, record, ownBoundaries, ownCases, pairEfficiency, facts]);
  const [focusStage, setFocusStage] = useState<string | null>(null);
  const shownFocus = focusOn && focusStage ? (focuses?.[focusStage] ?? null) : null;
  // Compare the focused step (the cross, an F2L pair) with the optimal / its standard algorithm — desktop only.
  const [compare, setCompare] = useState<{ unit: string; mode: CompareMode } | null>(null);
  const closeCompare = useCallback(() => {
    cubeRef.current?.compareClose();
    setCompare(null);
  }, []);
  const compareUnit = compare?.unit ?? (shownFocus && (shownFocus.kind === "cross" || shownFocus.kind === "pair") ? shownFocus.unit : null);
  const compareTarget = useMemo(() => {
    if (!compareUnit || !facts) return null;
    const u = facts.units.find((x) => x.id === compareUnit);
    let job = null;
    try {
      job = compareJob(record, facts, ownBoundaries, compareUnit);
    } catch {
      job = null;
    }
    if (!u || !job || u.startMove === null || u.endMove === null) return null;
    return { job, unit: u, key: `${record.id}|${crossFaceOf(ownBoundaries) ?? "-"}|${compareUnit}|${u.startMove}:${u.endMove}` };
  }, [compareUnit, facts, record, ownBoundaries]);
  const compareFocus = compare ? (focuses?.[compare.unit] ?? null) : null;
  const compareView = useMemo(() => {
    const face = crossFaceOf(ownBoundaries);
    return face && compareFocus ? turnedView(frameQuaternion(crossDownFrame(face)), compareFocus.turnDeg) : null;
  }, [ownBoundaries, compareFocus]);
  // Another step focused (a row, a "Show me", focus off): the compare closes.
  useEffect(() => {
    if (compare && focusStage !== compare.unit) setCompare(null);
  }, [compare, focusStage]);
  useEffect(() => setCompare(null), [record.id]);
  const comparing = !!(compare && compareTarget && compareFocus && compareView);
  // Your side of the compare: the step's moves (the one the replay is at framed) and how many of them it has done.
  const yoursCompare = (() => {
    if (!comparing) return null;
    const { startMove: start, endMove: end, moves } = compareTarget.unit;
    if (start === null || end === null) return null;
    const items = displayItems(tokens, start, end);
    const turns = items.filter((m) => !m.rotation);
    // the last raw move done (at a rotation: the one before it)
    const at = current ? (current.rotation ? current.after - 1 : current.last) : -1;
    const done = turns.filter((m) => m.last <= at).length;
    return { start, end, moves, done, total: turns.length, text: <MoveText items={items} current={current} /> };
  })();

  /** Focus the replay on a step the user picked (null: follow the playhead). */
  const pinFocus = useCallback(
    (unit: string | null | undefined) => {
      closeCompare();
      cubeRef.current?.pinFocus(unit && focuses?.[unit] ? unit : null);
    },
    [focuses, closeCompare]
  );

  const seekToUnit = useCallback(
    (id: string) => {
      const u = facts?.units.find((x) => x.id === id);
      if (u && u.startMove !== null) {
        pinFocus(id);
        cubeRef.current?.seekToStage(id, u.startMove);
      }
    },
    [facts, pinFocus]
  );

  const showItem = (item: VerdictItem) => {
    setSelectedId(item.id);
    if (!item.replay) return;
    pinFocus(item.unit);
    cubeRef.current?.playRange(item.replay.fromMs, item.replay.toMs);
    if (isPhone()) replayBoxRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  /** A moment of the solve, looped in the replay. */
  const playMoment = (fromMs: number, toMs: number, unit: string | null) => {
    pinFocus(unit);
    cubeRef.current?.playRange(fromMs, Math.min(toMs, record.timeMs));
    if (isPhone()) replayBoxRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  /** A scrub of the timeline: the replay to that turn, the focus following it (a pin let go); let go: its stage's row opens. */
  const scrubTo = (ms: number, unit: string | null, done: boolean) => {
    cubeRef.current?.pinFocus(null);
    cubeRef.current?.seekTo(ms);
    if (done && unit) setOpenUnit(unit);
  };
  const pick = (target: FocusTarget) => {
    const item = target.itemId ? allItems.find((x) => x.id === target.itemId) : undefined;
    if (item) return showItem(item);
    if (target.unit) {
      setOpenUnit(target.unit);
      seekToUnit(target.unit);
    }
  };

  // Opened at an item or a stage (from the Solve page): select it and park the replay — nothing plays.
  useEffect(() => {
    if (!initialFocus) return;
    const item = initialFocus.itemId ? allItems.find((x) => x.id === initialFocus.itemId) : undefined;
    if (item) {
      setSelectedId(item.id);
      if (item.replay) {
        pinFocus(item.unit);
        cubeRef.current?.seekTo(Math.max(0, item.replay.fromMs - 1000));
      }
    } else if (initialFocus.unit) {
      setOpenUnit(initialFocus.unit);
      seekToUnit(initialFocus.unit);
    }
    // once per solve opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.id]);

  // "Practise →": the cross — that exact cross in Steps (no algorithm to it); a case (F2L, OLL, PLL,
  // CMLL) — its algorithms in Practice → Algorithms, where the one to use is.
  const practiseFor = (stage: string, stageCases: Record<string, StageCase> = cases, cfop = method === "CFOP"): { onClick: () => void; title: string } | undefined => {
    if (readOnly) return undefined;
    if (stage === "cross") {
      if (!cfop || !crossCase || !crossOptimal) return undefined;
      return {
        title: `This exact cross in Steps → Cross (Recognize, optimal ${crossOptimal})`,
        onClick: () => {
          onClose();
          openTrainer({ type: "cross", level: crossOptimal, bottom: crossCase.face, virtual: true, caseState: crossCase.start });
        },
      };
    }
    const c = stageCases[stage];
    // an F2L pair with no standard case (a piece stuck in another slot): that pair from where it started
    const pairSlot = cfop && /^f2l-\d$/.test(stage) && !isRealCase(c) ? pairEfficiency?.find((e) => e.unit === stage)?.slot : undefined;
    if (pairSlot) {
      const r = resolveDrill({ type: "trainer", trainer: "f2l", stage, slot: pairSlot as Slot }, record, ownBoundaries, solverFacts);
      if (!r) return undefined;
      return {
        title: `Pair ${pairSlot} from where it started, in Steps → F2L`,
        onClick: () => {
          onClose();
          r.run();
        },
      };
    }
    if (!isRealCase(c) || !drillCase(c.kind, c.name)) return undefined;
    const { group, subgroup } = caseLocation(c.kind, c.kind === "af2l" ? c.subgroup : undefined);
    return {
      title: `${caseTitle(c)} in Practice → Algorithms — its algorithms, to drill`,
      onClick: () => {
        onClose();
        openDrill({ group, subgroup, caseName: c.name });
      },
    };
  };
  const trainFor = (item: VerdictItem) => {
    if (readOnly || !item.drill) return null;
    const r = resolveDrill(item.drill, record, ownBoundaries, solverFacts);
    if (!r) return null;
    return {
      label: r.label,
      disabled: r.disabled,
      onClick: () => {
        onClose();
        r.run();
      },
    };
  };
  const [openCase, setOpenCase] = useState<StageCase | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !openCase) onClose(); // Escape closes the case popup first
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, openCase]);

  const renderMoves = (u: UnitFacts) => (u.startMove !== null && u.endMove !== null ? <MoveText items={displayItems(tokens, u.startMove, u.endMove)} current={current} /> : "—");
  const subline = !readOnly && verdict?.subline ? verdict.subline : null;

  const scrambleBlock = (
    <>
      <p className="text-[11px] text-gray-400 text-center leading-relaxed font-mono break-all">
        {record.scramble}
        {held && record.startRotation && (
          <>
            {" "}
            <RotationMark move={record.startRotation} title="How the cube was picked up (from white top, green front)" />
          </>
        )}
      </p>
      {onUseScramble && (
        <button
          onClick={() => onUseScramble(record.scramble)}
          className="btn-secondary py-1.5 text-[11px] w-full"
          title="Re-scramble to this exact scramble and attempt it again"
        >
          <RotateCcw size={12} /> Use this scramble
        </button>
      )}
    </>
  );

  const footer = (onDelete || onToggleCount || (onMoveToSession && ((moveTargets?.length ?? 0) > 0 || onMoveToNewSession))) && (
          <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-white/[0.06]">
            {onMoveToSession && ((moveTargets?.length ?? 0) > 0 || onMoveToNewSession) ? (
              <select
                value=""
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "__new__") onMoveToNewSession?.();
                  else if (value) onMoveToSession(value);
                }}
                className="bg-gray-950/60 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-gray-300 focus:outline-none focus:border-[var(--accent)] transition-colors"
              >
                <option value="" disabled>
                  Move to session…
                </option>
                {(moveTargets ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
                {onMoveToNewSession && <option value="__new__">+ New session…</option>}
              </select>
            ) : (
              <span />
            )}
            {onToggleCount && (
              <button onClick={onToggleCount} className="btn-secondary ml-auto min-h-10 text-[13px]" title={record.excluded ? "Count this solve in your averages and comparisons again" : "Keep the solve, but leave it out of your averages and comparisons"}>
                {record.excluded ? "Count it again" : "Don't count this solve"}
              </button>
            )}
            {onDelete && (
              <button
                onClick={() => {
                  if (confirmDelete) onDelete();
                  else setConfirmDelete(true);
                }}
                className="btn-danger"
              >
                <Trash2 size={13} /> {confirmDelete ? "Click again to delete" : "Delete solve"}
              </button>
            )}
          </div>
        );

  // z-[80]: above OverlayModal (z-[70]) — this opens FROM the recent-solves
  // popup, so it must stack on top of it.
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
      <div className={`bg-gray-900/95 backdrop-blur-xl border border-white/10 rounded-none sm:rounded-2xl shadow-2xl shadow-black/60 w-full ${comparing ? "max-w-7xl" : "max-w-5xl"} sm:transition-[max-width] sm:duration-300 sm:ease-out h-full sm:h-auto max-h-full flex flex-col overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
          <div className="min-w-0">
            <h2 className="text-white font-semibold text-base font-mono tabular-nums">
              {moveCountOnly ? `${record.moveCount} moves` : formatTimeMs(record.timeMs)}
              {subline && <span className="ml-3 text-sm font-normal text-gray-400">{subline}</span>}
            </h2>
            <p className="text-gray-400 text-xs mt-0.5">
              {moveCountOnly ? (
                record.method
              ) : (
                <>
                  {record.moveCount} moves · {record.tps.toFixed(2)} TPS
                  {rotations !== null && (
                    <>
                      {" · "}
                      <span title={`y rotations (regrips) during the solve, from the gyroscope — x and z (in algorithms) are shown in the moves but not counted${record.startRotation ? ` — picked up with ${record.startRotation}` : ""}`}>
                        {rotations} y {rotations === 1 ? "rotation" : "rotations"}
                      </span>
                    </>
                  )}
                  {cubeLabel(record.cube) && <> · {cubeLabel(record.cube)}</>}
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {notice && <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 bg-sky-500/10 rounded-md px-2 py-1">{notice}</span>}
            {!readOnly && (
              <button
                onClick={handleShare}
                disabled={shareUnavailable}
                className="btn-secondary text-xs"
                title={shareUnavailable ? "This solve can't be shared (it contains moves a link can't hold)" : "Copy a link that opens this solve in a preview"}
              >
                {copied ? <Check size={13} /> : <Link2 size={13} />} {copied ? "Link copied" : "Share"}
              </button>
            )}
            <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-white transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>
        {manualUrl && (
          <div className="px-5 py-2 border-b border-white/[0.06] flex items-center gap-2">
            <span className="text-[11px] text-gray-500 shrink-0">Copy this link:</span>
            <input
              readOnly
              value={manualUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-gray-950/60 border border-white/10 rounded-lg px-2 py-1 text-[11px] font-mono text-gray-300"
            />
          </div>
        )}

        <div className="flex flex-1 overflow-y-auto flex-col sm:flex-row min-h-0">
          {/* The replay stays in view (sticky) while the content scrolls: under it on phones, beside it otherwise. */}
          <div
            className={`sticky top-0 z-10 bg-gray-900 sm:bg-transparent sm:self-start flex flex-col items-center gap-3 p-3 sm:p-6 border-b sm:border-b-0 sm:border-r border-white/[0.06] ${comparing ? "sm:w-[44rem]" : "sm:w-[26rem]"} sm:transition-[width] sm:duration-300 sm:ease-out shrink-0`}
          >
            {/* Compare (desktop): the replay and the step's alternative side by side, on one grid (analysis/StepCompare). */}
            <div className={`w-full ${comparing ? COMPARE_GRID : "grid grid-cols-1"}`}>
              <div ref={replayBoxRef} className={`w-full h-44 sm:h-auto sm:aspect-square rounded-xl overflow-hidden bg-gray-950/50 ${comparing ? COMPARE_REPLAY_CELL : ""}`}>
                <SolveReplay
                  ref={cubeRef}
                  record={record}
                  timings={moveCountOnly ? NO_TIMINGS : timings}
                  onCurrent={setCurrent}
                  focuses={focusOn ? focuses : null}
                  onFocus={setFocusStage}
                  gyroTrack={gyroOn ? track : null}
                  compareView={compareView}
                  className="size-full"
                />
              </div>
              {comparing && yoursCompare && (
                <StepCompare
                  job={compareTarget.job}
                  jobKey={compareTarget.key}
                  mode={compare.mode}
                  onMode={(mode) => setCompare({ unit: compareTarget.job.unit, mode })}
                  onClose={closeCompare}
                  stepName={compareFocus.caption.split(" · ")[0]}
                  rawStart={yoursCompare.start}
                  rawEnd={yoursCompare.end}
                  replay={cubeRef}
                  mask={compareFocus.mask}
                  view={compareView}
                  yours={yoursCompare}
                />
              )}
            </div>
            {(focuses || track) && (
              <div className="w-full flex items-start gap-2 -mt-1">
                <p className="flex-1 min-w-0 text-[11px] leading-snug text-gray-300 min-h-[2.75em]" aria-live="polite">
                  {focuses && shownFocus && (
                    <>
                      <span className="inline-block size-2 rounded-full mr-1.5 align-middle" style={{ backgroundColor: stageGroupShades(shownFocus.group)[0] }} />
                      <span className="font-semibold text-gray-100">{shownFocus.caption.split(" · ")[0]}</span>
                      {shownFocus.caption.split(" · ").slice(1).map((part, i) => (
                        <span key={i}>
                          <span className="text-gray-500"> · </span>
                          {part}
                        </span>
                      ))}
                    </>
                  )}
                </p>
                {track && (
                  <button
                    onClick={toggleGyro}
                    disabled={comparing}
                    aria-pressed={gyroOn}
                    title={
                      comparing
                        ? "The compare shows both cubes from one fixed view"
                        : gyroOn
                          ? `Gyro on: the cube turns as you held it (the recorded gyroscope).${focuses ? " Focus still colours the step's pieces; the view is the gyro's." : ""} Drag to look around; let go and it follows the gyro again. Click for the steady view.`
                          : "Gyro off: click to turn the replay cube as you held it during the solve (the recorded gyroscope)"
                    }
                    className="replay-pill"
                  >
                    Gyro
                  </button>
                )}
                {focuses && (
                  <button
                    onClick={toggleFocus}
                    aria-pressed={focusOn}
                    title={
                      focusOn
                        ? `Focus on: the step's pieces in colour${gyroOn && track ? " (the view is the gyro's)" : ", its slot turned to face you"}. Click for the plain replay.`
                        : "Focus off: click to colour the step's pieces and turn its slot to face you"
                    }
                    className="replay-pill"
                  >
                    Focus
                  </button>
                )}
              </div>
            )}
            {!comparing && shownFocus && compareTarget && compareTarget.job.unit === shownFocus.unit && (
              <CompareChoice
                cross={compareTarget.job.kind === "cross"}
                hasAlg={!!compareTarget.job.stdAlg}
                onPick={(mode) => {
                  if (isPhone()) return;
                  setCompare({ unit: compareTarget.job.unit, mode });
                }}
              />
            )}
            <div className="hidden sm:flex flex-col items-center gap-3 w-full">{scrambleBlock}</div>
          </div>

          <div className="flex-1 p-5 space-y-6 min-w-0">
            {analysed && facts && verdict && model ? (
              <>
                {takeaway && !pending && (
                  <section>
                    <p className="text-[22px] leading-snug font-semibold text-balance text-white">{takeaway.what}</p>
                    {takeaway.next && <p className="mt-1.5 text-[18px] leading-snug text-pretty text-gray-300">{takeaway.next}</p>}
                    {takeaway.span && (
                      <button onClick={() => playMoment(Math.max(0, takeaway.span!.fromMs - 400), takeaway.span!.toMs + 400, takeaway.unit)} className="btn-secondary mt-3 min-h-10 text-[15px]">
                        <Play size={13} fill="currentColor" /> Show me
                      </button>
                    )}
                  </section>
                )}
                {method === "CFOP" && <SolveWaits record={record} facts={facts} boundaries={ownBoundaries} level={level} crossOptimal={crossOptimal} onPlay={playMoment} />}
                <VerdictCards verdict={verdict} rest={rest} selectedId={selectedId} onShow={showItem} trainFor={trainFor} pending={pending} readOnly={readOnly} lateBad={lateBad} />
                {!held && <p className="text-[11px] text-gray-400 -mt-4">Moves are lettered with the cross on the bottom.</p>}

                <div className="space-y-3">
                  <h3 className="text-[18px] font-semibold text-white">Where the seconds went</h3>
                  <BudgetBar facts={facts} baselines={baselines} />
                  <SolveTimeline model={model} selectedItemId={selectedId} onPick={pick} turns={turns} playheadMs={playheadMs} onSeek={scrubTo} />
                </div>

                <StageScorecard
                  record={record}
                  facts={facts}
                  baselines={baselines}
                  mode={mode}
                  level={level}
                  levelChoice={levelChoice}
                  onModeChange={setMode}
                  onLevelChange={changeLevel}
                  cases={ownCases}
                  solverFacts={solverFacts}
                  pairEfficiency={pairEfficiency}
                  openUnit={openUnit}
                  onOpenUnit={(u) => {
                    setOpenUnit(u);
                    if (u) seekToUnit(u);
                  }}
                  renderMoves={renderMoves}
                  onOpenCase={setOpenCase}
                  practiseFor={(stage) => practiseFor(stage, ownCases, record.method === "CFOP")}
                />
              </>
            ) : (
              <div>
                <div className="flex items-baseline gap-2 mb-1.5 px-2.5 text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
                  <h3 className="flex-1 min-w-0">{method} steps</h3>
                  {!moveCountOnly && (
                    <>
                      <span className={`${RECOG_EXEC_COL} normal-case tracking-normal font-mono text-gray-500`}>recog / exec</span>
                      <span className={`${TOTAL_COL} normal-case tracking-normal font-mono text-gray-500`}>total</span>
                    </>
                  )}
                </div>
                <div className="flex flex-col gap-0.5">
                  {timings.map((t) => (
                    <StageTimingRow
                      key={t.stage}
                      timing={t}
                      onJump={(stage, idx) => {
                        pinFocus(stage);
                        cubeRef.current?.seekToStage(stage, idx);
                      }}
                      moveCountOnly={moveCountOnly}
                      stageCase={cases[t.stage]}
                      onOpenCase={setOpenCase}
                      cross={t.stage === "cross" && method === "CFOP" && crossCase ? { optimal: crossOptimal } : undefined}
                      practise={practiseFor(t.stage)}
                      items={t.startMoveIndex !== null && t.endMoveIndex !== null ? displayItems(tokens, t.startMoveIndex, t.endMoveIndex) : []}
                      current={current}
                    />
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="mb-2 text-[18px] font-semibold text-white">Solve moves</h3>
              {record.startRotation && (
                <p className="text-[11px] text-gray-500 mb-1">
                  Picked up with <span className="font-mono"><RotationMark move={record.startRotation} /></span> (from white top, green front)
                </p>
              )}
              <p className="text-xs text-gray-300 font-mono break-all leading-relaxed">{displayMoves.length > 0 ? <MoveText items={displayMoves} current={current} /> : "—"}</p>
            </div>

            <div className="sm:hidden flex flex-col items-center gap-3">{scrambleBlock}</div>
            {footer && <div className="sm:hidden -mx-5 -mb-5">{footer}</div>}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-500 border-t border-white/[0.06] pt-3">
              <span className="inline-flex items-center gap-1">
                View stages as:
                {METHODS.map((m, i) => (
                  <span key={m} className="inline-flex items-center gap-1">
                    {i > 0 && <span className="text-gray-700">·</span>}
                    <button
                      onClick={() => setMethod(m)}
                      className={`rounded px-1 transition-colors ${method === m ? "text-white font-semibold" : "text-gray-400 hover:text-white"}`}
                      title={m === ownMethod ? "This solve's analysis" : `The stages as ${m} would split them — boundaries only, nothing is solved`}
                    >
                      {m}
                    </button>
                  </span>
                ))}
              </span>
              <button
                onClick={() => {
                  onClose();
                  openAnalyze({
                    scramble: record.scramble,
                    solve: { moves: record.reducedMoves, timeMs: record.timeMs, moveCount: record.moveCount, method: record.method !== "unknown" ? record.method : undefined },
                  });
                }}
                className="text-gray-400 hover:text-white transition-colors"
                title="Solutions for this scramble. Roux and ZZ are computed only when you open their tab."
              >
                Explore this scramble →
              </button>
            </div>
          </div>
        </div>

        {openCase && (
          <CaseAlgorithmsModal kind={openCase.kind} name={openCase.name} onClose={() => setOpenCase(null)} onNavigate={onClose} layerClassName="z-[90]" />
        )}

        {/* Phones: the footer is at the end of the content instead (UX S9). */}
        {footer && <div className="hidden sm:block">{footer}</div>}
      </div>
    </div>
  );
}
