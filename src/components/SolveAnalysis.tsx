/**
 * SolveAnalysis — modal breakdown of a single completed solve.
 *
 * Opened by tapping the just-finished solve on the Solve page (optionally
 * at a verdict item or a stage — `initialFocus`), or any past solve in the
 * history list — same component either way, since both cases boil down to
 * "here's a SolveRecord, render it". Also the read-only view of a share link.
 *
 * It opens on three things: what happened, what to do about it (the takeaway,
 * logic/insights/takeaway), and the replay standing at that place. Then the
 * solve as a line with its stage times (analysis/AnalysisLine), which is also
 * the way through the replay. Everything else is for study and sits behind
 * "All numbers": the waits one by one (SolveWaits), the comparison with the
 * user's own solves (VerdictCards), the stages as a table (StageScorecard),
 * the moves, the stages as another method would split them.
 *
 * The replay is <cube-player> (SolveReplay) under the buttons every replay
 * in the app has (ReplayControls). In their Options: Focus (the step's pieces
 * in colour, its slot turned to you), Gyro for a solve with a recorded
 * orientation track (the cube turned as it was held; its view wins over the
 * focus's turn, the focus keeps its colours; off while a step compare is
 * open, which has its own fixed view), and on the desktop the step at hand
 * beside its shortest or its standard way (StepCompare: the replay and a
 * second cube of the same size under one transport).
 *
 * Gyroscope solves (rotations recorded): the moves everywhere are as held,
 * the y / x / z among them (logic/insights/rotations).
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
import { X, Play, Trash2, Link2, Check, ChevronRight } from "lucide-react";
import { openAnalyze } from "../services/analyzeNav";
import type { SolveMethod, SolveRecord } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import { SolveReplay, type SolveReplayRef } from "./SolveReplay";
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
import { useHeldSolve, useSolveInsights } from "../hooks/useSolveInsights";
import { useSolverFacts } from "../hooks/useSolverFacts";
import { resolveDrill } from "../services/insightDrill";
import { crossDownFrame, crossFaceOf, heldLetter, heldName } from "../logic/insights/held";
import type { PairEfficiency } from "../logic/insights/pairEfficiency";
import { pairMovesItems } from "../logic/insights/pairMovesItems";
import { boundariesOf } from "../logic/insights/facts";
import { LookAtSolve } from "./example/Look";
import { AnalysisLine } from "./analysis/AnalysisLine";
import { ReplayControls, Toggle } from "./analysis/ReplayControls";
import { SolveWaits } from "./analysis/SolveWaits";
import { useTakeaway } from "../hooks/useTakeaway";
import { PROVISIONAL_BELOW, type FocusTarget, type Slot, type UnitFacts, type VerdictItem } from "../logic/insights/types";
import { VerdictCards } from "./analysis/VerdictCards";
import { StageScorecard } from "./analysis/StageScorecard";
import { stepFocuses, turnedView } from "../logic/stepFocus";
import { frameQuaternion } from "../logic/frameView";
import { compareJob } from "../logic/insights/stepCompare";
import { COMPARE_GRID, COMPARE_REPLAY_CELL, type CompareMode, StepCompare } from "./analysis/StepCompare";
import { useReplayFocus, useReplayGyro } from "../hooks/useReplayFocus";
import { useSolveTrack } from "../hooks/useSolveTrack";
import { Named } from "./practice/Named";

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
  /** Open with the replay at this stage, not at the takeaway's place. Nothing plays by itself. */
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
const formatMs = (ms: number) => (ms / 1000).toFixed(2);
const QUIET = "inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[15px] text-gray-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-40";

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
      <span className="text-[13px] text-gray-400" title="The turns did none of this case's algorithms — intuitive, or one you haven't added to the set">
        own way
      </span>
    );
  }
  // Variant names start with the case's ("OLL 39 [Main] - (R U F)"): the rest says which.
  const short = d.variantName.startsWith(stageCase.name) ? d.variantName.slice(stageCase.name.length).replace(/^\s*-?\s*/, "") : d.variantName;
  return (
    <span className="text-[13px] text-gray-300" title={`Done with ${d.variantName}: ${d.alg}${d.setup ? ` — after ${d.setup} setup ${d.setup === 1 ? "turn" : "turns"}` : ""}`}>
      {short || "its algorithm"}
      {d.setup > 0 && <span className="text-gray-400"> after {d.setup} more</span>}
    </span>
  );
}

