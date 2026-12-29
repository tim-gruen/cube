/**
 * SolvePage — the timer: a scramble, the solve, and what to change next time.
 *
 * One question per state (docs/coach/02-design.md). Scrambling: the next
 * turn, the cube, the session below. From the finished scramble to the
 * solved cube: SolveStage, the time and nothing else. Then the result
 * (SolveResult) in the cube's place, with the next scramble already above
 * it; its first turn brings the cube back. What there is to do and the
 * averages stand beside either on a wide window, so all of it is in a
 * MacBook's window (practice/layout); only the history is below the edge.
 *
 * A controller over the shared session reducer: it wires the cube, the
 * spacebar and solved detection to the session, builds the SolveRecord when
 * a solve ends and hands it to storage, the insights and a running focus
 * set. Matching and timing come from sessionReducer (cubecore's
 * SequenceTracker), everything about a solve's quality from logic/insights.
 *
 * Solves for the cross (services/crossSolves) are the same page with another
 * scramble, no countdown, and another thing to say afterwards. They are marked,
 * and kept out of the averages and everything else that is about speed.
 *
 * Nothing here renders per frame; the running time updates itself.
 *
 * The 3D cube mirrors every physical turn in every phase (addMove). That
 * keeps it in step with the real cube, and is what makes solved detection
 * valid while solving.
 */

import { CUBE_ROOM, cubeSide, PAGE, REST, SCRAMBLE, SCREEN, SCREEN_AND_MORE, SETUP } from "../components/practice/layout";
import { RefreshCw } from "lucide-react";
import { activeCubeId } from "../services/cubeRegistry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectMoveCount, selectSolveTimeMs, selectTPS, selectTracking } from "../state/sessionSelectors";
import { lostTurn } from "../logic/lostTurn";
import { collapseIdenticalMoves } from "../logic/moveReduction";
import { parseMove } from "../logic/moveParser";
import { sessionMethodsForInput } from "../logic/inputMethod";
import { useSmartCube, useSmartCubeConnection } from "../hooks/useSmartCube";
import { useRotationCounting } from "../hooks/useRotationCounting";
import { crossWasDown, gripRecorder, scrambledIn } from "../services/gyroOrientation";
import { useOrientationTrack } from "../hooks/useOrientationTrack";
import { encodeTrack } from "../logic/orientationTrack";
import { saveOrientationTrack } from "../services/orientationTracks";
import { addSolveTrack, f2lOf } from "../services/solveTracks";
import { useSpacebar } from "../hooks/useSpacebar";
import { useTimerDevice } from "../hooks/useTimerDevice";
import { useSolvedDetection } from "../hooks/useSolvedDetection";
import { useSolveScramble } from "../hooks/useSolveScramble";
import { useCrossSolves } from "../hooks/useCrossSolves";
import { canCrossSolve, setCrossSolves, takeCrossScramble } from "../services/crossSolves";
import { choiceText, practiceOf } from "../logic/crossTraining/crossSolves";
import { CrossSolvesBar, CrossSolvesTally } from "../components/solve/CrossSolves";
import { IDENTITY_FRAME, applyMoves, solvedState } from "@wodzik/cubecore/core";
import { scrambleTo } from "../logic/scrambleTo";
import { useMethodProgress } from "../hooks/useMethodProgress";
import { ConnectionPanel } from "../components/ConnectionPanel";
import { SolveAnalysis } from "../components/LazySolveAnalysis";
import { CubeVisualisation } from "../components/CubeVisualisation";
import { CubeTools } from "../components/CubeTools";
import { MoveSequenceDisplay } from "../components/MoveSequenceDisplay";
import { FocusSetPanel } from "../components/solve/FocusSetPanel";
import { SessionAverages } from "../components/solve/SessionAverages";
import { SolveHistory } from "../components/solve/SolveHistory";
import { OptionButton, SolveOptions } from "../components/solve/SolveOptions";
import { SolveResult } from "../components/solve/SolveResult";
import { SolveStage } from "../components/solve/SolveStage";
import { useFocusSet } from "../hooks/useFocusSet";
import { todaysBlock } from "../services/coachPlan";
import { frameQuaternion } from "../logic/frameView";
import { bottomColour, gripChoice, scrambleHold, setGripChoice, solveHold, usualGrip } from "../services/holdColour";
import { gripMatters, holdText, scrambleFrame } from "../logic/crossTraining/grip";
import { useOpened } from "../hooks/usePractising";
import { HoldLabel } from "../components/crossTraining/HoldLabel";
import { SessionLine, useBlockDone } from "../components/practice/SessionLine";
import { useGoalLevel } from "../hooks/useGoalLevel";
import { pauseF2lPatterns } from "../services/f2lPatterns";
import { noteSolve } from "../services/solveFeedback";
import { focusSolvesChanged, forgetFocusSolve, recordFocusSolve } from "../services/focusSet";
import { type Calm, calmNow as calmAt, justBegun, useCalm } from "../services/session";
import { blockSpec, currentBlock, onCoachPlanChange } from "../services/coachPlan";
import { loadSolveSession, saveSolveSession, sessionForCoach } from "../services/lastView";
import { addSolveInsights, primeInsights, setBackfillPaused, stopBackfill } from "../hooks/useSolveInsights";
import { RECORDS_IN_EVENT } from "../services/githubLink";
import { STAGES_HEALED_EVENT } from "../services/stageHeal";
import type { FocusTarget } from "../logic/insights/types";
import { SessionPicker, SessionEditModal } from "../components/SessionManager";
import { CaseViewToggles } from "../components/CaseViewToggles";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import type { SessionConfig, StartMethod } from "../types/session";
import type { SolveRecord, StoredSession } from "../types/solve";
import { cfopStageDetector } from "../logic/stageDetection/cfopStages";
import { rouxStageDetector, ROUX_DETAIL_VERSION } from "../logic/stageDetection/rouxStages";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";
import { lblStageDetector } from "../logic/stageDetection/lblStages";
import { computeStageBoundaries } from "../logic/stageDetection/methodTracker";
import { detectorForMethod } from "../logic/stageDetection/methodRegistry";
import {
  CUSTOM_SCRAMBLES_SESSION_NAME,
  deleteSessionAndSolves,
  deleteSolve,
  ensureCustomScramblesSession,
  ensureDefaultSession,
  getSessions,
  getSolves,
  getSolvesForSession,
  patchSolve,
  saveSession,
  saveSolve,
} from "../services/solveStore";

