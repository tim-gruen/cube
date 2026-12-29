/**
 * TrainingPage: practising algorithms.
 *
 * Built like the other practice pages (docs/coach/02-design.md): both hands on
 * the cube, half a metre away. While turning, the algorithm and the time; at
 * rest, how it is going over many tries and the one thing to do about it. The
 * list of cases, groups and everything to manage them is a view of its own,
 * one press away, and is what the page opens with when nothing is chosen.
 *
 * Same session reducer as SolvePage (mode "algorithm"): choosing a case sets
 * its algorithm as the target, the first turn starts the time, the last one
 * ends it. The page has no move matching of its own.
 *
 * How it is held. The session, the bar and the drawn cube speak the holder's
 * letters: every turn is lettered on its way in (`feed`, logic/algDrill/hold),
 * and the front side is found from the turns. The drawn cube is painted for
 * that hold.
 *
 * What is practised: one case (`focusCase`, from the coach or a solve), else
 * the cases ticked in the list, one after another. `part`: only some turns out
 * of the algorithm, where it usually goes wrong; PART_TIMES clean ones, then
 * the whole again. Those are saved as tries of their own (TrainerAttempt
 * "alg-part"), never as times of the algorithm: its averages and the
 * coach's timed blocks count whole ones.
 *
 * The exercises about a whole set ("Say the last turn", look-alikes) are
 * components/algDrill/LastLayerDrill, a few turns for the fingers alone
 * components/turning/TurnDrill.
 */

import { PAGE, SCREEN, SETUP, SIDES } from "../components/practice/layout";
import { keep } from "../services/keep";
import { isWakingTurn } from "../services/wakingTurns";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isFast } from "../logic/coach/progress";
import { judgedTime, markTime } from "../logic/algDrill/judged";
import { Check, ListChecks, Play, SlidersHorizontal, X } from "lucide-react";
import { type Face, type Frame, formatMove, invert, toFaceTurns } from "@wodzik/cubecore/core";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import { doneTokens, sequenceProgress, sequenceTarget } from "../logic/cubecoreSequence";
import { buildCaseSetupAlg, finalOrientationAfterAlg, identityOrientation, stripLeadingRotations } from "../logic/moveParser";
import { followHold, heldMove, holdAfter, holdWithin } from "../logic/algDrill/hold";
import { type Part, type TurnTrace, isRealPart, partAround, partText, readTurns, tokensOf, turnNumber } from "../logic/algDrill/turns";
import { slowTurn, toPractise } from "../logic/algDrill/slowTurn";
import { whoseTurn } from "../logic/algDrill/compare";
import { weakTurn } from "../logic/algDrill/weakTurn";
import { GESTURE_TURNS, createRetryGesture } from "../logic/crossTraining/retryGesture";
import { type Family, frameForBottom } from "../logic/trainerCatalog";
import type { Orientation } from "../types/cube";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { attemptsForSource } from "../logic/statistics";
import { loadAlgGroup, recordAttempt, updateCase, setCaseSelected } from "../services/algorithmStore";
import { getGroupMeta, getSubgroupCases, recordSubgroupAttempt, resolveDisplayConfig, resolveStickeringProps, setSubgroupCaseSelected } from "../services/algGroupRegistry";
import { readSolveTraces } from "../services/algTurns";
import { activeCubeId } from "../services/cubeRegistry";
import { READ_FIRST, hiddenNext } from "../logic/coach/lessons";
import { blockSpec, blockTries, coachProgressChanged, drillBlockOf, drillPace } from "../services/coachPlan";
import { say } from "../services/voice";
import type { DrillRequest } from "../services/drillNav";
import { bottomColour, setBottomColour } from "../services/holdColour";
import { afterBlock } from "../services/session";
import { loadGroupView, saveGroupView, PRACTICE_VIEW_KEY } from "../services/lastView";
import { saveTrainerAttempt } from "../services/trainerStore";
import { useBackLeaves } from "../hooks/usePageHistory";
import { useSmartCube } from "../hooks/useSmartCube";
import { useMaskMoves } from "../hooks/useMaskMoves";
import { usePendingMoveBuffer } from "../hooks/usePendingMoveBuffer";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { PaintedFor } from "../hooks/useCubeLook";
import { useGyro } from "../hooks/useGyro";
import { MoveSequenceDisplay } from "../components/MoveSequenceDisplay";
import { AlgPlaybackModal } from "../components/AlgPlaybackModal";
import { SolveClock, StillClock } from "../components/crossTraining/Clocks";
import { HoldLabel } from "../components/crossTraining/HoldLabel";
import { NoCube } from "../components/crossTraining/NoCube";
import { QUIET, SELECT } from "../components/crossTraining/ui";
import { NextButton } from "../components/practice/NextButton";
import { GoOnLine, SessionLine, useBlockDone } from "../components/practice/SessionLine";
import { CaseLibrary } from "../components/algDrill/CaseLibrary";
import { ExerciseSelect, GroupSelect, type LastLayerRequest } from "../components/algDrill/ExerciseSelect";
import { HowItLooks } from "../components/algDrill/HowItLooks";
import { LastLayerDrill } from "../components/algDrill/LastLayerDrill";
import { TurnDrill } from "../components/turning/TurnDrill";
import { DrillCube } from "../components/algDrill/DrillCube";
import { DrillOptions } from "../components/algDrill/DrillOptions";
import { CompareChooser, CompareRound } from "../components/algDrill/CompareAlgs";
import { DrillResults } from "../components/algDrill/DrillResults";
import type { SessionConfig } from "../types/session";
import type { AlgGroup, AlgGroupMeta, AlgorithmCase } from "../types/algorithm";