// The steps as a table: the time columns (recog / exec, total), the same width in the header and in each row.
const RECOG_EXEC_COL = "w-24 shrink-0 text-right";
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
      {/* Line 1: the step, its case and how it was done. Line 2: its moves, and the times in the table's columns. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[15px] font-semibold text-gray-100">{stageDescription(timing.stage, timing.detail)}</span>
        {skipped ? (
          <span className="text-[13px] text-gray-400">skip</span>
        ) : (
          <span className="whitespace-nowrap text-[13px] text-gray-400 tabular-nums">{timing.moveCount === 1 ? "1 turn" : `${timing.moveCount} turns`}</span>
        )}
        {!skipped && isRealCase(stageCase) && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenCase?.(stageCase);
            }}
            className="text-[13px] text-gray-200 underline decoration-gray-600 underline-offset-4 hover:text-white"
            title="This case's algorithms and your stats for it"
          >
            {caseTitle(stageCase)}
          </button>
        )}
        {!skipped && stageCase?.after ? (
          <span className="text-[13px] text-gray-400" title="A piece of the pair was stuck in another slot: the case came up once it was out">
            after {stageCase.after} {stageCase.after === 1 ? "turn" : "turns"}
          </span>
        ) : null}
        {!skipped && isRealCase(stageCase) && stageCase.done !== undefined && (
          <DoneWith stageCase={stageCase} />
        )}
        {!skipped && cross && (
          <span className="text-[13px] text-gray-400">{cross.optimal === null ? "" : timing.moveCount <= cross.optimal ? "the fewest possible" : `the shortest way takes ${cross.optimal}`}</span>
        )}
        {!skipped && stageCase?.name === "other" && (
          <span className="text-[13px] text-gray-400" title="Not one of the set's cases (e.g. a piece was in another slot)">
            not a standard case
          </span>
        )}
        {!skipped && practise && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              practise.onClick();
            }}
            className="ml-auto whitespace-nowrap text-[13px] text-gray-400 underline decoration-gray-600 underline-offset-4 hover:text-white"
            title={practise.title}
          >
            Practise
          </button>
        )}
      </div>
      {(items.length > 0 || (!skipped && !moveCountOnly)) && (
        <div className="flex items-baseline gap-2 mt-0.5 text-[13px]">
          <p className="flex-1 min-w-0 text-gray-400 truncate">
            <MoveText items={items} current={current} />
          </p>
          {!skipped && !moveCountOnly && (
            <>
              <span className={`${RECOG_EXEC_COL} tabular-nums text-gray-400`} title="Recognition / execution time">
                {timing.stage !== "auf" && (
                  <>
                    {formatMs(timing.recognitionMs)}
                    <span className="text-gray-400"> / </span>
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
  record: recorded,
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
  const record = useHeldSolve(recorded)!;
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
  // The cube comes a moment after the words: building it takes most of half a second, and nothing would be seen till then.
  const [cubeThere, setCubeThere] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => (timer = setTimeout(() => setCubeThere(true), 0)));
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, []);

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
  const { takeaway, level } = useTakeaway(moveCountOnly ? null : record, { readOnly });
  const solverFacts = useSolverFacts(record, ownBoundaries, facts);
  const crossOptimal = solverFacts?.cross?.optimal ?? null;
  // F2L pair move efficiency (user feedback 5): null while the solver works.
  const pairEfficiency = solverFacts?.pairEfficiency ?? null;
  const crossCase = useMemo(() => (record.method === "CFOP" ? crossCaseOf(record, ownBoundaries) : null), [record, ownBoundaries]);
  const analysed = !moveCountOnly && !!facts && !!verdict && record.method !== "unknown";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openUnit, setOpenUnit] = useState<string | null>(null);
  const [mode, setMode] = useState<"you" | "level">("you");
  const [allOpen, setAllOpen] = useState(false);
  const [playing, setPlaying] = useState(false);

  // pairs that took too many moves: appended after the verdict, never ranked into it
  const lateBad = useMemo(() => (facts && !moveCountOnly && record.method === "CFOP" ? pairMovesItems(record, facts, pairEfficiency) : []), [record, facts, pairEfficiency, moveCountOnly]);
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
  // It opens with the replay standing at the stage asked for, else where the takeaway is about. The takeaway
  // can take a moment (earlier solves still being read): not once the user has moved the replay.
  const parked = useRef(false);
  const span = takeaway && !pending ? takeaway.span : null;
  // a replay mounted anew has to be taken there again
  useEffect(
    () => () => {
      parked.current = false;
    },
    []
  );
  useEffect(() => {
    if (parked.current || !facts || !cubeThere) return;
    if (initialFocus?.unit) {
      parked.current = true;
      setOpenUnit(initialFocus.unit);
      seekToUnit(initialFocus.unit);
    } else if (span) {
      parked.current = true;
      if (current) return;
      pinFocus(takeaway!.unit);
      cubeRef.current?.seekTo(span.fromMs);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facts, span, cubeThere]);

  // "Practise": the cross — that exact cross in Steps (no algorithm to it); a case (F2L, OLL, PLL,
  // CMLL) — its algorithms in Practice → Algorithms, where the one to use is.
  const practiseFor = (stage: string, stageCases: Record<string, StageCase> = cases, cfop = method === "CFOP"): { onClick: () => void; title: string } | undefined => {
    if (readOnly) return undefined;
    if (stage === "cross") {
      if (!cfop || !crossCase || !crossOptimal) return undefined;
      return {
        title: `This exact cross in Cross (Recognize, optimal ${crossOptimal})`,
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
        title: `Pair ${pairSlot} from where it started, in Steps, F2L`,
        onClick: () => {
          onClose();
          r.run();
        },
      };
    }
    if (!isRealCase(c) || !drillCase(c.kind, c.name)) return undefined;
    const { group, subgroup } = caseLocation(c.kind, c.kind === "af2l" ? c.subgroup : undefined);
    return {
      title: `${caseTitle(c)} in Algorithms, to drill`,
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
  const vsUsual = (() => {
    if (readOnly || verdict?.deltaMs == null || !baselines) return null;
    // the headline says it already
    if (takeaway?.what.includes("than usual") && takeaway.what.includes("faster")) return null;
    const d = verdict.deltaMs;
    const few = baselines.n < PROVISIONAL_BELOW ? `your last ${baselines.n} solves` : null;
    return Math.abs(d) < 50 ? `The same as ${few ?? "usual"}` : `${(Math.abs(d) / 1000).toFixed(1)} s ${d < 0 ? "faster" : "slower"} than ${few ?? "usual"}`;
  })();
  /** Its moments on the cube, and the whole solve beside an example. */
  const together = record.method === "CFOP" && !readOnly && !moveCountOnly;
  const what = takeaway ? takeaway.what : pending ? "Reading your earlier solves…" : record.method === "CFOP" ? null : (verdict?.headline ?? null);
  const share = (word: string, ms: number) => (ms >= 50 ? `, ${word} ${(ms / 1000).toFixed(1)} s` : "");
  const waitingMs = facts ? Object.entries(facts.budget.idle).reduce((a, [k, x]) => a + (k === "rotation" ? 0 : (x ?? 0)), 0) : 0;

  const stageList = (
    <div>
      {!moveCountOnly && (
        <div className="mb-1 flex items-baseline gap-2 px-2.5 text-[13px] text-gray-400">
          <span className="flex-1" />
          <span className={RECOG_EXEC_COL}>look / turn</span>
          <span className={TOTAL_COL}>total</span>
        </div>
      )}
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
  );

  const moves = (
    <section>
      <h3 className="text-[18px] font-semibold text-white">Turns</h3>
      <p className="mt-1 text-[15px] leading-relaxed text-gray-300">{displayMoves.length > 0 ? <MoveText items={displayMoves} current={current} /> : "None."}</p>
      <p className="mt-3 text-[15px] leading-relaxed text-gray-400">
        Scramble: {record.scramble}
        {held && record.startRotation && (
          <>
            , picked up with <RotationMark move={record.startRotation} title="From white top, green front" />
          </>
        )}
      </p>
      <p className="mt-1 text-[13px] text-gray-400">{held ? "Turns are named as you held the cube." : "Turns are named with the cross on the bottom."}</p>
      <button
        onClick={() => {
          onClose();
          openAnalyze({
            scramble: record.scramble,
            solve: { moves: record.reducedMoves, timeMs: record.timeMs, moveCount: record.moveCount, method: record.method !== "unknown" ? record.method : undefined },
          });
        }}
        className="mt-1 min-h-10 text-[15px] text-gray-400 underline decoration-gray-600 underline-offset-4 hover:text-white"
      >
        Solutions for this scramble
      </button>
    </section>
  );

  const canMove = !!onMoveToSession && ((moveTargets?.length ?? 0) > 0 || !!onMoveToNewSession);
  const footer = (onUseScramble || onDelete || onToggleCount || canMove) && (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-white/[0.08] px-3 py-2">
      {onUseScramble && (
        <button onClick={() => onUseScramble(record.scramble)} className={QUIET}>
          Solve this scramble again
        </button>
      )}
      {canMove && (
        <select
          value=""
          aria-label="Move to another session"
          onChange={(e) => {
            const value = e.target.value;
            if (value === "__new__") onMoveToNewSession?.();
            else if (value) onMoveToSession!(value);
          }}
          className="min-h-10 max-w-52 rounded-lg bg-transparent px-2 text-[15px] text-gray-300 hover:bg-white/[0.06] [&>option]:bg-gray-900"
        >
          <option value="" disabled>
            Move to another session
          </option>
          {(moveTargets ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          {onMoveToNewSession && <option value="__new__">A new session</option>}
        </select>
      )}
      {onToggleCount && (
        <button onClick={onToggleCount} className={QUIET} title={record.excluded ? "Count this solve in your averages and comparisons again" : "Keep the solve, but leave it out of your averages and comparisons"}>
          {record.excluded ? "Count it again" : "Don't count this solve"}
        </button>
      )}
      {onDelete && (
        <button
          onClick={() => {
            if (confirmDelete) onDelete();
            else setConfirmDelete(true);
          }}
          className={`${QUIET} sm:ml-auto ${confirmDelete ? "font-semibold text-red-400!" : ""}`}
        >
          <Trash2 size={16} aria-hidden /> {confirmDelete ? "Click again to delete" : "Delete"}
        </button>
      )}
    </div>
  );

  const compareNow = !comparing && shownFocus && compareTarget?.job.unit === shownFocus.unit ? compareTarget.job : null;
  const beside = (mode: CompareMode, label: string) => (
    <button onClick={() => setCompare({ unit: compareNow!.unit, mode })} className="min-h-10 rounded-lg bg-white/[0.06] px-3 text-gray-100 hover:bg-white/[0.12]">
      {label}
    </button>
  );
  const replayOptions = (
    <>
      {focuses && (
        <Toggle on={focusOn} onClick={toggleFocus}>
          Colour only the step's pieces
        </Toggle>
      )}
      {track && (
        <Toggle on={gyroOn} onClick={toggleGyro}>
          Turn the cube as you held it
        </Toggle>
      )}
      {compareNow && (
        <div className="hidden sm:block">
          <p className="mt-2">Show {compareNow.kind === "cross" ? "this cross" : "this pair"} beside</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {beside("optimal", "The shortest way")}
            {compareNow.stdAlg && beside("alg", "Its algorithm")}
          </div>
        </div>
      )}
    </>
  );

  // z-[80]: above OverlayModal (z-[70]) — this opens FROM the recent-solves
  // popup, so it must stack on top of it.
  return (
    <div data-dialog className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-0 sm:p-4">
      <div role="dialog" aria-label="Solve analysis" className={`flex h-full max-h-full w-full flex-col overflow-hidden bg-gray-900 sm:h-auto sm:rounded-2xl ${comparing ? "max-w-7xl" : "max-w-6xl"} sm:transition-[max-width] sm:duration-300 sm:ease-out`}>
        <div className="flex items-center justify-between gap-3 px-4 pt-3 sm:px-6 sm:pt-5">
          <h2 className="flex min-w-0 flex-wrap items-baseline gap-x-4 text-[28px] leading-tight font-semibold text-white tabular-nums">
            {moveCountOnly ? `${record.moveCount} turns` : formatTimeMs(record.timeMs)}
            {(notice || vsUsual) && <span className="text-[18px] font-normal text-gray-300">{notice ?? vsUsual}</span>}
          </h2>
          <div className="flex shrink-0 items-center">
            {!readOnly && (
              <button onClick={handleShare} disabled={shareUnavailable} className={QUIET} title={shareUnavailable ? "This solve can't be shared (it contains turns a link can't hold)" : "Copy a link that opens this solve in a preview"}>
                {copied ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />} {copied ? "Link copied" : "Share"}
              </button>
            )}
            <button onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-lg text-gray-300 hover:bg-white/[0.06] hover:text-white">
              <X size={20} />
            </button>
          </div>
        </div>
        {manualUrl && (
          <label className="flex items-center gap-3 px-4 pt-2 text-[15px] text-gray-300 sm:px-6">
            <span className="shrink-0">Copy this link</span>
            <input readOnly value={manualUrl} onFocus={(e) => e.currentTarget.select()} className="min-h-10 min-w-0 flex-1 rounded-lg bg-gray-800 px-3 text-[15px] text-gray-200" />
          </label>
        )}

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto sm:flex-row">
          {/* The replay stays in view (sticky) while the content scrolls: above it on phones, beside it otherwise. */}
          <div className={`sticky top-0 z-10 flex shrink-0 flex-col gap-2 bg-gray-900 p-4 sm:self-start sm:p-6 ${comparing ? "sm:w-[46rem]" : "sm:w-[25rem]"} sm:transition-[width] sm:duration-300 sm:ease-out`}>
            {/* Compare (desktop): the replay and the step's alternative side by side, on one grid (analysis/StepCompare). */}
            <div className={`w-full ${comparing ? COMPARE_GRID : "grid grid-cols-1"}`}>
              <div ref={replayBoxRef} data-now="replay" className={`w-full overflow-hidden ${comparing ? `sm:aspect-square ${COMPARE_REPLAY_CELL}` : "h-40 sm:h-[clamp(14rem,40vh,22rem)]"}`}>
                {cubeThere && <SolveReplay
                  ref={cubeRef}
                  record={record}
                  timings={moveCountOnly ? NO_TIMINGS : timings}
                  onCurrent={setCurrent}
                  onPlaying={setPlaying}
                  focuses={focusOn ? focuses : null}
                  onFocus={setFocusStage}
                  gyroTrack={gyroOn ? track : null}
                  compareView={compareView}
                  className="size-full"
                />}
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
            {!comparing && (
              <>
                {focuses && (
                  <p className="min-h-[1.5em] truncate text-[15px] text-gray-400">
                    {shownFocus?.caption.split(" · ").map((part, i) => (
                      <span key={i} className={i === 0 ? "font-semibold text-gray-100" : ""}>
                        {i > 0 && ", "}
                        <Named>{part.replace(/ pair → (.*) slot$/, ", $1")}</Named>
                      </span>
                    ))}
                  </p>
                )}
                <ReplayControls replay={cubeRef} playing={playing} atStart={current === null} options={replayOptions} />
              </>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-7 p-4 sm:p-6">
            {analysed && facts && verdict ? (
              <>
                {what && (
                  <section>
                    <p data-now="what" className="text-[22px] leading-snug font-semibold text-balance text-white sm:text-[28px]"><Named>{what}</Named></p>
                    {takeaway?.next && <p className="mt-2 text-[18px] leading-snug text-pretty text-gray-300"><Named>{takeaway.next}</Named></p>}
                    {/* the replay stands at the place already; going through the solve begins with it */}
                    <div data-now="do">
                    {span && !together && (
                      <button onClick={() => playMoment(Math.max(0, span.fromMs - 400), span.toMs + 400, takeaway!.unit)} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white">
                        <Play size={16} fill="currentColor" aria-hidden /> Show me
                      </button>
                    )}
                    {together && <LookAtSolve record={record} takeaway={takeaway} className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white" />}
                    </div>
                  </section>
                )}
                <AnalysisLine
                  record={record}
                  facts={facts}
                  level={level}
                  span={span}
                  turns={turns}
                  playheadMs={playheadMs}
                  onSeek={(ms) => {
                    pinFocus(null);
                    cubeRef.current?.seekTo(ms);
                  }}
                  onStage={seekToUnit}
                />
                <div>
                  <button onClick={() => setAllOpen((o) => !o)} aria-expanded={allOpen} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-[18px] text-gray-300 hover:text-white">
                    <ChevronRight size={20} aria-hidden className={allOpen ? "rotate-90" : ""} />
                    All numbers
                  </button>
                  {allOpen && (
                    <div className="mt-3 flex flex-col gap-8">
                      <p className="text-[15px] text-gray-300 tabular-nums">
                        {record.moveCount} turns, {record.tps.toFixed(1)} a second
                        {share("turning", facts.budget.turningMs)}
                        {share("waiting", waitingMs)}
                        {share("turning the whole cube", facts.budget.idle.rotation ?? 0)}
                        {share("mistakes", facts.budget.mistakesMs)}.{cubeLabel(record.cube) && ` Cube: ${cubeLabel(record.cube)}.`}
                      </p>
                      {record.method === "CFOP" && <SolveWaits record={record} facts={facts} boundaries={ownBoundaries} level={level} crossOptimal={crossOptimal} onPlay={playMoment} />}
                      <VerdictCards verdict={verdict} rest={rest} selectedId={selectedId} onShow={showItem} trainFor={trainFor} pending={pending} readOnly={readOnly} lateBad={lateBad} />
                      <section>
                        <div className="flex flex-wrap items-center gap-x-3">
                          <h3 className="text-[18px] font-semibold text-white">Stages</h3>
                          <label className="ml-auto flex min-h-10 items-center gap-2 text-[15px] text-gray-400">
                            Split as
                            <select value={method} onChange={(e) => setMethod(e.target.value as DisplayMethod)} className="min-h-10 rounded-lg bg-gray-800 px-2 text-[15px] text-gray-100">
                              {METHODS.map((m) => (
                                <option key={m}>{m}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                        {method === ownMethod ? (
                          <StageScorecard
                            record={record}
                            facts={facts}
                            baselines={baselines}
                            mode={mode}
                            level={level}
                            onModeChange={setMode}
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
                        ) : (
                          stageList
                        )}
                      </section>
                      {moves}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {stageList}
                {moves}
              </>
            )}
            {footer && <div className="-mx-4 mt-auto -mb-4 sm:hidden">{footer}</div>}
          </div>
        </div>

        {openCase && (
          <CaseAlgorithmsModal kind={openCase.kind} name={openCase.name} onClose={() => setOpenCase(null)} onNavigate={onClose} layerClassName="z-[90]" />
        )}

        {/* Phones: the footer is at the end of the content instead. */}
        {footer && <div className="hidden sm:block">{footer}</div>}
      </div>
    </div>
  );
}