const NO_MOVES: never[] = [];
/** A plan longer than this was a break, not planning. */
const MAX_PLAN_MS = 60_000;
/** Solving for the cross there is no limit: as long as it takes. */
const MAX_LONG_PLAN_MS = 600_000;

/** How the solve starts, for the enabled ways to start it. */
function buildStartHint(methods: readonly StartMethod[]): string {
  const ways: string[] = [];
  if (methods.includes("cube-move")) ways.push("Your first turn starts the time");
  if (methods.includes("spacebar")) ways.push(ways.length ? "or hold space" : "Hold space, let go to start");
  if (methods.includes("timer-device")) ways.push(ways.length ? "or use the timer" : "Use the timer to start");
  return ways.length ? `${ways.join(", ")}.` : "";
}

const lastNormal = (solves: readonly SolveRecord[]) => solves.filter((s) => !s.crossPractice).at(-1);

/** The coach's block of solves that is under way. */
function coachSolvesBlock(): string | null {
  const block = currentBlock();
  return block !== null && blockSpec(block.id)?.type === "solves" ? block.id : null;
}

export interface SolvePageProps {
  /** Called once per completed (and persisted) solve. */
  onSolved?: (record: SolveRecord) => void;
}

export default function SolvePage({ onSolved }: SolvePageProps) {
  const [sessions, setSessions] = useState<StoredSession[]>(() => {
    ensureDefaultSession();
    ensureCustomScramblesSession();
    return getSessions();
  });
  const [activeSessionId, showSession] = useState<string>(() => loadSolveSession(sessions, coachSolvesBlock() !== null));
  // Solves of the coach begin with this page open already: in a session they would not count in, all of them were for nothing.
  // Only as they begin: whoever goes to another session after that wants to.
  useEffect(() => {
    let last = coachSolvesBlock();
    return onCoachPlanChange(() => {
      const now = coachSolvesBlock();
      if (now !== null && now !== last) showSession((id) => sessionForCoach(getSessions(), id));
      last = now;
    });
  }, []);
  const setActiveSessionId = useCallback((id: string) => {
    showSession(id);
    saveSolveSession(id);
  }, []);
  const [editModal, setEditModal] = useState<"new" | StoredSession | null>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  const customScramblesSessionId = useMemo(
    () => sessions.find((s) => s.name === CUSTOM_SCRAMBLES_SESSION_NAME)?.id ?? activeSession.id,
    [sessions, activeSession.id]
  );

  const config = useMemo<SessionConfig>(
    () => ({
      mode: "solve",
      ...sessionMethodsForInput(activeSession.inputMethod),
      useInspection: activeSession.inspectionMode !== "unlimited",
      inspectionSeconds: activeSession.inspectionMode === "custom" ? activeSession.customInspectionSeconds : 15,
    }),
    [activeSession.inputMethod, activeSession.inspectionMode, activeSession.customInspectionSeconds]
  );

  // Every behavior-affecting session setting is part of the remount key, so
  // EDITING the active session applies immediately — id alone is not enough:
  // SessionProvider takes `config` only as the reducer's initial state, so
  // a same-id save (settings edit via the gear) used to change nothing
  // until you switched away and back. Name and solveMethod are deliberately
  // NOT in the key: name is cosmetic, and the live tracker already handles
  // a method change on its own (see useMethodProgress's walker reset).
  const providerKey = [
    activeSessionId,
    activeSession.inputMethod,
    activeSession.startingStage,
    activeSession.inspectionMode,
    activeSession.customInspectionSeconds,
  ].join(":");

  function handleSaveSession(session: StoredSession) {
    saveSession(session);
    setSessions(getSessions());
    setActiveSessionId(session.id);
    setEditModal(null);
  }

  function handleDeleteSession(session: StoredSession) {
    deleteSessionAndSolves(session.id);
    focusSolvesChanged();
    const next = getSessions();
    setSessions(next);
    if (activeSessionId === session.id) {
      setActiveSessionId(next.find((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME)?.id ?? next[0].id);
    }
  }

  return (
    <>
      {/* The key forces a clean remount of the whole session reducer +
          SolvePageInner's local state whenever the active session OR its
          behavior-affecting settings change — simpler and safer than
          reconciling every piece of transient in-flight state (moveLog,
          paste box, analysis modal...) against a config swap mid-render. */}
      <SessionProvider key={providerKey} config={config}>
        <SolvePageInner
          onSolved={onSolved}
          session={activeSession}
          customScramblesSessionId={customScramblesSessionId}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSwitchSession={setActiveSessionId}
          onCreateSession={() => setEditModal("new")}
          onEditSession={(s) => setEditModal(s)}
          onDeleteSession={handleDeleteSession}
          onSessionsChanged={() => setSessions(getSessions())}
        />
      </SessionProvider>

      {editModal && (
        <SessionEditModal session={editModal === "new" ? null : editModal} onClose={() => setEditModal(null)} onSave={handleSaveSession} />
      )}
    </>
  );
}

interface SolvePageInnerProps extends SolvePageProps {
  session: StoredSession;
  customScramblesSessionId: string;
  sessions: StoredSession[];
  activeSessionId: string;
  onSwitchSession: (id: string) => void;
  onCreateSession: () => void;
  onEditSession: (session: StoredSession) => void;
  onDeleteSession: (session: StoredSession) => void;
  /** The sessions list in storage changed outside the parent's own handlers (e.g. a session created inline as a move target) — re-read it. */
  onSessionsChanged: () => void;
}

function SolvePageInner({
  onSolved,
  session,
  customScramblesSessionId,
  sessions,
  activeSessionId,
  onSwitchSession,
  onCreateSession,
  onEditSession,
  onDeleteSession,
  onSessionsChanged,
}: SolvePageInnerProps) {
  const { state, submitCubeMove, startInspection, setTarget, confirmManualSetup } = useSession();
  const block = useOpened();
  // White on top, as scrambles are written. In a session the hold it is solved in, as in every other exercise: the cube
  // is never turned over between two of them. A choice (Options) goes for both; without a smart cube, or typed in, it is
  // always white on top.
  const [grip, setGrip] = useState(gripChoice);
  const [custom, setCustom] = useState(false);
  const smart = useSmartCubeConnection()?.session ?? null;
  const hold = useMemo(() => (smart && !custom ? scrambleHold(!!block, grip) : IDENTITY_FRAME), [smart, custom, grip, block]);
  const gripNow = grip ?? usualGrip(!!block);
  const otherGrip = gripNow === "solve" ? "standard" : "solve";
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs(hold);
  const viewPrefs = useCaseViewPrefs(false, "solve");
  const { generate, use: armScramble, rearm, isScrambled, settle, begun, manual, official, isGenerating, error: scrambleError } = useSolveScramble();

  // Solves for the cross (services/crossSolves). Never in a block of the coach: its solves are timed ones.
  const cross = useCrossSolves();
  const crossFace = useMemo(() => bottomColour("cross"), []);
  const crossLength = cross.on && !block && canCrossSolve(session) ? cross.length : null;
  /** On show or being solved is a scramble picked for its cross. A pasted one is an ordinary solve also while this is on. */
  const forCross = crossLength !== null && !custom;
  // …and of the attempt itself: what is chosen by the time it ends may be something else (a block of the coach has begun).
  const madeForCrossRef = useRef(false);
  const takeForCross = useMemo(() => (crossLength ? () => takeCrossScramble(crossLength, crossFace) : undefined), [crossLength, crossFace]);

  // Custom scramble entry — paste/type your own instead of a random one.
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [pasteInput, setPasteInput] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const pasteInputRef = useRef<HTMLInputElement>(null);

  // Set right before a paste/reuse-triggered setTarget() call — read once at
  // save time so that ONE attempt's resulting solve routes into the Custom
  // Scrambles session regardless of which session is otherwise active, then
  // reset so the next (normally-generated) attempt goes back to normal.
  const isCustomScrambleRef = useRef(false);

  const [solves, setSolves] = useState<SolveRecord[]>(() => getSolvesForSession(session.id));
  // Solves made meanwhile in another tab of the site: seen on coming back to this one.
  useEffect(() => {
    const back = () => {
      if (document.hidden) return;
      const now = getSolvesForSession(session.id);
      setSolves((shown) => (now.length === shown.length ? shown : now));
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [session.id]);
  // Solves of another computer have come in (services/githubSave).
  const readAgain = useRef(() => undefined as void);
  readAgain.current = () => {
    setSolves(getSolvesForSession(session.id));
    onSessionsChanged();
  };
  useEffect(() => {
    const come = () => readAgain.current();
    window.addEventListener(RECORDS_IN_EVENT, come);
    return () => window.removeEventListener(RECORDS_IN_EVENT, come);
  }, []);
  // The full-screen analysis modal — opened by clicking a PAST solve in the
  // history list (or the expand button on the inline summary), never
  // automatically.
  const [analysisRecord, setAnalysisRecord] = useState<SolveRecord | null>(null);
  // The solve that JUST finished, shown inline in the stats column so the
  // freshly generated next scramble stays visible — dismissed by the first
  // move of that next scramble (see the effect below the completion one).
  const [summaryRecord, setSummaryRecord] = useState<SolveRecord | null>(null);
  const [summaryCalm, setSummaryCalm] = useState<Calm>(null);
  const [analysisFocus, setAnalysisFocus] = useState<FocusTarget | undefined>(undefined);
  // "Move to a session that doesn't exist yet": which solve to move once the
  // create-session modal (rendered at the bottom) is saved. Deliberately
  // does NOT switch the active session — the point is to file the solve
  // away, not to go there.
  const [createSessionForSolve, setCreateSessionForSolve] = useState<SolveRecord | null>(null);

  function handleDeleteSolve(record: SolveRecord) {
    deleteSolve(record.id);
    forgetFocusSolve(record.id);
    primeInsights(getSolves(), sessions);
    setSolves(getSolvesForSession(session.id));
    if (analysisRecord?.id === record.id) setAnalysisRecord(null);
    if (summaryRecord?.id === record.id) setSummaryRecord(null);
  }

  function handleMoveSolve(record: SolveRecord, targetSessionId: string) {
    patchSolve(record.id, { sessionId: targetSessionId });
    focusSolvesChanged();
    primeInsights(getSolves(), sessions);
    // Re-read rather than splice locally — covers both directions (a record
    // leaving this session's list, or a Custom-Scrambles-routed one opened
    // from the summary being moved INTO it).
    setSolves(getSolvesForSession(session.id));
    if (analysisRecord?.id === record.id) setAnalysisRecord(null);
    if (summaryRecord?.id === record.id) setSummaryRecord(null);
  }
  // "Don't count": the solve stays in the list, out of everything worked out from it.
  function handleToggleCount(record: SolveRecord) {
    const excluded = record.excluded ? undefined : (true as const);
    patchSolve(record.id, { excluded });
    if (excluded) forgetFocusSolve(record.id);
    else focusSolvesChanged();
    primeInsights(getSolves(), sessions);
    setSolves(getSolvesForSession(session.id));
    const patched = { ...record, excluded };
    if (analysisRecord?.id === record.id) setAnalysisRecord(patched);
    if (summaryRecord?.id === record.id) setSummaryRecord(patched);
  }
  const averages = useMemo(
    () => solves.filter((s) => !s.excluded && !s.crossPractice).map((s) => (session.moveCountOnly ? s.moveCount : s.isDNF ? Infinity : s.timeMs)),
    [solves, session.moveCountOnly]
  );

  // Starting the next attempt: a "scratch" session gets a fresh random
  // scramble same as before. Any other starting stage has no scramble to
  // generate — it hands off straight to the manual-setup flow (empty
  // target, "setup" phase) so the solver builds the starting position by
  // hand and taps Ready (confirmManualSetup / ActionType.MANUAL_SETUP_DONE)
  // whenever they're set up.
  const startNextAttempt = useCallback(() => {
    // Another scramble instead of a pasted one: a normal solve again.
    isCustomScrambleRef.current = false;
    setCustom(false);
    madeForCrossRef.current = !!takeForCross;
    if (session.startingStage === "scratch") {
      void generate(takeForCross);
    } else {
      manual();
    }
  }, [session.startingStage, generate, manual, takeForCross]);

  // Every physical move mirrors 1:1 into the 3D view, unconditionally —
  // it's a live shadow of the real cube, not phase-aware.
  const handleMove = useCallback(
    (move: string, timestamp: number) => {
      submitCubeMove(move, timestamp);
      view.addMove(move);
    },
    [submitCubeMove, view]
  );

  const cube = useSmartCube({ onMove: handleMove });
  const timer = useTimerDevice();
  // Hold-to-start (cstimer/StackMat style): release before holdDurationMs
  // and nothing happens; release at/after it and the attempt starts. See
  // useSpacebar's doc comment for why there's no maximum hold time.
  const { pressState: spacebarPressState } = useSpacebar({ holdToStart: true });
  useSolvedDetection();

  // One unified "hold to start" indicator regardless of which input method
  // is actually armed — spacebar and the BT timer are mutually exclusive in
  // practice (only one is the configured startMethod at a time), but this
  // avoids ever having to ask which one is "active" here.
  const pressState = timer.pressState !== "idle" ? timer.pressState : spacebarPressState;

  // Start the first attempt on mount (scratch: generate; other stages: manual setup). And when solving for the cross
  // begins, ends or gets another length: the scramble on show is of the wrong kind then, however far it is done.
  useEffect(() => {
    if (state.phase !== "active") startNextAttempt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [takeForCross]);

  // A cube disconnect mid-attempt resets the session back to "idle" (see
  // sessionContext's abort-on-disconnect effect), which wipes the scramble
  // off the screen — reconnecting doesn't undo that on its own, so without
  // this the solver is left staring at a blank scramble bar until they
  // manually refresh or switch tabs. Regenerate the next attempt the moment
  // the cube comes back, but only if nothing else already claimed "idle" in
  // the meantime (i.e. this reconnect is the reason we're here).
  const wasCubeConnectedRef = useRef(cube.connected);
  /** The cube went away and took the scramble, or the solve, with it: said until it is back or a scramble without it is wanted. */
  const [lostCube, setLostCube] = useState<"solve" | "scramble" | "let go" | null>(null);
  useEffect(() => {
    if (wasCubeConnectedRef.current && !cube.connected) setLostCube(cube.letGoByUser ? "let go" : state.phase === "active" ? "solve" : "scramble");
    if (cube.connected) setLostCube(null);
    // Said already, in the bar or by disconnecting: not asked again.
    else if (lostCube === "let go" && state.phase === "idle") {
      setLostCube(null);
      startNextAttempt();
    }
    if (!wasCubeConnectedRef.current && cube.connected && state.phase === "idle") {
      startNextAttempt();
    }
    wasCubeConnectedRef.current = cube.connected;
  }, [cube.connected, cube.letGoByUser, lostCube, state.phase, startNextAttempt]);

  // "Mark as solved" (or the state a cube reports after connecting): the
  // scramble in progress is planned again from the cube's new state. Also when
  // it was done already: turned while the connection was gone, the solve would
  // be timed from its middle.
  const resyncs = cube.resyncs;
  const firstResyncRef = useRef(resyncs);
  useEffect(() => {
    if (resyncs === firstResyncRef.current) return;
    if (state.phase === "setup" || state.phase === "idle" || ((state.phase === "ready" || state.phase === "inspecting") && !isScrambled())) void rearm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resyncs]);

  // A cube connected while a scramble waits untouched: it was set up for a
  // solved cube — take the same scramble from wherever this cube really is.
  const lastSessionRef = useRef(cube.session);
  useEffect(() => {
    const connectedNow = cube.session && cube.session !== lastSessionRef.current;
    lastSessionRef.current = cube.session;
    if (connectedNow && state.phase === "setup" && state.moveLog.length === 0 && state.targetNotation) void rearm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cube.session]);

  // Whenever a new scramble is set, the 3D view starts from where the cube
  // is (the target's start: the smart cube's state then) and mirrors every
  // move from there.
  const targetStart = state.target?.start;
  useEffect(() => {
    view.setState(targetStart ?? solvedState());
  }, [targetStart, view]);
  // The flat one is drawn as held: again when the hold is another one.
  const drawnIn = useRef(hold);
  useEffect(() => {
    if (drawnIn.current === hold) return;
    drawnIn.current = hold;
    view.setState(applyMoves(targetStart ?? solvedState(), state.moveLog.map((m) => m.move).join(" ")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hold]);

  useEffect(() => {
    if (isPasteOpen) {
      const id = setTimeout(() => pasteInputRef.current?.focus(), 30);
      return () => clearTimeout(id);
    }
  }, [isPasteOpen]);

  // Leaving "setup" (scrambling done, solve starting some other way) closes
  // any still-open paste box rather than leaving it stranded mid-solve.
  useEffect(() => {
    if (state.phase !== "setup") {
      setIsPasteOpen(false);
      setPasteError(null);
    }
  }, [state.phase]);

  function applyCustomScramble() {
    const tokens = pasteInput.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      setPasteError("Enter at least one turn.");
      return;
    }
    const invalid = tokens.filter((t) => !parseMove(t));
    if (invalid.length > 0) {
      setPasteError(`Not valid cube notation: ${invalid.join(" ")}`);
      return;
    }
    isCustomScrambleRef.current = true;
    setCustom(true);
    void armScramble(tokens.join(" "));
    setIsPasteOpen(false);
    setPasteInput("");
    setPasteError(null);
  }

  // Scrambling done: the official scramble for the state the cube is in
  // (unchanged when the shown one was followed; found by the solver when
  // it was scrambled by hand).
  useEffect(() => {
    if (state.phase === "ready") void settle(state.targetNotation);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  // Auto-enter inspection the moment the scramble is completed, if configured.
  useEffect(() => {
    if (state.phase === "ready" && state.config.useInspection && !forCross) {
      startInspection();
    }
  }, [state.phase, state.config.useInspection, startInspection, forCross]);

  // Opened for a timer block of the coach (services/practising): the scramble, the solve, one sentence.
  const blockDone = useBlockDone(block);
  // another set of solves on the same page (the timed ones after the slow ones): it begins without a result
  const shownBlock = useRef(block);
  useEffect(() => {
    if (block && shownBlock.current && shownBlock.current !== block) setSummaryRecord(null);
    shownBlock.current = block;
  }, [block]);

  // The finished solve stays up until the next one is begun: the first turn
  // of its scramble, or a start by spacebar / timer. (`phase` guards the
  // render in which a solve starts without a scrambling turn.)
  // getting warm, or slow on purpose: no times. The last one of them is still judged as what it was
  const calmNow = useCalm();
  // Gone in the same picture as the first turn is shown in; the effect below only forgets it.
  const begunNext = (state.phase === "setup" && state.moveLog.length > 0) || state.phase === "active";
  const lastResult = begunNext ? null : summaryRecord;
  const calm = lastResult ? summaryCalm : calmNow;
  // a warm-up has no result: the scramble comes with its cube, as before the first one
  const holdingLastResult = lastResult !== null && calm !== "warm";

  const solveTimeMs = selectSolveTimeMs(state);
  const moveCount = selectMoveCount(state);
  const tps = selectTPS(state);
  const progress = selectCurrentProgress(state);
  const targetTokens = state.targetNotation.trim().split(/\s+/).filter(Boolean);

  const shownScramble = official || state.targetNotation;
  // Only for the state the solve starts from; the stages are worked out when it ends.
  const { startState } = useMethodProgress(shownScramble, NO_MOVES, detectorForMethod(session.solveMethod));

  // How long the plan took: from the scramble's last turn, if it was followed
  // to its end and the page stayed in view, to the solve's first turn.
  const planFromRef = useRef<number | null>(null);
  const manualSetupRef = useRef(false);
  useEffect(() => {
    if (state.phase === "setup" || state.phase === "idle") planFromRef.current = null;
    if (state.phase !== "ready") return;
    planFromRef.current = manualSetupRef.current ? null : (state.moveLog.at(-1)?.timestamp ?? null);
    manualSetupRef.current = false;
    // Turned to its end in the hold the page asks for: that tells the front, which a gyroscope loses in time.
    if (planFromRef.current !== null && cube.session?.info.capabilities.gyroscope) scrambledIn(cube.session, frameQuaternion(hold));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);
  useEffect(() => {
    const away = () => {
      if (document.hidden) planFromRef.current = null;
    };
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, []);

  // Persist exactly once per completed attempt. `method` comes straight
  // from the session's configured solveMethod (see StoredSession) — no
  // auto-detection happens here, that's future work (methodResolvers.ts).
  // Cube rotations (gyroscope): read back at the end.
  const rotationCounting = useRotationCounting();
  const countRotations = rotationCounting.active ? cube.session : null;
  // …and the gyro's orientation through the solve, kept apart (IndexedDB) for a closer look later.
  const takeOrientationTrack = useOrientationTrack(countRotations, state.phase === "active", state.startTime);

  const notifiedRef = useRef(false);
  useEffect(() => {
    if (state.phase !== "done") {
      notifiedRef.current = false;
      return;
    }
    if (notifiedRef.current || solveTimeMs === null || state.startTime === null || state.endTime === null) return;
    notifiedRef.current = true;

    const method = session.solveMethod;
    // Which of the several enabled methods actually triggered THIS attempt
    // — startedBy/endedBy are set by the reducer per-attempt (see
    // ActionType.START_SIGNAL / STOP_SIGNAL / CUBE_SOLVED), since
    // config.startMethod/stopMethod are now the whole enabled SET, not a
    // single value. Falls back to the config's first entry defensively —
    // should never actually be needed once a "done" solve has been reached.
    const startMethod = state.startedBy ?? state.config.startMethod[0] ?? "cube-move";
    const stopMethod = state.endedBy ?? state.config.stopMethod[0] ?? "cube-solved";

    // Recompute cfop/roux/lbl boundaries fresh from state.moveLog RIGHT
    // HERE, in one batch call each, rather than relying on any live-tracked
    // value — the live view (liveBoundaries above) only tracks whichever
    // method the session is configured for, not all three, and even the
    // old always-both live tracking was observed to lag one render behind
    // state.moveLog for a fast (<50ms) trailing double-turn (e.g. a quick
    // AUF), silently dropping the final stage from the saved record even
    // though the move itself was captured correctly. Recomputing
    // synchronously here, from the exact same state.moveLog that becomes
    // record.moves below, makes the two impossible to diverge. startState
    // is loaded once at mount, long before any solve can finish, so the
    // empty-array fallback is defensive only — it should never actually be
    // hit.
    // A turn that never arrived is put back, else nothing said about the solve is true.
    // Scrambled by hand and solved before the solver had the scramble for it: the one shown is not this solve's.
    const open = begun();
    const from = open?.state ?? startState;
    const missing = from && stopMethod === "cube-solved" ? lostTurn(from, state.moveLog, solveTimeMs) : null;
    const moveLog = missing
      ? [...state.moveLog.slice(0, missing.index), { move: missing.move, relativeMs: missing.relativeMs, timestamp: state.startTime + missing.relativeMs, phase: "active" as const }, ...state.moveLog.slice(missing.index)]
      : state.moveLog;
    const timedMoves = moveLog.map((m) => ({ move: m.move, relativeMs: m.relativeMs }));
    const freshCfop = from ? computeStageBoundaries(cfopStageDetector, timedMoves, from) : [];
    const freshRoux = from ? computeStageBoundaries(rouxStageDetector, timedMoves, from) : [];
    const freshLbl = from ? computeStageBoundaries(lblStageDetector, timedMoves, from) : [];
    const scramble = open ? scrambleTo(open.state, state.targetNotation, moveLog.map((m) => m.move)) : shownScramble;

    // Pasted/reused scrambles route into the Custom Scrambles session
    // regardless of whichever session is otherwise active — a one-off
    // reroute for THIS attempt only, consumed and reset right here.
    const wasCustomScramble = isCustomScrambleRef.current;
    isCustomScrambleRef.current = false;
    const targetSessionId = wasCustomScramble ? customScramblesSessionId : session.id;

    const record: SolveRecord = {
      id: crypto.randomUUID(),
      sessionId: targetSessionId,
      method,
      startMethod,
      stopMethod,
      timerStartedAt: state.startTime,
      firstMoveAt: state.moveLog[0]?.timestamp ?? null,
      timeToFirstMoveMs: state.moveLog[0] ? state.moveLog[0].timestamp - state.startTime : null,
      // A date (the timestamps above are the page clock, performance.now()).
      endedAt: Date.now(),
      timeMs: solveTimeMs,
      scramble,
      scrambleMoves: scramble.trim().split(/\s+/).filter(Boolean),
      moves: moveLog,
      reducedMoves: collapseIdenticalMoves(moveLog.map((m) => m.move)),
      moveCount: missing ? collapseIdenticalMoves(moveLog.map((m) => m.move)).length : moveCount,
      tps: missing ? collapseIdenticalMoves(moveLog.map((m) => m.move)).length / (solveTimeMs / 1000) : (tps ?? 0),
      cfop: freshCfop,
      roux: freshRoux,
      rouxDetailVersion: ROUX_DETAIL_VERSION,
      stagesVersion: STAGES_VERSION,
      lbl: freshLbl,
      isDNF: false,
      cube: activeCubeId(),
    };
    const planMs = planFromRef.current !== null && record.firstMoveAt !== null ? Math.round(record.firstMoveAt - planFromRef.current) : 0;
    if (madeForCrossRef.current && !wasCustomScramble) record.crossPractice = practiceOf(from ?? applyMoves(solvedState(), scramble), crossFace);
    if (planMs > 0 && planMs <= (record.crossPractice ? MAX_LONG_PLAN_MS : MAX_PLAN_MS)) record.planMs = planMs;
    if (countRotations && state.moveLog.length > 0) {
      // The solve's moves in the session's stream: the rotations among them (cubecore GripRecorder).
      const rec = gripRecorder(countRotations);
      const first = rec.moveNumberAt(state.moveLog[0].timestamp);
      const r = first !== null ? rec.forMoves(first, state.moveLog.length, state.startTime) : null;
      if (r) Object.assign(record, r);
      if (missing && record.rotations) record.rotations = record.rotations.map((x) => (x.after > missing.index || (x.after === missing.index && x.t > missing.relativeMs) ? { ...x, after: x.after + 1 } : x));
    }
    const track = countRotations ? takeOrientationTrack(state.startTime, state.endTime - state.startTime) : null;
    if (track) {
      record.hasOrientationTrack = true;
      void saveOrientationTrack(record.id, encodeTrack(track));
      // the analysis reads it from memory (its regrips' time) before IndexedDB has it
      addSolveTrack(record.id, track);
      const f2l = method === "CFOP" ? f2lOf(record) : null;
      if (f2l && countRotations) crossWasDown(countRotations, track, f2l.cross, f2l.from, f2l.to);
    }

    const calmly = calmAt();
    // an average with slow solves in it would say that the practice did harm; "Count it again" is in the list of solves
    if (calmly === "slow") record.excluded = true;
    saveSolve(record);
    void open?.found.then((found) => {
      if (!found) return;
      const known = { scramble: found, scrambleMoves: found.split(" ") };
      patchSolve(record.id, known);
      const put = (s: SolveRecord) => (s.id === record.id ? { ...s, ...known } : s);
      setSolves((prev) => prev.map(put));
      setSummaryRecord((s) => s && put(s));
    });
    // Its verdict's facts now, from memory (no storage read on this path).
    const facts = addSolveInsights(record, sessions);
    // a scramble picked by hand is no fair test of a goal
    if (facts && !wasCustomScramble && !record.crossPractice && method === "CFOP") recordFocusSolve(facts);
    // what is said after a solve for the cross is about its cross (SolveResult), not about the solves before
    if (!record.crossPractice) noteSolve(record, facts);
    // Only mirror into the visible "this session" list/stats if it actually
    // landed in this session — a Custom-Scrambles-routed solve is reviewed
    // by switching to that session instead.
    if (targetSessionId === session.id) {
      setSolves((prev) => [...prev, record]);
    }
    setSummaryRecord(record);
    setSummaryCalm(calmly);
    onSolved?.(record);

    // Auto-advance: the next attempt is started right away, so its scramble
    // is immediately visible next to the inline summary — the summary (its
    // own snapshot of `record`, independent of live session state) stays up
    // until the user actually starts performing that scramble (see the
    // dismissing effect below).
    startNextAttempt();
  }, [state.phase, solveTimeMs, state.startTime, state.endTime, state.moveLog, state.targetNotation, shownScramble, begun, state.startedBy, state.endedBy, state.config.startMethod, state.config.stopMethod, moveCount, tps, startState, session.id, session.solveMethod, customScramblesSessionId, onSolved, startNextAttempt, countRotations, takeOrientationTrack, sessions, crossFace]);

  // Insights: the earlier solves' facts, backfilled in the background — never while a solve is timed or inspected.
  // Primed again when the sessions change (a deleted session, move-count-only switched on) and after the stage heal.
  useEffect(() => {
    primeInsights(getSolves(), sessions);
    const reprime = () => primeInsights(getSolves(), getSessions());
    window.addEventListener(STAGES_HEALED_EVENT, reprime);
    return () => window.removeEventListener(STAGES_HEALED_EVENT, reprime);
  }, [sessions]);
  useEffect(() => {
    const busy = state.phase === "active" || state.phase === "inspecting";
    setBackfillPaused(busy);
    pauseF2lPatterns(busy);
  }, [state.phase]);
  useEffect(
    () => () => {
      stopBackfill();
      pauseF2lPatterns(false);
    },
    []
  );

  // Dismiss the inline summary (and any open analysis modal, and the held
  // timer display above) the moment the user moves on to the next attempt —
  // either by starting to mix the auto-generated scramble (first move of
  // the new "setup" phase) or by starting the solve itself (spacebar/BT
  // timer, in case that ever fires with no scrambling move logged) —
  // returns to the plain cube + scramble view.
  useEffect(() => {
    if (!summaryRecord && !analysisRecord) return;
    if (begunNext) {
      setSummaryRecord(null);
      setAnalysisRecord(null);
    }
  }, [summaryRecord, analysisRecord, begunNext]);

  const focusSet = useFocusSet();
  const goal = useGoalLevel();
  const level = session.moveCountOnly ? null : goal;
  const openAnalysis = useCallback(
    (focus?: FocusTarget) => {
      setAnalysisFocus(focus);
      setAnalysisRecord(summaryRecord);
    },
    [summaryRecord]
  );

  const scratch = session.startingStage === "scratch";
  // scrambled another way than solved: after every solve the cube goes back over
  const turnsBack = hold.id !== solveHold().id && holdingLastResult && !state.moveLog.length;
  // how many cubes stand beside each other
  const twice = viewPrefs.backView === "side-by-side" ? 2 : 1;
  const side = cubeSide(twice + (viewPrefs.flatView ? 1 : 0));
  const staged = state.phase === "ready" || state.phase === "inspecting" || state.phase === "active";
  const useOwnScramble = () => {
    manualSetupRef.current = true;
    confirmManualSetup();
  };
  // Without a smart cube nobody sees the scramble being done: said by a tap of space or the button, and the time to
  // plan begins. (Nothing else led from the scramble to the start: spacebar sessions stood still here.)
  const bySaying = scratch && !cube.connected && !isPasteOpen && !analysisRecord && state.phase === "setup" && targetTokens.length > 0 && state.config.startMethod.some((m) => m !== "cube-move");
  useEffect(() => {
    if (!bySaying) return;
    const tap = (e: KeyboardEvent) => {
      // (not a select: it keeps the focus after a length was picked, and space opens none here, see useSpacebar)
      if (e.code !== "Space" || e.repeat || document.querySelector("[data-dialog]") || (e.target instanceof Element && e.target.closest("input, textarea"))) return;
      e.preventDefault();
      confirmManualSetup();
    };
    window.addEventListener("keydown", tap);
    return () => window.removeEventListener("keydown", tap);
  }, [bySaying, confirmManualSetup]);

  return (
    <>
      <h1 className="sr-only">Solve</h1>
      {staged && (
        <SolveStage
          phase={state.phase as "ready" | "inspecting" | "active"}
          startTime={state.startTime}
          inspection={
            state.phase === "inspecting" && state.inspectionStartTime !== null
              ? { startTime: state.inspectionStartTime, seconds: state.config.inspectionSeconds, wca: session.inspectionMode === "wca" }
              : null
          }
          press={pressState}
          // once is enough for a set
          startHint={block && todaysBlock(block)?.done ? "" : buildStartHint(state.config.startMethod)}
          mode={forCross ? `Cross: ${choiceText(crossLength)}` : null}
          focus={!forCross && focusSet && focusSet.endedAt === null ? { title: block ? null : focusSet.title, cue: focusSet.cue } : null}
          calm={calmNow === "warm" ? "Loose and easy" : calmNow === "slow" ? "Slowly, without a stop" : null}
          moveCount={session.moveCountOnly ? moveCount : null}
          onCancel={startNextAttempt}
        />
      )}
      <div className={staged ? "invisible" : ""}>
      <div className={block ? `${PAGE} ${SCREEN} gap-6 pb-4` : `mx-auto w-full max-w-[1280px] px-4 pt-3 sm:px-8 ${SCREEN_AND_MORE} gap-4`}>
        {block ? (
          <SessionLine block={block} />
        ) : (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <SessionPicker sessions={sessions} activeSessionId={activeSessionId} onSwitch={onSwitchSession} onCreate={onCreateSession} onEdit={onEditSession} onDelete={onDeleteSession} />
          {crossLength && <CrossSolvesBar length={crossLength} />}
          <div className="flex flex-wrap items-center gap-2">
            <SolveOptions
              level={level}
              view={
                <>
                  <CaseViewToggles {...viewPrefs} />
                  <CubeTools />
                </>
              }
            >
              {(close) => (
                <>
                  {canCrossSolve(session) && (
                    <OptionButton
                      hint={crossLength ? "Random scrambles, timed as usual." : "Whole solves with a cross as long as you choose, and no time limit to plan. They stay out of your averages."}
                      onClick={() => {
                        setCrossSolves({ on: !crossLength });
                        close();
                      }}
                    >
                      {crossLength ? "Back to normal solves" : "Solves for the cross"}
                    </OptionButton>
                  )}
                  {scratch && (
                    <OptionButton
                      onClick={() => {
                        setIsPasteOpen(true);
                        setPasteInput("");
                        setPasteError(null);
                        close();
                      }}
                    >
                      Type or paste a scramble
                    </OptionButton>
                  )}
                  {scratch && cube.session && state.phase === "setup" && (
                    <OptionButton
                      hint="Skips the one shown. The solve starts from your cube as it is now."
                      onClick={() => {
                        useOwnScramble();
                        close();
                      }}
                    >
                      Use my own scramble
                    </OptionButton>
                  )}
                  {cube.session && gripMatters(solveHold()) && (
                    <OptionButton
                      hint={gripNow === "solve" ? "As in competition. You turn it over before you solve." : "As you solve. You never turn it over."}
                      onClick={() => {
                        // back to what is usual here is no choice: it must not turn the crosses over as well
                        const choice = otherGrip === usualGrip(!!block) ? null : otherGrip;
                        setGripChoice(choice);
                        setGrip(choice);
                        close();
                      }}
                    >
                      Scramble with {holdText(scrambleFrame(otherGrip, solveHold())).toLowerCase()}
                    </OptionButton>
                  )}
                  {!cube.session && (
                    <OptionButton
                      onClick={() => {
                        view.setState(state.target?.start ?? solvedState());
                        state.moveLog.forEach((m) => view.addMove(m.move));
                        close();
                      }}
                    >
                      Put the drawn cube back
                    </OptionButton>
                  )}
                </>
              )}
            </SolveOptions>
            <ConnectionPanel cube={cube} onConnectCube={cube.connect} onDisconnectCube={cube.disconnect} timer={timer} onConnectTimer={timer.connect} onDisconnectTimer={timer.disconnect} />
          </div>
        </header>
        )}

        <section aria-label={holdingLastResult ? "Next scramble" : "Scramble"} className={block ? SETUP : "min-h-20"}>
          {block && cube.session && <HoldLabel key={block} frame={hold} title={holdingLastResult && !blockDone ? "Next scramble" : undefined} turn={turnsBack} known={!justBegun(todaysBlock(block) ?? { id: block, done: 0 })} />}
          {isPasteOpen ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                applyCustomScramble();
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setIsPasteOpen(false);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                ref={pasteInputRef}
                type="text"
                aria-label="Scramble"
                value={pasteInput}
                onChange={(e) => {
                  setPasteInput(e.target.value);
                  setPasteError(null);
                }}
                placeholder="R U2 R' F D2 …"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-gray-900 px-3 text-[18px] text-white placeholder-gray-500"
              />
              <button type="submit" disabled={!pasteInput.trim()} className="min-h-11 rounded-lg bg-gray-100 px-4 text-[15px] font-semibold text-gray-950 disabled:opacity-40">
                Use this scramble
              </button>
              <button type="button" onClick={() => setIsPasteOpen(false)} className="min-h-11 px-3 text-[15px] text-gray-300 hover:text-white">
                Cancel
              </button>
              {pasteError && <p className="w-full text-[15px] text-red-400">{pasteError}</p>}
            </form>
          ) : lostCube && lostCube !== "let go" && state.phase === "idle" ? (
            <div role="status" data-now="scramble" className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <p className="text-[22px] text-gray-200">The cube disconnected.{lostCube === "solve" && " That solve was not saved."}</p>
              <button onClick={cube.connect} className="min-h-12 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white">
                Connect cube
              </button>
              <button onClick={startNextAttempt} className="min-h-11 text-[15px] text-gray-400 underline decoration-gray-600 underline-offset-4 hover:text-white">
                Go on without it
              </button>
            </div>
          ) : scratch ? (
            <>
              {/* always there: the row must not move at the first turn, while it is being read */}
              {!block && (
                <div className="flex h-6 items-center gap-1 text-[15px] text-gray-400">
                  <p>{holdingLastResult ? "Next scramble" : "Scramble"}</p>
                  {/* here and not after the turns: they have the whole width, so that they stay on one line */}
                  <button onClick={startNextAttempt} aria-label="Another scramble" title="Another scramble" className="grid size-10 place-items-center rounded-lg hover:bg-white/[0.06] hover:text-white">
                    <RefreshCw size={16} aria-hidden />
                  </button>
                  {cube.session && <HoldLabel frame={hold} small />}
                </div>
              )}
              {/* the row reads from the left, like everything else on the page */}
              <div data-now="scramble" className={SCRAMBLE}>
                <MoveSequenceDisplay
                  moves={targetTokens}
                  displayFrame={hold}
                  progress={progress}
                  tracking={selectTracking(state)}
                  arrowTarget={() => cubeRef.current?.arrowTarget()}
                  onTooFarOff={() => void rearm()}
                  // A solve left in its middle and finished off the clock: the way on from there, not sixteen turns to undo.
                  shorterAnew={targetTokens.length}
                  showRefresh={false}
                  completeText=""
                  loadingText={isGenerating ? "Finding a scramble…" : (scrambleError ?? undefined)}
                />
              </div>
              {bySaying && (
                <button onClick={confirmManualSetup} className="mt-3 min-h-11 rounded-lg bg-white/[0.06] px-4 text-[15px] font-medium text-gray-200 hover:bg-white/[0.12]">
                  Scrambled <span className="text-gray-400 max-sm:hidden">(or press space)</span>
                </button>
              )}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-[22px] text-gray-200">Set the cube up by hand.</p>
              <button onClick={useOwnScramble} className="min-h-12 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white">
                Ready
              </button>
            </div>
          )}
        </section>

        <div className={`flex flex-1 flex-col gap-x-12 gap-y-5 ${block ? "" : "lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]"}`}>
          {/* The cube and the last result share one place, as high for both: nothing may move at the first turn.
              The cube stays mounted (it follows every turn), only hidden. */}
          <div className={`${REST} grid`}>
            <div className={`${CUBE_ROOM} ${holdingLastResult ? "invisible" : ""}`} aria-hidden={holdingLastResult}>
              <div className="flex gap-6">
                <div data-now="cube" className="shrink-0" style={{ height: side, width: `calc(${side} * ${twice})` }}>
                  <CubeVisualisation
                    ref={cubeRef}
                    orientation={hold}
                    followGyro
                    background="none"
                    controlPanel="none"
                    dragInput="auto"
                    hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
                    hintFaceletsElevation={viewPrefs.hintElevation}
                    backView={viewPrefs.backView}
                    setupAlg=""
                    className="size-full"
                  />
                </div>
                <div className={`shrink-0 ${viewPrefs.flatView ? "" : "hidden"}`} style={{ height: side, width: side }}>
                  <CubeVisualisation ref={flatCubeRef} visualization="2D" background="none" controlPanel="none" dragInput="none" setupAlg="" className="size-full" />
                </div>
              </div>
            </div>
            {holdingLastResult && (
              <div className="flex min-w-0 self-start sm:min-h-[min(24rem,44vh)]">
                <SolveResult record={lastResult} moveCountOnly={session.moveCountOnly} slow={calm === "slow"} onOpen={openAnalysis} bare={!!block} />
              </div>
            )}
          </div>
          {/* what there is to do stands beside it, the averages at the foot */}
          {!block && (
            <aside className="flex flex-col gap-5 lg:max-h-[26rem] lg:pt-2">
              {crossLength && <CrossSolvesTally face={crossFace} solves={solves} />}
              {!crossLength && canCrossSolve(session) && <FocusSetPanel cube={cube.session !== null} lastSolveAt={lastNormal(solves)?.endedAt ?? 0} />}
              {calm === null && !crossLength && (
                // before the first solve it says how to begin
                <div data-now="averages" className={averages.length ? "mt-auto" : "order-first"}>
                  <SessionAverages values={averages} level={level} />
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
      {!block && calm === null && (
        <div className="mx-auto w-full max-w-[1280px] px-4 pt-3 pb-16 sm:px-8">
          <SolveHistory
            solves={solves}
            sessions={sessions}
            moveCountOnly={session.moveCountOnly}
            onOpen={(s) => {
              setAnalysisFocus(undefined);
              setAnalysisRecord(s);
            }}
            onDelete={handleDeleteSolve}
            onMove={handleMoveSolve}
            onMoveToNew={setCreateSessionForSolve}
            onToggleCount={handleToggleCount}
          />
        </div>
      )}
      </div>

    {analysisRecord && (
      <SolveAnalysis
        key={analysisRecord.id}
        record={analysisRecord}
        onClose={() => setAnalysisRecord(null)}
        onUseScramble={(scramble) => {
          setAnalysisRecord(null);
          isCustomScrambleRef.current = true;
          setCustom(true);
          void armScramble(scramble);
        }}
        moveTargets={sessions.filter((x) => x.id !== analysisRecord.sessionId).map((x) => ({ id: x.id, name: x.name }))}
        onMoveToSession={(sessionId) => handleMoveSolve(analysisRecord, sessionId)}
        onMoveToNewSession={() => setCreateSessionForSolve(analysisRecord)}
        onDelete={() => handleDeleteSolve(analysisRecord)}
        onToggleCount={() => handleToggleCount(analysisRecord)}
        initialFocus={analysisFocus}
        moveCountOnly={session.moveCountOnly}
      />
    )}

    {/* Create-session-as-move-target modal — rendered last so it stacks
        above an open SolveAnalysis when triggered from its footer. */}
    {createSessionForSolve && (
      <SessionEditModal
        session={null}
        onClose={() => setCreateSessionForSolve(null)}
        onSave={(newSession) => {
          saveSession(newSession);
          onSessionsChanged();
          handleMoveSolve(createSessionForSolve, newSession.id);
          setCreateSessionForSolve(null);
        }}
      />
    )}
    </>
  );
}