/** Clean tries of a part before the whole algorithm: what the coach's steps ask for (logic/practice/howTo). */
const PART_TIMES = 10;
/** Shown in full before the next one: the last turn is still being drawn. */
const NEXT_AFTER_MS = 350;

/** Which of the colours chosen in Steps goes for a group. Null: blindfold sets are written for one hold. */
function familyOf(meta: AlgGroupMeta | undefined): Family | null {
  if (meta?.category === "Blind") return null;
  if (meta?.category === "Roux") return "roux";
  return /f2l/.test(meta?.id ?? "") ? "f2l" : "ll";
}
/** "PLL T", "OLL 27": a name that does not say its group gets it in front. */
const nameOf = (group: string, caseName: string) => (group === "pll" ? `PLL ${caseName}` : caseName);

/** What was practised last: its time stays on show until the next first turn. */
interface Last {
  key: string;
  name: string;
  ms: number;
  wrong: boolean;
}

const TRAINING_CONFIG: SessionConfig = {
  mode: "algorithm",
  startMethod: ["cube-move"],
  stopMethod: ["cube-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};

/**
 * Following turned centres, per group (`nact_centers_tracking_${group}`): what
 * was chosen, else on for Roux, whose algorithms with M, E and S leave them
 * turned, and off elsewhere.
 */
const trackingStorageKey = (group: AlgGroup) => `nact_centers_tracking_${group}`;
function loadTrackingEnabled(group: AlgGroup, defaultOn: boolean): boolean {
  const raw = localStorage.getItem(trackingStorageKey(group));
  return raw === "true" ? true : raw === "false" ? false : defaultOn;
}
const startHold = (meta: AlgGroupMeta | undefined): Frame => {
  const family = familyOf(meta);
  return frameForBottom(family ? bottomColour(family) : "D");
};

export default function TrainingPage({ request }: { request?: DrillRequest | null }) {
  const [exercise, setExercise] = useState<LastLayerRequest | null>(() => lastLayerOf(request));
  const [seen, setSeen] = useState(request);
  const [turns, setTurns] = useState(request?.exercise === "turns");
  if (request !== seen) {
    setSeen(request);
    setTurns(request?.exercise === "turns");
    setExercise(lastLayerOf(request));
  }
  const [group, setGroup] = useState<string | null>(null);
  if (turns) return <TurnDrill key={`${request?.block}|${request?.sequence}`} sequence={request?.sequence} block={request?.block} onAlgorithms={() => setTurns(false)} />;
  if (exercise)
    return (
      <LastLayerDrill
        key={`${exercise.kind}|${exercise.exercise}`}
        {...exercise}
        onExercise={setExercise}
        onAlgorithms={(kind) => {
          setGroup(kind);
          setExercise(null);
        }}
      />
    );
  return (
    <SessionProvider config={TRAINING_CONFIG}>
      <AlgorithmDrill request={request?.exercise && request.exercise !== "part" ? null : (request ?? null)} group={group} onExercise={setExercise} />
    </SessionProvider>
  );
}

const lastLayerOf = (r: DrillRequest | null | undefined): LastLayerRequest | null =>
  !r?.exercise || r.exercise === "part" || r.exercise === "turns" ? null : { kind: r.group === "oll" ? "oll" : "pll", exercise: r.exercise, cases: r.cases, block: r.block };

/** `group`: come back from one of the exercises about this whole group. */
function AlgorithmDrill({ request, group: backTo, onExercise }: { request: DrillRequest | null; group: string | null; onExercise: (e: LastLayerRequest) => void }) {
  const { state, submitCubeMove, setTarget, reset } = useSession();
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const { maskMoves, toggleMaskMoves } = useMaskMoves();

  // ─── what is practised ───

  /** Opened for a block of the coach: nothing around the exercise is shown. */
  const inBlock = request?.block ?? null;

  // Where you were when you last left this tab (validated against what exists now).
  const [restoredView] = useState(() => (backTo ? { group: backTo, subgroup: null } : loadGroupView(PRACTICE_VIEW_KEY)));
  const [group, setGroup] = useState<AlgGroup>(() => restoredView?.group ?? "f2l");
  /** In a group with folders: the open one; null: choosing one. */
  const [activeSubgroupId, setActiveSubgroupId] = useState<string | null>(() => restoredView?.subgroup ?? null);
  const groupMeta = getGroupMeta(group);
  const activeSubgroup = groupMeta?.hasSubgroups ? groupMeta.subgroups?.find((s) => s.id === activeSubgroupId) : undefined;
  const [cases, setCases] = useState<AlgorithmCase[]>(() => casesIn(group, activeSubgroupId));
  const [caseIdx, setCaseIdx] = useState(0);
  /** Bumped to begin again, also with the same case: the loading effect hangs on it. */
  const [round, setRound] = useState(0);
  const [library, setLibrary] = useState(false);
  const [showPlayback, setShowPlayback] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const viewPrefs = useCaseViewPrefs(group.startsWith("f2l"), "practice");
  const moveBuffer = usePendingMoveBuffer(state.phase);

  /** Opened on one case (the coach, a solve, the case stats): just that one. The ticks stay as they are. */
  const [focusCase, setFocusCase] = useState<string | null>(null);
  const [variantOverride, setVariantOverride] = useState<{ caseName: string; variantId: string } | null>(null);
  const selectedCases = useMemo(
    () => (focusCase ? cases.filter((c) => c.name === focusCase) : cases.filter((c) => c.selected && !c.hidden)),
    [cases, focusCase]
  );
  const ticked = useMemo(() => cases.filter((c) => c.selected && !c.hidden).length, [cases]);
  const [jumpTo, setJumpTo] = useState<string | null>(null);

  const currentCase = selectedCases[caseIdx] ?? null;
  const overridden = currentCase && variantOverride?.caseName === currentCase.name ? currentCase.algList.find((v) => v.id === variantOverride.variantId) : undefined;
  /** Two algorithms of this case in turn; `clean`: how many without a mistake so far. */
  const [versus, setVersus] = useState<{ mine: string; other: string; clean: number; wrong: boolean } | null>(null);
  const inVersus = versus && whoseTurn(versus.clean);
  const pair = versus && currentCase ? [versus.mine, versus.other].map((id) => currentCase.algList.find((v) => v.id === id)) : [];
  const variant = currentCase ? ((inVersus ? pair[inVersus === "mine" ? 0 : 1] : versus ? pair[0] : undefined) ?? overridden ?? getDefaultVariant(currentCase)) : undefined;
  const displayConfig = resolveDisplayConfig(groupMeta, activeSubgroup?.displayConfig, currentCase?.displayConfigOverride);
  const choosing = library || !currentCase || !variant;
  // nothing to go on with: then the list is the page itself
  useBackLeaves(library && !!currentCase, () => setLibrary(false));
  const choosingRef = useRef(choosing);
  choosingRef.current = choosing;

  const reload = () => setCases(casesIn(group, activeSubgroupId));

  /** Everything that belongs to the case practised so far. */
  const leaveCase = () => {
    setPart(null);
    setPartWanted(false);
    setPartAt(null);
    setVersus(null);
    setCaseIdx(0);
    moveBuffer.clear();
  };
  const goTo = (next: AlgGroup, subgroup: string | null) => {
    leaveCase();
    setFocusCase(null);
    setVariantOverride(null);
    setGroup(next);
    setActiveSubgroupId(subgroup);
    setCases(casesIn(next, subgroup));
    if (next === group) return;
    const meta = getGroupMeta(next);
    setTrackingEnabled(loadTrackingEnabled(next, meta?.category === "Roux"));
    setCentres(identityOrientation());
    changeHold(startHold(meta));
  };

  useEffect(() => {
    saveGroupView(PRACTICE_VIEW_KEY, group, activeSubgroupId);
  }, [group, activeSubgroupId]);

  // A case was unticked while it was practised.
  useEffect(() => {
    if (selectedCases.length > 0 && caseIdx >= selectedCases.length) setCaseIdx(0);
  }, [selectedCases.length, caseIdx]);

  /** "Practise this now" in the list: ticked if it is not yet, and first. */
  const practiseNow = (caseName: string) => {
    const target = cases.find((c) => c.name === caseName);
    if (!target) return;
    leaveCase();
    setFocusCase(null);
    if (!target.selected) {
      if (activeSubgroupId) setSubgroupCaseSelected(group, activeSubgroupId, caseName, true);
      else setCaseSelected(group, caseName, true);
      reload();
    }
    setJumpTo(caseName);
    setLibrary(false);
  };
  useEffect(() => {
    if (!jumpTo) return;
    const idx = selectedCases.findIndex((c) => c.name === jumpTo);
    if (idx < 0) return;
    setCaseIdx(idx);
    setJumpTo(null);
  }, [jumpTo, selectedCases]);

  // before anything is drawn: the page would open with the list for a moment
  useLayoutEffect(() => {
    if (!request) return;
    const meta = getGroupMeta(request.group);
    if (!meta) return;
    const folder = meta.hasSubgroups ? (request.subgroup ?? null) : null;
    if (meta.hasSubgroups && !meta.subgroups?.some((sg) => sg.id === folder)) return;
    goTo(request.group, folder);
    setFocusCase(request.caseName);
    setVariantOverride(request.variantId ? { caseName: request.caseName, variantId: request.variantId } : null);
    const at = request.exercise === "part" ? request.at : undefined;
    setPartWanted(request.exercise === "part" && at === undefined);
    setPartAt(at ?? null);
    setLibrary(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  // ─── the turns to do ───

  const [part, setPart] = useState<(Part & { at: number; clean: number }) | null>(null);
  /** Opened to begin with the weak turns, once they are known. */
  const [partWanted, setPartWanted] = useState(false);
  /** The same, and the opener knew the turn. */
  const [partAt, setPartAt] = useState<number | null>(null);
  const fullTokens = useMemo(() => (variant ? tokensOf(variant.alg) : []), [variant?.alg]);
  const from = part?.from ?? 0;
  const to = part?.to ?? fullTokens.length - 1;
  const tokens = useMemo(() => fullTokens.slice(from, to + 1), [fullTokens, from, to]);
  const alg = tokens.join(" ");

  // Centres left turned by the algorithms before (M, E, S; wide moves): worked
  // out from their text, never from the turns made, so a slip cannot shift it.
  // It only says how the next turns are to be read; the case is always drawn as
  // it is in the list.
  const [trackingEnabled, setTrackingEnabled] = useState(() => loadTrackingEnabled(group, groupMeta?.category === "Roux"));
  const [centres, setCentres] = useState<Orientation>(identityOrientation);
  /** How the cube is turned in the hands when the first of these turns comes. */
  const orientation = useMemo(() => {
    const start = trackingEnabled ? centres : identityOrientation();
    return from ? finalOrientationAfterAlg(fullTokens.slice(0, from).join(" "), start) : start;
  }, [trackingEnabled, centres, fullTokens, from]);

  // ─── how it is held ───

  const [hold, setHoldState] = useState<Frame>(() => startHold(groupMeta));
  const holdRef = useRef(hold);
  /** An algorithm was done to its end in this hold. */
  const proved = useRef(false);
  /** Where the last algorithm may have left the cube. */
  const likely = useRef<Frame[]>([]);
  const setHold = (frame: Frame) => {
    holdRef.current = frame;
    setHoldState(frame);
  };
  const changeHold = (frame: Frame) => {
    proved.current = false;
    likely.current = [];
    setHold(frame);
  };
  const family = familyOf(groupMeta);

  // ─── an attempt ───

  const { gyro, supported } = useGyro();
  /** This attempt's turns as the cube reports them: read again when the hold turns out to be another. */
  const turns = useRef<{ move: string; at: number }[]>([]);
  /** Highest written move already drawn this attempt. */
  const drawn = useRef(-1);
  const cube = useSmartCube({
    onMove: (move, timestamp) => {
      // in the list the turns belong to it (its own "try it" listens for itself)
      if (choosingRef.current) return;
      if (!turns.current.length && isWakingTurn()) return;
      // an attempt has just ended and the next is not set up: kept for that one
      if (moveBuffer.capture(move, timestamp)) return;
      if (feed(move, timestamp)) moveBuffer.ended();
    },
  });
  /**
   * Drawn turn by turn as the cube reports it when the gyroscope turns the
   * picture (the hands' own rotations then come from there); else written move
   * by written move: an M as an M, a rotation as a rotation, a slip not at all.
   */
  const live = gyro && supported && cube.connected;

  const arm = () => {
    reset();
    setTarget(alg, orientation);
    drawn.current = -1;
    view.reset();
    if (live) {
      const before = toFaceTurns(fullTokens.slice(0, from).join(" ")).moves.length;
      const rest = toFaceTurns(fullTokens.join(" ")).moves.slice(before);
      view.setSetupAlgorithm(invert(rest).map(formatMove).join(" "), "");
    } else {
      const setup = buildCaseSetupAlg(partText(fullTokens, { from, to }).toTheEnd);
      if (setup) view.setSetupAlgorithm(setup, "");
    }
  };
  /** The bottom four times does what the button says: at rest only the turns named, or back to the whole. */
  const asked = useRef({ gesture: createRetryGesture(), hold }).current;
  const changePart = () => {
    changeHold(asked.hold);
    if (part) {
      moveBuffer.clear();
      setPart(null);
    } else if (offer) startPart(offer.part, offer.at);
    else again();
  };
  /** One turn of the cube into the attempt. True: it was the last one. */
  const feed = (move: string, at: number): boolean => {
    if (asked.gesture.push(move, at)) {
      if (inBlock && blockDone) afterBlock();
      else if (turns.current.length < GESTURE_TURNS) changePart();
      else {
        // begun already: once more from the start
        changeHold(asked.hold);
        again();
      }
      return true;
    }
    turns.current.push({ move, at });
    const moves = turns.current.map((m) => m.move);
    const next = followHold({ notation: alg, orientation, moves, current: holdRef.current, proved: proved.current, likely: likely.current });
    const submit = (m: { move: string; at: number }) => {
      submitCubeMove(heldMove(m.move, next), m.at);
      if (live) view.addMove(heldMove(m.move, next));
    };
    if (next.id === holdRef.current.id) submit({ move, at });
    else {
      setHold(next);
      proved.current = false;
      arm();
      turns.current.forEach(submit);
    }
    return sequenceProgress(alg, sequenceTarget(null, orientation), moves.map((m) => heldMove(m, next)))?.complete ?? false;
  };

  useEffect(() => {
    turns.current = [];
    asked.hold = holdRef.current;
    asked.gesture.arm(holdWithin(holdRef.current, orientation).face.D);
    if (choosing || !alg) return reset();
    arm();
    // Turns made while the attempt before was ending belong to this one. Those
    // after its end wait for the one after it.
    moveBuffer.flush((move, timestamp) => !feed(move, timestamp));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant?.id, alg, from, round, choosing, cube.connected, live]);

  const again = () => {
    moveBuffer.clear();
    setRound((r) => r + 1);
  };

  // ─── learning a case ───

  const coachBlock = inBlock ?? (focusCase ? drillBlockOf(group, focusCase) : null);
  const blockDone = useBlockDone(coachBlock);
  const spec = coachBlock ? blockSpec(coachBlock) : null;
  const learn = spec?.type === "drill" && !blockDone ? spec.learn : undefined;
  /** Looked at the turns in this round, although they were hidden. */
  const [peeked, setPeeked] = useState<number | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hidden = useMemo(() => !!learn && hiddenNext(learn, blockTries(coachBlock!)), [learn, coachBlock, round, cases]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const readSoFar = useMemo(() => (learn ? blockTries(coachBlock!).filter((t) => !t.wrong).length : 0), [learn, coachBlock, round, cases]);
  const fromMemory = hidden && peeked !== round;
  const masked = learn ? fromMemory : maskMoves;

  // ─── the end of an attempt ───

  const [last, setLast] = useState<Last | null>(null);
  const currentCaseName = currentCase?.name;
  const practised = `${group}|${currentCaseName}|${from}`;
  // By the end time and not by a flag: a whole attempt can be replayed from the
  // buffer in one render, and its phases before the end are then never seen.
  const recordedEnd = useRef<number | null>(null);
  useEffect(() => {
    if (state.phase !== "done" || !currentCase || !variant || state.startTime === null || state.endTime === null) return;
    if (recordedEnd.current === state.endTime) return;
    recordedEnd.current = state.endTime;

    const ms = Math.round(state.endTime - state.startTime);
    const progress = state.target ? sequenceProgress(state.targetNotation, state.target, state.moveLog.map((m) => m.move)) : null;
    const trace = readTurns(alg, state.moveLog.map((m) => ({ move: m.move, at: m.timestamp })), orientation);
    const wrong = progress?.hadErrors ?? false;
    proved.current = true;
    likely.current = [holdAfter(alg, holdRef.current, orientation)];
    setLast({ key: practised, name: nameOf(group, currentCase.name), ms, wrong });

    if (part) {
      saveTrainerAttempt({
        id: crypto.randomUUID(),
        endedAt: Date.now(),
        type: "alg-part",
        slot: group,
        caseName: currentCase.name,
        face: holdRef.current.face.D as Face,
        frameId: holdRef.current.id,
        scramble: "",
        moves: turns.current.map((m) => ({ move: m.move, timestamp: m.at, relativeMs: m.at - turns.current[0].at, phase: "active" as const })),
        moveCount: state.moveLog.length,
        timeMs: ms,
        execMs: ms,
        targetLength: 0,
        optimalLength: 0,
        overhead: 0,
        passed: !wrong,
        virtual: true,
        isDNF: false,
        cube: activeCubeId(),
      });
    } else {
      const attempt = { time: ms / 1000, hadErrors: wrong, source: "training" as const, cube: activeCubeId(), ...(trace && { turns: trace }), ...(fromMemory && { memory: true as const }), ...(versus && inVersus && { versus: inVersus === "mine" ? versus.other : versus.mine, at: Date.now() }) };
      if (activeSubgroupId) recordSubgroupAttempt(group, activeSubgroupId, currentCase.name, variant.id, attempt);
      else recordAttempt(group, currentCase.name, variant.id, attempt);
      reload();
    }
    coachProgressChanged();
    if (trackingEnabled && !part) setCentres(finalOrientationAfterAlg(alg, orientation));

    const timer = setTimeout(() => {
      if (part) {
        const clean = part.clean + (wrong ? 0 : 1);
        setPart(clean >= PART_TIMES ? null : { ...part, clean });
      } else if (versus) setVersus({ ...versus, clean: versus.clean + (wrong || !inVersus ? 0 : 1), wrong: wrong && !!inVersus });
      else setCaseIdx((i) => (i + 1) % Math.max(selectedCases.length, 1));
      setRound((r) => r + 1);
    }, NEXT_AFTER_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.startTime, state.endTime, currentCaseName, variant?.id, group, activeSubgroupId]);

  // Written moves are drawn as they are completed (not `live`). Worked out
  // here and not taken from selectCurrentProgress: that is null in the very
  // render in which the last one is done.
  const progress = useMemo(
    () => (state.target ? sequenceProgress(state.targetNotation, state.target, state.moveLog.map((m) => m.move)) : null),
    [state.targetNotation, state.target, state.moveLog]
  );
  const leading = useMemo(() => tokens.length - stripLeadingRotations(tokens).length, [tokens]);
  useEffect(() => {
    if (!progress || live) return;
    // a rotation at the start is a word about holding it; the case is drawn without
    for (const i of doneTokens(progress)) if (i > drawn.current && i >= leading) view.addMove(tokens[i]);
    drawn.current = Math.max(drawn.current, ...doneTokens(progress));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress?.done, state.target]);

  // ─── how it goes ───

  const times = useMemo(() => attemptsForSource(variant?.times ?? [], "training"), [variant?.times]);
  const [solved, setSolved] = useState<{ key: string; traces: TurnTrace[] } | null>(null);
  const solvedKey = `${group}|${currentCaseName}|${variant?.alg}`;
  useEffect(() => {
    if (choosing || !currentCaseName || !variant) return;
    if (group !== "oll" && group !== "pll") return setSolved({ key: solvedKey, traces: [] });
    return readSolveTraces(group, currentCaseName, variant.alg, (traces) => setSolved({ key: solvedKey, traces }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solvedKey, choosing]);
  const solveTraces = solved?.key === solvedKey ? solved.traces : null;
  const weak = useMemo(() => weakTurn([...times.flatMap((t) => t.turns ?? []), ...(solveTraces ?? [])], fullTokens.length), [times, solveTraces, fullTokens]);
  // the tries here alone, once there are enough: what was slow in solves may have been the case, not the turn
  const slow = useMemo(() => {
    const here = times.flatMap((t) => t.turns ?? []);
    const s = slowTurn(here, fullTokens);
    return s.state === "few" ? slowTurn([...(solveTraces ?? []), ...here], fullTokens) : s;
  }, [times, solveTraces, fullTokens]);
  /** `solveTraces` null: the solves are still being read, and would say more. */
  const weakShown = solveTraces || weak.state !== "few" ? weak : null;
  const offer = versus ? null : toPractise(fullTokens, weakShown, slow);
  const compare = (other: string) => {
    const own = currentCase && getDefaultVariant(currentCase);
    if (!own) return;
    moveBuffer.clear();
    setLast(null);
    setVersus({ mine: own.id, other, clean: 0, wrong: false });
    setRound((r) => r + 1);
  };
  /** The user's own choice from now on, also in their solves' statistics: the default of the case. */
  const useAlgorithm = (id: string) => {
    if (!currentCase) return;
    updateCase(group, { ...currentCase, byHand: true, algList: currentCase.algList.map((v) => ({ ...v, isDefault: v.id === id })) });
    setVersus(null);
    setVariantOverride(null);
    reload();
  };
  const startPart = (p: Part, at: number) => {
    moveBuffer.clear();
    proved.current = false;
    setPart({ ...p, at, clean: 0 });
  };
  useEffect(() => {
    if (!partWanted || !solveTraces || state.phase === "active") return;
    setPartWanted(false);
    if (weak.state !== "slip" && weak.state !== "stall") return;
    const p = partAround(fullTokens, weak.at);
    if (isRealPart(fullTokens, p)) startPart(p, weak.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partWanted, solveTraces, weak]);

  useEffect(() => {
    if (partAt === null || choosing || state.phase === "active") return;
    setPartAt(null);
    const p = partAround(fullTokens, partAt);
    if (partAt < fullTokens.length && isRealPart(fullTokens, p)) startPart(p, partAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partAt, choosing, fullTokens]);

  // the coach's drill: one slowly, one fast, and so on
  const pace = coachBlock && !part && !learn ? drillPace(coachBlock) : null;
  /** What kept the last fast one from counting; "": it counted, or the first ones still show how fast. */
  const over =
    pace === "slow" && last?.key === practised && spec?.type === "drill"
      ? last.wrong
        ? "A wrong turn."
        : blockTries(coachBlock!).length > (spec.first ?? 0) && last.ms > spec.maxMs
          ? `${judgedTime(last.ms, spec.maxMs)}. Under ${markTime(spec.maxMs)} counts.`
          : ""
      : "";
  /** The last one that counted, in a block of the coach, in the words of the other drills; null: it only shows how fast, or was slow on purpose. */
  const verdict = ((): { passed: boolean; why: string } | null => {
    if (spec?.type !== "drill" || part || learn || last?.key !== practised) return null;
    const done = blockTries(coachBlock!).length;
    if (!done || !isFast(spec, done - 1)) return null;
    if (last.wrong) return { passed: false, why: "A wrong turn." };
    if (done <= (spec.first ?? 0)) return null;
    return last.ms > spec.maxMs ? { passed: false, why: `Under ${markTime(spec.maxMs)} counts.` } : { passed: true, why: "" };
  })();
  // the result first, then what comes: one sentence each, and none after a pass
  useEffect(() => {
    if (pace) say([over, pace === "slow" ? "Now slowly." : "Now fast."].filter(Boolean).join(" "), over ? "missed" : undefined, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pace]);
  // learning: only when the turns go or come back
  const wasHidden = useRef(false);
  useEffect(() => {
    if (learn && hidden !== wasHidden.current) say(hidden ? "Now from memory." : "A wrong turn. Read it once more.", undefined, true);
    wasHidden.current = hidden;
  }, [learn, hidden]);

  // ─── on screen ───

  if (choosing)
    return (
      <CaseLibrary
        group={group}
        meta={groupMeta}
        hold={hold}
        subgroup={activeSubgroup}
        cases={cases}
        ticked={ticked}
        onGoTo={goTo}
        onChanged={reload}
        onPractise={practiseNow}
        onStart={() => {
          if (focusCase) leaveCase();
          setFocusCase(null);
          setVariantOverride(null);
          setLibrary(false);
        }}
      />
    );

  const active = state.phase === "active";
  const recede = active ? "opacity-25 hover:opacity-100 focus-within:opacity-100" : "";
  const bottomSide = cube.connected ? holdWithin(hold, orientation).face.D : null;
  const partName = part && `turns ${turnNumber(fullTokens, part.from)} to ${turnNumber(fullTokens, part.to)}`;
  // slowly, or learning it: a clock would only ask for hurry
  const noClock = !!learn || (pace !== null && (active ? pace === "slow" : pace === "fast"));
  // its time stays until the next first turn; with one case only when it is this one's
  const shownLast = last && (last.key === practised || (!part && selectedCases.length > 1)) ? last : null;

  return (
    <div className={`${PAGE} ${SCREEN} pb-4`} data-testid="algorithm-drill">
      {inBlock ? (
        <SessionLine block={inBlock} turning={active && !blockDone} bottom={bottomSide} />
      ) : (
      <header className={`flex flex-wrap items-center gap-2 ${recede}`}>
        <GroupSelect group={group} onPick={(g) => goTo(g, null)} />
        {groupMeta?.hasSubgroups && (
          <select aria-label="Folder" className={SELECT} value={activeSubgroupId ?? ""} onChange={(e) => goTo(group, e.target.value)}>
            {groupMeta.subgroups?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        {(group === "oll" || group === "pll") && <ExerciseSelect kind={group} exercise="algorithm" onPick={(e) => e && onExercise(e)} />}
        <div className="ml-auto flex items-center gap-2">
          <button className={QUIET} onClick={() => setLibrary(true)}>
            <ListChecks size={16} /> Choose cases
          </button>
          <button className={QUIET} onClick={() => setShowOptions(true)}>
            <SlidersHorizontal size={16} /> Options
          </button>
        </div>
      </header>
      )}

      {!inBlock && focusCase && (
        <div className={active ? "invisible" : ""}>
          <GoOnLine block={drillBlockOf(group, focusCase)} />
        </div>
      )}

      <div className={`mt-6 ${inBlock ? SETUP : "flex flex-col gap-3"}`}>
        <div className={`flex flex-wrap gap-x-4 gap-y-1 ${inBlock ? "min-h-11 items-center" : "items-baseline"} ${recede}`}>
          <h1 className="text-[28px] font-semibold leading-tight">
            {nameOf(group, currentCase.name)}
            {partName && `, ${partName}`}
          </h1>
          {!focusCase && selectedCases.length > 1 && (
            <p className="text-[15px] text-gray-400 tabular-nums">
              {caseIdx + 1} of {selectedCases.length}
            </p>
          )}
          {inBlock && cube.connected && !active && <HoldLabel frame={holdWithin(hold, orientation)} known={!!last} />}
          {!inBlock && (
            <button className={`${QUIET} -mx-3`} onClick={() => {
              setShowPlayback(true);
              setPeeked(round);
            }}>
              <Play size={16} /> Show me how
            </button>
          )}
          {focusCase && !inBlock && ticked > 0 && (
            <button
              className={QUIET}
              onClick={() => {
                leaveCase();
                setFocusCase(null);
                setVariantOverride(null);
              }}
            >
              Back to your {ticked === 1 ? "case" : `${ticked} cases`}
            </button>
          )}
        </div>
        <div className={`${inBlock ? "" : "[--scramble-size:1.75rem] sm:[--scramble-size:2.5rem] sm:min-h-[4rem]"} -ml-1.5 max-w-full [&_.scramble-layout]:flex-row! [&_.scramble-layout]:items-start! [&_.scramble-layout]:justify-start! [&_.scramble-display]:flex-none! [&_.scramble-display]:max-w-[calc(100%-3.5rem)]! [&_.scramble-card]:px-0! [&_.act-sequence::part(moves)]:justify-start! [&_.act-sequence::part(undo)]:justify-start! [&_.act-sequence::part(undo-label)]:normal-case!`} data-testid="algorithm">
          <MoveSequenceDisplay
            kind="alg"
            moves={tokens}
            progress={selectCurrentProgress(state)}
            tracking={selectTracking(state)}
            arrowTarget={() => cubeRef.current?.arrowTarget()}
            onTooFarOff={again}
            showMaskToggle={learn ? hidden : !inBlock}
            maskMoves={masked}
            onToggleMask={learn ? () => setPeeked(hidden && peeked !== round ? round : null) : toggleMaskMoves}
            completeText=""
          />
        </div>
        {cube.connected && !inBlock && (
          <div className={active ? "invisible" : ""}>
            <HoldLabel frame={holdWithin(hold, orientation)} />
          </div>
        )}
      </div>

      <div className={`mt-6 ${SIDES}`}>
        <div className="flex min-w-0 flex-col gap-6" data-testid="panel" data-phase={state.phase}>
          <div>
            {!cube.connected ? (
              <NoCube lost={null} virtual error={cube.error} onConnect={() => void cube.connect()} />
            ) : noClock ? null : active || state.phase === "done" ? (
              <SolveClock startTime={state.startTime} endTime={state.endTime} running={active} />
            ) : versus ? null : shownLast ? (
              <StillClock ms={shownLast.ms} />
            ) : learn || pace ? null : (
              <p className="text-[22px] max-w-[36ch] text-gray-200">{partWanted ? "Looking in your solves for the turn it goes wrong at." : `${part ? "Do these turns again and again." : "Do the algorithm."} Your first turn starts the time.`}</p>
            )}
            {verdict && cube.connected && !active && !versus && (
              <div className="mt-5" data-testid="verdict">
                <p className="flex items-center gap-2 text-[28px] font-semibold leading-tight text-white">
                  {verdict.passed ? <Check size={28} strokeWidth={3} style={{ color: "var(--insight-fast)" }} aria-hidden /> : <X size={28} strokeWidth={3} style={{ color: "var(--insight-slow)" }} aria-hidden />}
                  {verdict.passed ? "Passed" : "Not passed"}
                </p>
                {verdict.why && <p className="mt-1 text-[22px] leading-snug text-gray-200 tabular-nums">{verdict.why}</p>}
              </div>
            )}
            {cube.connected && pace && !active && !versus && <p className="mt-3 text-[28px] font-semibold leading-tight text-white" data-testid="pace">{pace === "slow" ? "Now slowly, without a stop." : "Now fast. This one counts."}</p>}
            {cube.connected && !active && !versus && !verdict && !learn && shownLast && (selectedCases.length > 1 || shownLast.wrong) && (
              <p className="mt-3 text-[18px] text-gray-300" data-testid="last">
                {selectedCases.length > 1 ? `${shownLast.name}${shownLast.wrong ? ", with a wrong turn" : ""}` : "With a wrong turn"}
              </p>
            )}
            {active && (
              <div className="mt-6">
                <NextButton label="Again" onClick={again} bottom={inBlock && blockDone ? null : bottomSide} />
              </div>
            )}
          </div>
          {learn && !active && cube.connected && (
            <p className="text-[22px] max-w-[40ch] text-pretty text-gray-200" data-testid="lesson">
              {fromMemory
                ? "Now from memory. Stuck? The eye shows the turns, then this try does not count as passed."
                : hidden || readSoFar >= READ_FIRST || learn === "again"
                  ? "Read it once more. After one without a mistake it is hidden again."
                  : `Read it and turn it slowly. ${readSoFar} of ${READ_FIRST} without a mistake, then the turns are hidden.`}
            </p>
          )}
          {versus && pair[0] && pair[1] ? (
            <div className={active ? "invisible" : ""}>
              <CompareRound mine={pair[0]} other={pair[1]} clean={versus.clean} wrong={versus.wrong} onUse={() => useAlgorithm(versus.other)} onEnd={() => setVersus(null)} />
            </div>
          ) : part ? (
            <div className={`flex flex-col items-start gap-3 ${active ? "invisible" : ""}`} data-testid="part">
              <p className="text-[22px] max-w-[40ch] text-pretty text-gray-200">
                {part.clean === 0 ? `${PART_TIMES} times without a wrong turn, then the whole algorithm.` : `${part.clean} of ${PART_TIMES} without a wrong turn. Then the whole algorithm.`}
              </p>
              <NextButton
                label="The whole algorithm now"
                onClick={() => {
                  moveBuffer.clear();
                  setPart(null);
                }}
                bottom={inBlock && blockDone ? null : bottomSide}
              />
            </div>
          ) : (
            <div className={`flex flex-col gap-8 ${active ? "invisible" : ""}`}>
              {!learn && <DrillResults key={variant.id} bare={!!inBlock} times={times} alg={variant.alg} weak={weakShown} slow={slow} withSolves={!!solveTraces?.length} onPart={startPart} bottom={(inBlock && blockDone ? null : bottomSide) ?? undefined} />}
              {(!inBlock || learn === "new") && (group === "oll" || group === "pll") && <HowItLooks key={currentCase.name} kind={group} name={currentCase.name} alg={variant.alg} open={learn === "new" && window.matchMedia("(min-width: 1024px)").matches} />}
              {(group === "oll" || group === "pll") && !coachBlock && currentCase.algList.length > 1 && (
                <CompareChooser
                  key={`${currentCase.name}|${variant.id}`}
                  variants={currentCase.algList}
                  mine={getDefaultVariant(currentCase) ?? variant}
                  onCompare={compare}
                  onPractise={(id) => {
                    leaveCase();
                    setFocusCase(currentCase.name);
                    setVariantOverride({ caseName: currentCase.name, variantId: id });
                  }}
                />
              )}
            </div>
          )}
        </div>
        <DrillCube
          only={!!inBlock}
          cubeRef={cubeRef}
          flatCubeRef={flatCubeRef}
          viewPrefs={viewPrefs}
          hold={hold}
          visualization={displayConfig.cubeVisualization}
          {...resolveStickeringProps(displayConfig.stickering)}
          cameraLatitude={displayConfig.cameraLatitude}
          cameraLongitude={displayConfig.cameraLongitude}
        />
      </div>

      {showPlayback && (
        <PaintedFor hold={hold}>
          <AlgPlaybackModal title={nameOf(group, currentCase.name)} subtitle={variant.name} alg={variant.alg} {...resolveStickeringProps(displayConfig.stickering)} onClose={() => setShowPlayback(false)} />
        </PaintedFor>
      )}
      {showOptions && (
        <DrillOptions
          bottom={family && (bottomColour(family) as Face)}
          onBottom={(face) => {
            if (family) setBottomColour(family, face);
            changeHold(frameForBottom(face));
            again();
          }}
          viewPrefs={viewPrefs}
          centres={{
            on: trackingEnabled,
            toggle: () => {
              keep(trackingStorageKey(group), String(!trackingEnabled));
              setTrackingEnabled(!trackingEnabled);
              setCentres(identityOrientation());
              again();
            },
            reset: () => {
              setCentres(identityOrientation());
              again();
            },
          }}
          cubeName={cube.connected ? (cube.deviceName ?? "Smart cube") : null}
          onDisconnect={() => void cube.disconnect()}
          onClose={() => setShowOptions(false)}
        />
      )}
    </div>
  );
}

/** The cases of a group, or of one of its folders; none while a folder is still to be chosen. */
function casesIn(group: AlgGroup, subgroup: string | null): AlgorithmCase[] {
  const meta = getGroupMeta(group);
  if (!meta?.hasSubgroups) return loadAlgGroup(group);
  return subgroup && meta.subgroups?.some((s) => s.id === subgroup) ? getSubgroupCases(group, subgroup) : [];
}
