/**
 * TrainersPage — the skill trainers (cross, XCross, pairs, F2L slots, Roux
 * blocks / CMLL / EOLR / LSE, ZZ EOLine / EOCross / blocks) on cubecore.
 *
 * Built for someone with both hands on the cube, half a metre away. Each state
 * answers one question (docs/coach/02-design.md): scrambling — which turn is
 * next and how do I hold it; planning — how much time; turning — only the
 * time; done — passed or not, why, and one thing to do differently.
 *
 * 1. A case comes from cubecore's solver worker with a KNOWN exact optimal
 *    length (stageScramble), or at random for the level-less drills (F2L
 *    slots, CMLL). The scramble goes FROM THE CUBE'S CURRENT STATE — the
 *    app-wide SmartCubeSession's, so it's right whatever happened on other
 *    pages — to the case: no need to solve the cube between attempts.
 *    "On the screen only" skips the scramble: the moves you make are played
 *    onto the case shown.
 * 2. Scrambled = planning. The first turn starts the execution, and it ends
 *    the moment the practised step is done — not when the whole cube is.
 * 3. The verdict, against the pass mark (logic/crossTraining). The next
 *    scramble is already up: scrambling it is what moves on. After a miss in
 *    plan mode that is the same case once more, with the one thing to do
 *    differently; four turns of the bottom face ask for another one instead.
 *    After a pass they bring the same case back.
 *
 * One hold at a time (logic/crossTraining/grip): the scramble's letters, the
 * drawn cube and the words all come from `hold`.
 *
 * The next case never depends on the last attempt: finishing first queues the
 * next case, then analyses and saves, and neither may throw into the loop.
 *
 * "Cross + first pair" and "Cross + two pairs" are one attempt up to the last
 * pair; where the cross ended and each pair began is read from its turns
 * afterwards (logic/crossTraining/firstPair).
 *
 * "Cross + one corner" and "Cross + corner and edge" end with a question: where is
 * the piece now (logic/crossTraining/follow)? From the first turn on the drawn
 * cube is grey, and the answer, given with the cube, brings the picture back.
 * These, the first pair and two pairs are steps to climb (crossTraining/climb).
 *
 * The big cube can show another position for a moment (`peek`): where the piece
 * was, or the place in a better way to look at. The next turn ends that.
 *
 * Four turns of the bottom do what the page's button says (practice/NextButton):
 * "Skip" while scrambling and while turning, "Help" while planning, the same
 * scramble or another one after a try (logic/crossTraining/retryGesture).
 *
 * In a block of the coach nothing is around it: no choices, no progress, only
 * the block's line (practice/SessionLine) and the way out.
 *
 * A try is only judged with one fact. What there is to learn comes from many
 * (logic/crossTraining/habits): after every tenth, and on request.
 *
 * Without a cube there is no scramble to show: the page says what to do
 * (NoCube) and keeps the case it had for when the cube is back.
 */

import { CUBE_ROOM, PAGE, REST, SCRAMBLE, SCREEN, SCREEN_AND_MORE, SETUP, cubeSide } from "../components/practice/layout";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  type Frame,
  type Move,
  type State,
  FRAMES,
  applyMoves,
  buildMask,
  decodeState,
  encodeState,
  formatAlg,
  isSolved,
  parseAlg,
  solvedState,
  statesEqual,
  toFaceTurns,
  unreframe,
  view as viewOf,
} from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { CMLL_CASES, cmllCaseState, recognizeCmll } from "@wodzik/cubecore/roux";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import type { TrainerRequest } from "../services/trainerNav";
import { openCrossSolves } from "../services/crossSolves";
import type { LengthChoice } from "../logic/crossTraining/crossSolves";
import { isWakingTurn } from "../services/wakingTurns";
import { activeCubeId } from "../services/cubeRegistry";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { coachSolves, rowOfSolve } from "../services/coachData";
import { blockAttempts, blockHow, coachProgressChanged, todaysBlock } from "../services/coachPlan";
import { afterBlock } from "../services/session";
import { type CoachedSolution, canCoach, coachCross } from "../services/crossCoach";
import { algsOf } from "../logic/solveCases";
import { holdOfTry, scrambledIn } from "../services/gyroOrientation";
import { playTrainerSound } from "../services/trainerSounds";
import { say } from "../services/voice";
import { deleteTrainerAttempt, getTrainerAttempts, saveTrainerAttempt } from "../services/trainerStore";
import { collapseIdenticalMoves, collapseToStm, oneFaceAtATime } from "../logic/moveReduction";
import { frameQuaternion, heldAlg } from "../logic/frameView";
import { BOTTOM_COLOURS, FAMILIES, TRAINERS, type TrainerDef, f2lKeep, frameForBottom, llCase, trainerById } from "../logic/trainerCatalog";
import { CROSS_TYPES, entryOf, leftAt } from "../services/trainerEntry";
import { forBlock, requested } from "../logic/crossTraining/block";
import { passesThrough, unchecked } from "../logic/crossTraining/doneWatch";
import { longestPause, timing } from "../logic/crossTraining/execution";
import { crossPart, firstWait, isXCross, readPairs, tighterWait } from "../logic/crossTraining/firstPair";
import { type Habit, costlyKind, habits, telling } from "../logic/crossTraining/habits";
import { arrive, climbTo, exerciseBeside } from "../logic/crossTraining/climb";
import { type FollowChoice, NEAR_UP_TO, chooseFollow, followRecord, follows, readFollowing } from "../logic/crossTraining/follow";
import type { SituationId } from "../logic/crossTraining/situations";
import { holdFrame, regrip } from "../logic/crossTraining/grip";
import { canMix } from "../logic/crossTraining/mixed";
import { advice, passes, rushed, verdict } from "../logic/crossTraining/passMark";
import { type TrainMode, canPlan } from "../logic/crossTraining/planning";
import { changeText, inScope, stepChange, stepResults, stepText } from "../logic/crossTraining/progression";
import { type Flow, type FlowSays, flowAfter, flowTask, startFlow } from "../logic/crossTraining/fingers";
import { type StopStory, stopStory } from "../logic/crossTraining/stops";
import { AFTER_CROSS } from "../logic/crossTraining/inSolves";
import { type ShortOptions, shortScramble } from "../logic/crossTraining/shortScramble";
import { FULL_LENGTH, afterSlip, untilStill } from "../logic/crossTraining/scrambling";
import { GESTURE_GAP_MS, aroundGesture, createRetryGesture } from "../logic/crossTraining/retryGesture";
import {
  type Difficulty,
  type TrainerSettings,
  autoState,
  currentLevel,
  difficultyOf,
  drawLevel,
  fixedLevel,
  pairWait,
  planLimit,
  readSettings,
  secondWait,
  trainModeOf,
  variantOf,
} from "../logic/crossTraining/settings";
import { TURN_ALLOWANCE_MS } from "../logic/insights/types";
import { useSmartCube } from "../hooks/useSmartCube";
import { useRotationCounting } from "../hooks/useRotationCounting";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { CubeVisualisation, type CubeVisualisationRef } from "../components/CubeVisualisation";
import { MoveSequenceDisplay } from "../components/MoveSequenceDisplay";
import { FollowOnCube } from "../components/player/FollowOnCube";
import { TrainerReview, type TrainerReviewRequest } from "../components/TrainerReview";
import { type SeenIdea, edgesOnly } from "../logic/crossTraining/seen";
import { drawDrill } from "../logic/crossTraining/ideaDrill";
import { DRILL_OF, DRILL_TEXT, DRILL_TYPE, type DrillHelp, type DrillIdea, isDrill } from "../logic/crossTraining/ideaText";
import { afterDrill, drillAsk, drillRecord, drillWay, missingIdea } from "../logic/crossTraining/ideaTry";
import { type CrossMoveAnalysis, type FollowRequest, TrainerSummary } from "../components/TrainerSummary";
import { GoOnLine, SessionLine, useBlockDone } from "../components/practice/SessionLine";
import { ANOTHER_CASE, NextButton, SAME, SAME_CASE } from "../components/practice/NextButton";
import { reviewContext } from "../logic/trainerReview";
import { Ways } from "../components/crossTraining/CoachedWay";
import { type PlayedWay, useWayPlayer } from "../components/crossTraining/useWayPlayer";
import { GlassWays, glassOf } from "../components/crossTraining/GlassCross";
import { type WaysBeside, turnsOf } from "../logic/crossTraining/beside";
import { FollowPlan, FollowQuestion } from "../components/crossTraining/Follow";
import { Named } from "../components/practice/Named";
import { IdeaLesson } from "../components/crossTraining/IdeaLesson";
import { HoldLabel } from "../components/crossTraining/HoldLabel";
import { type Lost, NoCube } from "../components/crossTraining/NoCube";
import { PlanClock, SolveClock } from "../components/crossTraining/Clocks";
import { TrainerOptions } from "../components/crossTraining/TrainerOptions";
import { InSolves } from "../components/crossTraining/InSolves";
import { TrainerProgress } from "../components/crossTraining/TrainerProgress";
import { QUIET, SECONDARY, SELECT } from "../components/crossTraining/ui";
import { CasesDrill } from "../components/f2lDrills/CasesDrill";
import { F2lResult } from "../components/f2lDrills/F2lResult";
import { Lesson, type LessonRequest } from "../components/f2lDrills/Lesson";
import { type PairRead, easiestPair, mostWasteful, rawOfDrill, readPairs as readF2lPairs } from "../logic/f2lDrills/read";
import { readStops } from "../logic/f2lDrills/stops";
import { slotColours } from "../logic/stepFocus";
import { factText, markText, missedF2l, resultText, stopFact, taskText, trendText } from "../logic/f2lDrills/words";
import { saveCaseTry } from "../services/f2lCases";
import { goodWay, knownWays } from "../services/f2lPatterns";
import type { MoveRecord, SessionConfig } from "../types/session";
import type { TrainerAttempt, TrainerType } from "../types/trainer";

/** What "Steps" lists, the F2L first; the ways into it from the cross are on the page "Cross". */
const STEP_GROUPS = FAMILIES.filter((f) => f.id !== "cross").map(({ id, label }) => ({
  label,
  steps: [...TRAINERS.filter((t) => t.family === id), ...(id === "f2l" ? [trainerById("pair")!, trainerById("xxcross")!] : [])],
}));
const STORAGE_KEY = "nact_trainers";
/** Settings that can change while a coach block runs (of the steps only those of the two ideas do). */
const BLOCK_KEEPS = new Set<string>(["grip", "gripChosen", "hideStickers", "sounds", "autoWait", "autoSecondWait", "repeat", "climbs", "autoSteps"]);
/** The last request opened: App keeps handing it over whenever this page is opened again. */
let handledRequest: TrainerRequest | null = null;
/** The Ladder switch of earlier versions (read once, see crossTraining/settings). */
const LADDER_STORAGE_KEY = "nact_trainer_ladder";
const OPTIMAL_SOLUTIONS_SHOWN = 8;
/** Analysing an attempt may take this long; then it is saved without. */
const ANALYSIS_MS = 8000;
/** A turn the cube has to send again may come this long after the state report that already holds it. */
const LOST_TURN_MS = 1500;
/** From this cross length on the waits are brought down: length comes first, time second. */
const LONG_ENOUGH = 6;

const TRAINER_CONFIG: SessionConfig = {
  mode: "solve",
  startMethod: ["cube-move"],
  stopMethod: ["stage-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};

function loadSettings(): TrainerSettings {
  try {
    return readSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"), localStorage.getItem(LADDER_STORAGE_KEY) === "true");
  } catch {
    return readSettings(null, false);
  }
}

/** How often the page looks for what stands out. */
const LOOK_EVERY = 10;

/** How long you usually wait before the first (0) or second (1) pair: in your last 20 solves, each wait with its turn (as the trainer counts it). */
function recentWaits(pair: 0 | 1): number[] {
  try {
    return coachSolves()
      .slice(0, 20)
      .flatMap((s) => rowOfSolve(s)?.pairs[pair] ?? [])
      .filter((p) => p.ok)
      .map((p) => p.look + TURN_ALLOWANCE_MS);
  } catch (err) {
    console.error("Trainer: waits", err);
    return [];
  }
}

const ended = (s: string) => (/[.?]$/.test(s) ? s : `${s}.`);

function goalText(def: TrainerDef, variant: string, slots: readonly string[]): string {
  return def.id === "f2l" ? taskText(slots) : def.goal.replace("{v}", variant).replace(/!$/, ".");
}

const LAST_LAYERS = ["cmll", "oll", "pll"] as const;
const byAlgorithm = (type: TrainerType) => type === "cmll" || type === "oll" || type === "pll";
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const within = <T,>(work: Promise<T>, ms: number): Promise<T> =>
  Promise.race([work, sleep(ms).then(() => Promise.reject(new Error("The solver took too long")))]);

// ─── the attempt in play ───

interface Attempt {
  def: TrainerDef;
  variant: string;
  slots: F2LSlot[];
  frame: Frame;
  /** Optimal length it was drawn at (null: no level). */
  level: number | null;
  /** How that length was chosen (null: this very case was asked for). */
  difficulty: Difficulty | null;
  /** The same case once more. */
  retry: boolean;
  /** This very case was wanted, so another scramble must lead to it as well. A drawn one nobody has seen may give way to another. */
  wanted: boolean;
  /** The case: the cube's physical state once the scramble is done. */
  caseState: State;
  /** The scramble, physical moves (empty in case mode). */
  scramble: Move[];
  virtual: boolean;
  caseName?: string;
  /** The piece to follow, and which one is asked for: not said before the cross is done. */
  follow?: FollowChoice;
  /** One of the crosses with an idea: how much is said before the first turn. */
  help?: DrillHelp;
}

/** Another position on the big cube, until the next turn. */
interface Peek {
  state: State;
  frame: Frame;
  mask: ReturnType<typeof buildMask>;
  caption: string;
}

/** A case asked for: an attempt's again, or one from a solve. */
interface WantedCase {
  caseState: State;
  attempt: TrainerAttempt;
  retry: boolean;
  /** The other pieces as well, exactly as they were (a case from a solve). */
  whole?: boolean;
  /** Its solution has been looked at already. */
  hinted?: boolean;
  /** It comes by itself after a miss: nobody is looking for it yet. */
  auto?: boolean;
}

interface Summary {
  attempt: TrainerAttempt;
  analysis: CrossMoveAnalysis[];
  optimalSolutions: string[];
  note: string | null;
  /** After every tenth try: what stands out in the last ones. */
  habits: Habit[];
  /** F2L: its pairs, read (logic/f2lDrills). */
  pairs?: PairRead[];
  /** The kind of cross this was, when that kind keeps costing moves and did so here. */
  costly: SituationId | null;
  /** One of several planned too briefly. */
  short: boolean;
  /** What is known of its stop, from the same turns before. */
  story: StopStory | null;
  /** One of "until it flows": what that says of it. */
  flow: FlowSays | null;
  /** The same case is up next. */
  repeats: boolean;
}

export default function TrainersPage({ request }: { request?: TrainerRequest | null }) {
  if (request?.type === "f2l-case") return <CasesDrill key={request.block?.id} block={request.block?.id ?? null} bottom={request.bottom} first={request.first ?? null} />;
  return (
    <SessionProvider config={TRAINER_CONFIG}>
      <TrainersInner request={request ?? null} />
    </SessionProvider>
  );
}

function TrainersInner({ request }: { request: TrainerRequest | null }) {
  const { state, submitCubeMove, setTarget, confirmManualSetup, signalStop } = useSession();

  // ─── settings ───

  /** The user's own choices (kept), and what is in force: the same, unless a coach block lays its own over them. */
  const [own, setOwn] = useState<TrainerSettings>(loadSettings);
  const ownRef = useRef(own);
  const [block, setBlock] = useState<TrainerRequest | null>(null);
  const settings = useMemo(() => (block ? forBlock(block, own) : own), [block, own]);
  const settingsRef = useRef(settings);
  const setSettings = useCallback((patch: Partial<TrainerSettings>) => {
    // The ref at once: the next case may be drawn before React renders again.
    // A choice made in a block is made about what is practised there, not about what was before it.
    const leaves = blockRef.current && Object.keys(patch).some((k) => !BLOCK_KEEPS.has(k));
    const next = { ...ownRef.current, ...(leaves ? requested(blockRef.current!, ownRef.current) : {}), ...patch };
    ownRef.current = next;
    settingsRef.current = next;
    setOwn(next);
    // Choosing something else to practise ends the block's setup; how it looks and sounds does not.
    if (leaves) {
      blockRef.current = null;
      setBlock(null);
    } else settingsRef.current = blockRef.current ? forBlock(blockRef.current, next) : next;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // not persisted
    }
  }, []);
  const blockDone = useBlockDone(block?.block?.id ?? null);
  const blockRef = useRef(block);
  blockRef.current = block;
  const def = trainerById(settings.type) ?? TRAINERS[0];
  const variant = variantOf(def, settings);
  const difficulty = difficultyOf(def, settings);
  const level = currentLevel(def, settings);
  const trainMode = trainModeOf(def, settings);
  const auto = difficulty === "auto" ? autoState(def, settings) : null;
  const bottom = settings.bottom[def.family];

  const [current, setCurrent] = useState<Attempt | null>(null);
  // Dev only: the case on the screen (encoded) and the turns to it — lets tests check which case a link opened, and scramble it.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __nactTrainerCase?: string | null; __nactTrainerScramble?: string | null };
    w.__nactTrainerCase = current ? (encodeState(current.caseState) ?? null) : null;
    w.__nactTrainerScramble = current ? formatAlg(current.scramble) : null;
  }, [current]);
  const currentRef = useRef(current);
  const [isGenerating, setIsGenerating] = useState(false);
  /** No case came; `wanted`: the one that was asked for. */
  const [genError, setGenError] = useState<{ wanted?: WantedCase } | null>(null);
  const [attempts, setAttempts] = useState<TrainerAttempt[]>(getTrainerAttempts);
  const attemptsRef = useRef(attempts);
  const [summary, setSummary] = useState<Summary | null>(null);
  /** The same turns until they flow (logic/crossTraining/fingers): only while the same case comes again and again. */
  const [flow, setFlowShown] = useState<Flow | null>(null);
  const flowRef = useRef<Flow | null>(null);
  const setFlow = useCallback((f: Flow | null) => {
    flowRef.current = f;
    setFlowShown(f);
  }, []);
  const summaryRef = useRef(summary);
  summaryRef.current = summary;
  const [review, setReview] = useState<(TrainerReviewRequest & { coached?: CoachedSolution[] }) | null>(null);
  /** After cross + first pair only the cross is looked at. One object: the review starts over with a new one. */
  const reviewed = useMemo(() => review && { ...review, attempt: crossPart(review.attempt) }, [review]);
  /** A pair of the F2L just done, to do in fewer turns before the next one comes. */
  const [lesson, setLesson] = useState<LessonRequest | null>(null);
  const [following, setFollowing] = useState<FollowRequest | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [hint, setHint] = useState<WayIn | null>(null);
  const [revealed, setRevealed] = useState<{ way: Pick<WaysBeside, "state" | "frame" | "better" | "shared">; front?: string } | null>(null);
  const [helping, setHelping] = useState(false);
  /** Why this case and not a new one. */
  const [info, setInfo] = useState<string | null>(null);
  /** On the screen only: the next case waits, hidden, for a turn — else its clock would run while the last one is read. */
  const [covered, setCovered] = useState(false);
  const coveredRef = useRef(false);
  /** performance.now() when the case was set up or shown. */
  const [shownAt, setShownAt] = useState(0);
  const shownAtRef = useRef(0);
  /** Since when the case on the cube is planned, once the four turns that ask for help lie in between. */
  const planFrom = useRef<number | null>(null);
  const hintUsedRef = useRef(false);
  /** How much help this case has given: 1 the first move, 2 a solution. */
  const helpShown = useRef(0);
  /** The case more help was asked for while the first was still on its way. */
  const moreHelp = useRef<Attempt | null>(null);
  const viewPrefs = useCaseViewPrefs(def.family === "f2l", "trainer");

  const phaseRef = useRef(state.phase);
  phaseRef.current = state.phase;

  // ─── how it is held ───

  const solveFrame = current?.frame ?? frameForBottom(bottom);
  const virtual = current?.virtual ?? settings.virtual;
  const scrambling = !virtual && (state.phase === "setup" || state.phase === "idle");
  const hold = holdFrame(scrambling ? "scramble" : "solve", settings.grip, solveFrame);
  const turned = !virtual && regrip(holdFrame("scramble", settings.grip, solveFrame), solveFrame) !== "";

  // ─── the cube on screen ───

  const cubeRef = useRef<CubeVisualisationRef>(null);
  const flatCubeRef = useRef<CubeVisualisationRef>(null);
  const holdRef = useRef(hold);
  const shownState = useRef<State>(solvedState());
  const peekRef = useRef<Peek | null>(null);
  const [peek, setPeek] = useState<Peek | null>(null);
  /** The two ways of the last cross on see-through cubes: by themselves until the cube is turned, and whenever one is played. */
  const [glass, setGlass] = useState<WaysBeside | null>(null);
  const [glassAlone, setGlassAlone] = useState(false);
  const draw = (s: State, frame: Frame) => {
    cubeRef.current?.setState(s);
    flatCubeRef.current?.setState(viewOf(s, frame));
  };
  /** null: back to the cube as it is. */
  const showPeek = useCallback((p: Peek | null) => {
    if (!p && !peekRef.current) return;
    peekRef.current = p;
    setPeek(p);
    draw(p?.state ?? shownState.current, p?.frame ?? holdRef.current);
  }, []);
  // The 3D cube takes the cube's own moves and is turned as a whole; the flat one can't be turned, so it gets the cube as held.
  const view = useMemo(
    () => ({
      setState: (s: State) => {
        shownState.current = s;
        if (!peekRef.current) draw(s, holdRef.current);
      },
      addMove: (move: string) => {
        shownState.current = applyMoves(shownState.current, move);
        setGlassAlone(false);
        if (peekRef.current) return showPeek(null);
        cubeRef.current?.addMove(move);
        flatCubeRef.current?.addMove(heldAlg(parseAlg(move), holdRef.current));
      },
    }),
    [showPeek]
  );
  // A way played on this cube, in colour what the step is about.
  const showWay = useCallback(
    (way: PlayedWay, s: State) => {
      const a = summaryRef.current?.attempt;
      const c = a ? reviewContext(crossPart(a)) : currentRef.current;
      if (c) showPeek({ state: s, frame: way.frame, caption: way.caption, mask: buildMask(c.def.mask(c.variant, c.slots), way.frame) });
    },
    [showPeek]
  );
  const player = useWayPlayer(cubeRef, flatCubeRef, showWay, peek !== null);
  /** The gesture plays the better way where it has nothing else to do. */
  const playRef = useRef<(() => void) | null>(null);
  const [below, setBelow] = useState<HTMLElement | null>(null);
  useEffect(() => {
    holdRef.current = hold;
    if (!peekRef.current) flatCubeRef.current?.setState(viewOf(shownState.current, hold));
  }, [hold]);

  // ─── moves ───

  /** When the last turns were made — the one before the first turn of an attempt ended its scramble. */
  const turnTimes = useRef<number[]>([]);
  const lastTurnAt = useRef(-Infinity);
  const gesture = useMemo(createRetryGesture, []);
  const lastAttempt = useRef<TrainerAttempt | null>(null);
  /** The gesture between two attempts: what the button there says. Set below, by what is on the page. */
  const pressRef = useRef<() => void>(() => {});
  const repeating = useRef(false);
  const revealRef = useRef<() => void>(() => {});
  /** The gesture during a case, by the time of its last turn: handled below, once the turns are in the log. */
  const [stuck, setStuck] = useState<number | null>(null);

  const handleMove = useCallback(
    (move: string, timestamp: number) => {
      lastTurnAt.current = performance.now();
      turnTimes.current.push(timestamp);
      if (turnTimes.current.length > 400) turnTimes.current.splice(0, 200);
      const again = gesture.push(move, timestamp);
      if (!again && isWakingTurn() && (coveredRef.current || (currentRef.current?.virtual && phaseRef.current === "ready"))) return;
      if (coveredRef.current) {
        // Only the face of the gesture leaves the case covered.
        if (again) pressRef.current();
        else if (move[0] !== currentRef.current?.frame.face.D) revealRef.current();
        return;
      }
      submitCubeMove(move, timestamp);
      // Case mode: the view shows the CASE — fiddling between attempts must not distort it.
      if (!(currentRef.current?.virtual && (phaseRef.current === "done" || phaseRef.current === "idle"))) view.addMove(move);
      if (!again) return;
      if (phaseRef.current === "ready" || phaseRef.current === "active") setStuck(timestamp);
      else pressRef.current();
    },
    [submitCubeMove, view, gesture]
  );
  const cube = useSmartCube({ onMove: handleMove });
  const rotationCounting = useRotationCounting();
  const countRotations = rotationCounting.active ? cube.session : null;
  // The scramble was just turned in the grip the page asks for: that tells the front, which a gyroscope loses in time
  // (as LookaheadPage).
  const scrambledAs = state.phase === "ready" && !virtual ? holdFrame("scramble", settings.grip, solveFrame) : null;
  useEffect(() => {
    if (countRotations && scrambledAs) scrambledIn(countRotations, frameQuaternion(scrambledAs));
  }, [countRotations, scrambledAs]);
  const sessionRef = useRef(cube.session);
  sessionRef.current = cube.session;
  const connectedRef = useRef(cube.connected);
  connectedRef.current = cube.connected;
  /** What the cube was needed for when it disconnected. */
  const [lost, setLost] = useState<Lost | null>(null);

  // A case is there, or its scramble: from now on the gesture is about this one.
  useEffect(() => {
    if ((state.phase === "ready" || state.phase === "setup") && currentRef.current) gesture.arm(currentRef.current.frame.face.D);
  }, [state.phase, covered, current, gesture]);

  // ─── the next case ───

  const setTargetRef = useRef(setTarget);
  setTargetRef.current = setTarget;
  const confirmRef = useRef(confirmManualSetup);
  confirmRef.current = confirmManualSetup;
  const generationSeq = useRef(0);
  /** A case is on its way. It compares with the cube itself before it is shown. */
  const generating = useRef(false);
  /** The practice choice the current case was started for. */
  const startedKey = useRef<string | null>(null);
  /** The last attempt that ended: its case is over. */
  const finished = useRef<Attempt | null>(null);
  /** The case asked for from outside, and the same while it is being set up. */
  const pendingCase = useRef<WantedCase | "new" | null>(null);
  const comingCase = useRef<WantedCase | null>(null);
  useEffect(
    () => () => {
      generationSeq.current++; // left the page: nothing more to set up
      startedKey.current = null;
      pendingCase.current ??= comingCase.current; // mounted again (React's StrictMode): the case asked for still comes first
    },
    []
  );

  /** Show the case and make it ready to solve, without a scramble. */
  const present = useCallback(
    (a: Attempt) => {
      showPeek(null);
      if (a.virtual) view.setState(a.caseState);
      const now = performance.now();
      shownAtRef.current = now;
      setShownAt(now);
      planFrom.current = null;
      setTargetRef.current("");
      confirmRef.current();
    },
    [view, showPeek]
  );
  const cover = (on: boolean) => {
    coveredRef.current = on;
    setCovered(on);
  };
  revealRef.current = () => {
    if (!currentRef.current) return;
    cover(false);
    setSummary(null);
    present(currentRef.current);
  };

  const startNextAttempt = useCallback(
    /** `unlessTurned`: the scramble there is still good, so a turn made meanwhile (somebody is putting it right) keeps it. */
    async (wanted?: WantedCase, afterAttempt = false, unlessTurned = false) => {
      const seq = ++generationSeq.current;
      const turnedAt = lastTurnAt.current;
      const stale = () => generationSeq.current !== seq;
      comingCase.current = wanted ?? null;
      if (!wanted?.retry) setFlow(null);
      if (!connectedRef.current) setLost(null); // asked for something else meanwhile
      generating.current = true;
      setIsGenerating(true);
      setGenError(null);
      // A scramble starts from where the cube is. Without one there is none; when it is back this goes on.
      const noCube = () => {
        if (settingsRef.current.virtual || connectedRef.current) return false;
        currentRef.current = null;
        setCurrent(null);
        generating.current = false;
        setIsGenerating(false);
        return true;
      };
      for (let failures = 0; !stale(); ) {
        if (noCube()) return;
        // Read again each time round: settings may have changed meanwhile.
        const s = settingsRef.current;
        const from = s.virtual ? solvedState() : (sessionRef.current?.state ?? solvedState());
        let next: Attempt;
        try {
          next = await makeCase(s, from, wanted, currentRef.current?.follow?.slot);
        } catch (err) {
          console.error("Trainer: no case", err);
          if (stale()) return;
          if (++failures < 3) {
            await sleep(200 * failures);
            continue;
          }
          setGenError({ wanted });
          generating.current = false;
          setIsGenerating(false);
          return;
        }
        await untilStill(() => lastTurnAt.current, stale);
        if (stale() || noCube()) return;
        if (unlessTurned && lastTurnAt.current !== turnedAt) {
          comingCase.current = null;
          generating.current = false;
          setIsGenerating(false);
          return;
        }
        // The scramble is only good from the state it was made for: the cube was turned meanwhile, so again.
        if (!next.virtual && sessionRef.current && !statesEqual(sessionRef.current.state, from)) continue;

        comingCase.current = null;
        currentRef.current = next;
        setCurrent(next);
        setHint(null);
        setRevealed(null);
        hintUsedRef.current = !!wanted?.hinted;
        helpShown.current = 0;
        generating.current = false;
        setIsGenerating(false);
        shownAtRef.current = performance.now();
        planFrom.current = null;
        // A case someone asked for is wanted now.
        const hide = (!wanted || !!wanted.auto) && next.virtual && connectedRef.current && (afterAttempt || trainModeOf(next.def, settingsRef.current) === "plan");
        cover(hide);
        if (hide) setTargetRef.current("");
        // Already there (the same case asked for twice): nothing to scramble.
        else if (next.virtual || !next.scramble.length) present(next);
        else setTargetRef.current(formatAlg(next.scramble));
        return;
      }
    },
    [present, setFlow]
  );

  // Opened on one case (a solve's cross… — services/trainerNav): its trainer,
  // colour and mode, then that exact case as the first one. The user's own
  // choice of length stays as it is. For a coach block see logic/crossTraining/block.
  const [requestSeq, setRequestSeq] = useState(0);
  useEffect(() => {
    if (!request) return;
    const d = trainerById(request.type);
    if (!d) return;
    // Coming back to this page later must not open the same case again.
    if (handledRequest === request) return;
    handledRequest = request;
    if (request.block?.again && blockRef.current?.block?.id !== request.block.id) return;
    if (request.block) {
      settingsRef.current = forBlock(request, ownRef.current);
      setBlock(request);
    } else setSettings(requested(request, ownRef.current));
    pendingCase.current = !request.caseState ? "new" : {
      caseState: request.caseState,
      retry: false,
      whole: !request.block,
      attempt: {
        type: d.id,
        targetLength: request.level ?? 0,
        frameId: frameForBottom(request.bottom).id,
        slot: request.variant,
        slots: request.slots,
        caseName: request.caseName,
      } as TrainerAttempt,
    };
    setRequestSeq((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  /** Something else is practised now, and its first case may take seconds: the old one is not to be begun meanwhile. */
  const forget = () => {
    if (!currentRef.current) return;
    currentRef.current = null;
    setCurrent(null);
    cover(false);
    setTargetRef.current("");
  };

  // First case, and a new one whenever what's practised changes (or a requested case).
  // "Adapts to you" changes its own length: finish() has the next case under way by then.
  const choiceKey = [def.id, variant, difficulty, difficulty === "fixed" ? level : "", settings.slots.join(), bottom, settings.virtual, settings.virtual ? trainMode : ""].join("|");
  useEffect(() => {
    const pending = pendingCase.current;
    if (pending || startedKey.current !== choiceKey) {
      // Turned away from it: that is giving up too, and the retry gesture has nothing to bring back.
      const a = currentRef.current;
      if (phaseRef.current === "active" && a && startedPlan.current) recordGivenUp(a);
      gesture.disarm();
      lastAttempt.current = null;
      setLesson(null);
    }
    if (pending || startedKey.current !== choiceKey) repeating.current = false;
    if (pending) {
      pendingCase.current = null;
      startedKey.current = choiceKeyOf(settingsRef.current);
      if (!request?.block?.again) {
        setSummary(null);
        forget();
      }
      setInfo(request?.block || pending === "new" ? null : pending.attempt.caseName ? `${pending.attempt.caseName} from your solve` : "The case from your solve");
      void startNextAttempt(pending === "new" ? undefined : pending);
    } else if (startedKey.current !== choiceKey) {
      startedKey.current = choiceKey;
      setSummary(null);
      setInfo(null);
      forget();
      void startNextAttempt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey, requestSeq]);

  // The view follows the real cube from where the scramble starts (case mode: set with the case).
  const targetStart = state.target?.start;
  useEffect(() => {
    if (!currentRef.current?.virtual && targetStart) view.setState(targetStart);
  }, [targetStart, view]);

  // The cube is there (again), "Mark as solved", a state it reports: the same case, from where the cube is now.
  const { resyncs, connected } = cube;
  const cubeSeen = useRef({ resyncs, connected });
  /** The state the cube last reported itself. Kept as it comes: a turn right behind it changes `session.state` at once. */
  const reportedRef = useRef<State | null>(null);
  const session = cube.session;
  useEffect(() => {
    const off = session?.on("state", (e) => {
      if (e.reason !== "move") reportedRef.current = e.state;
    });
    return () => void off?.();
  }, [session]);
  useEffect(() => {
    const before = cubeSeen.current;
    cubeSeen.current = { resyncs, connected };
    const a = currentRef.current;
    const open = a && finished.current !== a ? a : null;
    const phase = phaseRef.current;
    if (before.connected && !connected) {
      // The attempt can't go on: turns from here on are not seen. The case was, so next time it is a repeat.
      const seen = !coveredRef.current && (phase === "ready" || phase === "active");
      if (open && seen) comingCase.current = { ...caseAgain(open), retry: true };
      setLesson(null);
      setLost(open && seen ? "attempt" : open && !open.virtual ? "scramble" : "between");
      return;
    }
    if (connected && !before.connected) {
      setLost(null);
      // A case on the screen has been there to look at all along.
      const same = open && !coveredRef.current ? { ...caseAgain(open), retry: open.retry || open.virtual } : undefined;
      void startNextAttempt(comingCase.current ?? same);
      return;
    }
    // A case on the screen has nothing to do with the cube's state.
    if (resyncs === before.resyncs || !connected || generating.current || a?.virtual || phase === "done") return;
    if (phase !== "active" || !open) return void startNextAttempt(comingCase.current ?? (open ? caseAgain(open) : undefined));
    // A turn got lost on the way: by the turns seen the step is never done, and the clock would run on for ever.
    const reported = reportedRef.current;
    if (!reported) return;
    window.setTimeout(() => {
      if (currentRef.current !== open || phaseRef.current !== "active" || generating.current || passesThrough(open.caseState, moveLogRef.current, reported)) return;
      setInfo("The cube lost a turn, so the same case again");
      void startNextAttempt({ ...caseAgain(open), retry: true });
    }, LOST_TURN_MS);
  }, [resyncs, connected, startNextAttempt]);
  const moveLogRef = useRef(state.moveLog);
  moveLogRef.current = state.moveLog;
  /** The case in play once more; a solution looked at stays looked at. */
  const caseAgain = (a: Attempt): WantedCase => ({ ...sameCase(a), hinted: hintUsedRef.current });

  const retryAttempt = useCallback(
    (a: TrainerAttempt) => {
      const caseState = a.caseState ? decodeState(a.caseState) : null;
      if (!caseState) return;
      setSummary(null);
      setFlow(null);
      repeating.current = false;
      if (said.current?.id !== a.id) said.current = null;
      setInfo(SAID_SAME);
      void startNextAttempt({ caseState, attempt: a, retry: true });
    },
    [startNextAttempt, setFlow]
  );
  /** Not every time: once in a set of ten. */
  const flowedAt = useRef<number | null>(null);
  const newCases = () => attemptsRef.current.filter((a) => a.type === "cross" && !a.retry).length;
  const flowAgain = (a: TrainerAttempt) => {
    flowedAt.current = newCases();
    retryAttempt(a);
    setFlow(startFlow(a));
  };
  /** What to do differently, of the last try: said once more when it is tried again. */
  const said = useRef<{ id: string; text: string } | null>(null);
  // It belongs to the verdict beside it.
  useEffect(() => {
    if (!summary) showPeek(null);
  }, [summary, showPeek]);

  // A dialog took the cube and turned it (useSmartCube captureMoves). A waiting scramble is made again above (resyncs),
  // but an attempt under way no longer matches the cube: the same case again. A case on the screen isn't on the cube.
  const dropMovedAttempt = () => {
    const a = currentRef.current;
    if (phaseRef.current === "active" && a && !a.virtual && !generating.current) void startNextAttempt({ ...caseAgain(a), retry: true });
  };
  /** Back from a dialog over the case: the time spent in it was no planning. */
  const lookAgain = () => {
    if (phaseRef.current !== "ready") return;
    shownAtRef.current = performance.now();
    setShownAt(shownAtRef.current);
    planFrom.current = null;
  };

  /** Whether the attempt under way is one to pass (Plan first). */
  const startedPlan = useRef(false);
  /** Stop in the middle. In plan mode the plan did not work, and that counts, as it does in an F2L block, which asks for something too; in free mode nothing does. */
  const giveUp = () => {
    const a = currentRef.current;
    if (!a || !(planning || f2lMark) || !moveLogRef.current.length) return newCase();
    recordGivenUp(a);
  };

  const newCase = () => {
    repeating.current = false;
    setSummary(null);
    setInfo(null);
    void startNextAttempt();
  };

  // ─── done? ───

  const checked = useRef<{ attempt: Attempt | null; turns: number }>({ attempt: null, turns: 0 });

  const finish = (a: Attempt, moves: MoveRecord[]) => {
    if (finished.current === a) return;
    finished.current = a;
    signalStop("stage-solved", moves.at(-1)!.timestamp);
    const s = settingsRef.current;
    const base = attemptOf(a, moves, trainModeOf(a.def, s), false);
    const flows = flowSays(base);
    if (s.sounds && base.trainMode === "plan") playTrainerSound((flows ? flows.good !== false : base.passed) ? "passed" : "missed");
    if (flows) say(`${flows.head}. ${flows.why}`);
    else if (base.trainMode === "plan" && !base.passed) say(`${verdict(base, s.passMark).why} ${advice(base, s.passMark, false, storyOf(base)) ?? ""}`);
    settle(a, base);
  };

  const flowSays = (a: TrainerAttempt): FlowSays | null => (flowRef.current && a.retry && a.type === "cross" ? flowAfter(flowRef.current, a, settingsRef.current.passMark.maxPauseMs) : null);
  const storyOf = (a: TrainerAttempt) => (a.trainMode === "plan" && !a.idea ? stopStory(a, attemptsRef.current, settingsRef.current.passMark.maxPauseMs) : null);

  /** Given up after the first turn: not passed. */
  const recordGivenUp = (a: Attempt, moves: MoveRecord[] = moveLogRef.current) => {
    if (finished.current === a || !moves.length) return;
    finished.current = a;
    signalStop("stage-solved", moves.at(-1)!.timestamp);
    settle(a, attemptOf(a, moves, trainModeOf(a.def, settingsRef.current), true));
  };

  /** On the cube a case can be looked at from the last turn of the scramble on, the one before `first`. */
  const plannedSince = (first: number) => Math.max(shownAtRef.current, turnTimes.current[turnTimes.current.indexOf(first) - 1] ?? -Infinity);

  const attemptOf = (a: Attempt, moves: MoveRecord[], mode: TrainMode, gaveUp: boolean): TrainerAttempt => {
    const first = moves[0].timestamp;
    const s = settingsRef.current;
    const written = moves.map((m) => m.move);
    const follow = a.follow && followRecord(moves, a.caseState, a.frame, a.follow, gaveUp);
    const moveCount = follow?.crossMoves ?? (a.def.stm ? collapseToStm(written) : collapseIdenticalMoves(oneFaceAtATime(written))).length;
    const times = timing(moves, a.virtual ? shownAtRef.current : (planFrom.current ?? plannedSince(first)));
    const limit = mode === "plan" ? planLimit(a.def, s) : 0;
    // Read now: turns made while the solver works must not leak into this attempt's replay.
    let rotationLog: ReturnType<typeof holdOfTry> = null;
    try {
      const kind = LAST_LAYERS.find((k) => k === a.def.id);
      const algs = kind && a.caseName ? algsOf({ kind, name: a.caseName }) : [];
      if (countRotations) rotationLog = holdOfTry(countRotations, { moves, startTime: first, down: a.frame.face.D, inside: kind || a.def.id === "f2l" ? 0 : moves.length, algs });
    } catch (err) {
      console.error("Trainer: rotations", err);
    }
    const optimalLength = a.level ?? 0;
    const { firstPair, secondPair }: Pick<TrainerAttempt, "firstPair" | "secondPair"> = a.def.pairs && !gaveUp ? readPairs(moves, a.caseState, a.frame, a.def.pairs) : {};
    // The cross is what is measured against the shortest way, and what must not stop.
    const measured = firstPair?.crossMoves ?? moveCount;
    if (firstPair) {
      times.longestPauseMs = longestPause(moves.slice(0, firstPair.crossTurns))?.ms ?? 0;
      if (mode === "plan") {
        firstPair.maxWaitMs = pairWait(s);
        if (secondPair) secondPair.maxWaitMs = secondWait(s);
      }
    }
    if (follow?.crossTurns) {
      times.longestPauseMs = longestPause(moves.slice(0, follow.crossTurns))?.ms ?? 0;
      times.execMs = follow.crossMs!;
    }
    const base: TrainerAttempt = {
      id: crypto.randomUUID(),
      endedAt: Date.now(),
      type: a.def.id,
      face: a.frame.face.D as TrainerAttempt["face"],
      slot: a.variant || undefined,
      slots: a.def.id === "f2l" ? a.slots : undefined,
      targetLength: optimalLength,
      scramble: a.virtual ? "" : formatAlg(a.scramble),
      timeMs: times.execMs,
      moves,
      ...(rotationLog ?? {}),
      moveCount,
      optimalLength,
      overhead: optimalLength && !gaveUp ? measured - optimalLength : 0,
      ...(firstPair ? { firstPair } : {}),
      ...(secondPair ? { secondPair } : {}),
      ...(follow ? { follow } : {}),
      ...(a.help ? { idea: drillRecord({ caseState: encodeState(a.caseState) ?? undefined, frameId: a.frame.id, moves }, DRILL_OF[a.def.id]!, a.help) } : {}),
      hintUsed: hintUsedRef.current || undefined,
      caseState: encodeState(a.caseState) ?? undefined,
      frameId: a.frame.id,
      virtual: a.virtual || undefined,
      recognitionMs: times.planMs,
      caseName: a.caseName,
      ...times,
      trainMode: mode,
      planSeconds: limit || undefined,
      difficulty: a.difficulty ?? undefined,
      retry: a.retry || undefined,
      isDNF: gaveUp,
      cube: activeCubeId(),
    };
    if (mode === "plan") base.passed = passes(base, s.passMark);
    if (a.def.id === "f2l" && !gaveUp)
      try {
        const raw = rawOfDrill(base);
        base.pairStops = (raw && readStops(raw, knownWays())) ?? undefined;
      } catch (err) {
        console.error("Trainer: stops", err);
      }
    return base;
  };

  /** An attempt is over: its verdict, the next case, and what the solver has to say. */
  const settle = (a: Attempt, base: TrainerAttempt) => {
    const s = settingsRef.current;
    lastAttempt.current = base;
    gesture.arm(a.frame.face.D);
    const list = [...attemptsRef.current, base];
    attemptsRef.current = list;
    setAttempts(list);
    settledAt.current = performance.now();
    said.current = null;
    const { found, costly } = lookBack(base, list, s);
    const note = adapt(a.def, s, list);
    // Once. And not when it goes on with another step: that was said just now.
    // An F2L is read first: the pair to stop for takes the place of the same scramble again.
    const f2l = (a.def.id === "f2l" && blockRef.current?.block?.f2l) || null;
    const read = a.def.id === "f2l" ? readF2l(base) : null;
    const pair = read?.lesson?.pair;
    if (pair?.way?.caseId) saveCaseTry({ caseId: pair.way.caseId, slot: pair.slot }, pair.hold, pair.way, null, true);
    // Two stops at the same turn of the same turns: the third one tells.
    const flows = flowSays(base);
    setFlow(flows?.next ?? null);
    const story = flows ? null : storyOf(base);
    const again = flows ? !!flows.next : !pair && f2l?.mark !== "stops" && s.repeat && (base.passed === false || missedF2l(base, f2l)) && (!a.retry || story?.kind === "again") && !note && a.def.id === s.type;
    repeating.current = again;
    setInfo(again ? SAID_SAME : null);
    setSummary({ attempt: base, analysis: [], optimalSolutions: [], habits: found, costly, note, short: rushed(base, list, s.passMark), story, flow: flows, repeats: again, pairs: read?.pairs });
    setLesson(read?.lesson ?? null);
    if (base.follow?.crossTurns) {
      const at = applyMoves(a.caseState, base.moves.slice(0, base.follow.crossTurns).map((m) => m.move).join(" "));
      showPeek({ state: at, frame: a.frame, mask: buildMask(a.def.mask(followMask(a), a.slots), a.frame), caption: "When the cross was done" });
    }
    // The next case first (after a lesson, when that is over): nothing below may keep it from coming.
    if (!pair) void startNextAttempt(again ? { caseState: a.caseState, attempt: base, retry: true, auto: true } : undefined, true);
    void analyse(a, base, !!pair);
  };

  /** The pairs of an F2L just done, and the one to stop for: in a block that counts turns always, in one on time when it was missed. */
  const readF2l = (a: TrainerAttempt): { pairs: PairRead[]; lesson: LessonRequest | null } | null => {
    try {
      const mark = blockRef.current?.block?.f2l ?? null;
      const raw = a.isDNF ? null : rawOfDrill(a);
      if (!raw) return null;
      const pairs = readF2lPairs(raw, goodWay, knownWays());
      const result = resultText(a, mark);
      // stops are looked at over the whole block: no pair is taken out for them
      const pair = mark && mark.mark !== "stops" && (mark.mark === "moves" || !result.passed) && connectedRef.current ? mostWasteful(pairs) : null;
      return { pairs, lesson: pair && { pair, of: pairs.length, result } };
    } catch (err) {
      console.error("Trainer: F2L", err);
      return null;
    }
  };
  /** The lesson is over: on with the next F2L, from where the cube is now. */
  const endLesson = useCallback((right: boolean) => {
    setLesson(null);
    setSummary(null);
    setInfo(right ? "Three times right" : null);
    void startNextAttempt(undefined, true);
  }, [startNextAttempt]);
  // An F2L with a lesson is told when that is over: the coach's session leaves this page with the last of a block.
  useEffect(() => (lesson ? () => coachProgressChanged(true) : undefined), [lesson]);
  // The page's own cube was not there meanwhile.
  useEffect(() => {
    if (!lesson && !currentRef.current?.virtual && sessionRef.current) view.setState(sessionRef.current.state);
  }, [lesson, view]);

  /** What stands out, said after every tenth try that says something; and whether this one lost its moves in the same way. */
  const lookBack = (a: TrainerAttempt, list: TrainerAttempt[], s: TrainerSettings): { found: Habit[]; costly: SituationId | null } => {
    // Chosen for one idea, they say nothing about crosses in general.
    if (a.idea) return { found: [], costly: null };
    try {
      const same = telling(list.filter((x) => x.type === a.type && !!x.virtual === !!a.virtual && x.slot === a.slot));
      const tenth = same.at(-1) === a && same.length % LOOK_EVERY === 0;
      const lost = a.trainMode === "plan" && !a.isDNF && !a.follow && a.overhead > 0;
      if (!tenth && !lost) return { found: [], costly: null };
      const all = habits(same, s.passMark);
      const missing = tenth && a.type === "cross" ? missingIdea(list) : null;
      const named: Habit[] = missing ? [{ id: "missing", text: missing.text, how: { id: missing.idea === "along" ? "cross-along" : "cross-bottom-turn" } }] : [];
      return { found: tenth ? [...named, ...all.filter((h) => h.how.id !== named[0]?.how.id)].slice(0, 2) : [], costly: lost ? costlyKind(all, a) : null };
    } catch (err) {
      console.error("Trainer: habits", err);
      return { found: [], costly: null };
    }
  };

  /** "Adapts to you": the step for the next case and the wait before the pair; what changed, in words. */
  const adapt = (d: TrainerDef, s: TrainerSettings, list: TrainerAttempt[]): string | null => {
    if (d.id !== s.type) return null;
    const said: string[] = [];
    const now = difficultyOf(d, s) === "auto" ? autoState(d, s) : null;
    const mode = trainModeOf(d, s);
    if (now) {
      const results = stepResults(list, { type: d.id, variant: variantOf(d, s), virtual: s.virtual, trainMode: mode }, now.at, s.passMark);
      const change = stepChange(results);
      const step = now.steps[now.index + change];
      // In a block it stays: what comes next is the coach's to say.
      if (isDrill(d.id) && change === 1 && !step && !blockRef.current) {
        const to = trainerById(afterDrill(d.id, list))!;
        const cross = autoState(trainerById("cross")!, s)!;
        // Back to one's own crosses, of 6 turns at least: that is where the idea was missing.
        const on = to.id === "cross" ? { cross: { ...cross.steps[Math.max(cross.index, cross.steps.findIndex((x) => x.length === 6))], since: Date.now() } } : {};
        setSettings({ type: to.id, lastByFamily: leftAt(s.lastByFamily, to), autoSteps: { ...s.autoSteps, [d.id]: { ...now.at, since: Date.now() }, ...on } });
        startedKey.current = choiceKeyOf(settingsRef.current);
        return `${results.filter(Boolean).length} of ${results.length}. ${to.id === "cross" ? "Now back to all crosses" : `Next: ${to.label}`}.`;
      }
      const next = s.climbs && mode === "plan" ? climbTo(d.id, now.steps, now.index, change) : null;
      const to = next && trainerById(next);
      if (to) {
        const there = autoState(to, s)!.at;
        setSettings({ type: to.id, lastByFamily: leftAt(s.lastByFamily, to), autoSteps: { ...s.autoSteps, [d.id]: { ...now.at, since: Date.now() }, [to.id]: arrive(there, Date.now()) } });
        // This is no choice of the user's: the verdict stays, and the next case comes from settle.
        startedKey.current = choiceKeyOf(settingsRef.current);
        return `${results.filter(Boolean).length} of ${results.length}. ${change > 0 ? "Next" : "One step back"}: ${exerciseBeside(d.id, now.steps, now.index, change as 1 | -1)}.`;
      }
      if (change && step) {
        setSettings({ autoSteps: { ...s.autoSteps, [d.id]: { ...step, since: Date.now() } } });
        return changeText(now.at, step, results);
      }
      if (now.at.length !== null && now.at.length < LONG_ENOUGH) return null;
    }
    const mine = d.pairs ? list.filter((a) => a.type === d.id) : [];
    if (d.pairs && s.pairWaitMs === null && s.autoWait) {
      const ms = tighterWait(mine, s.autoWait);
      if (ms !== null) {
        setSettings({ autoWait: { ms, since: Date.now() } });
        said.push(`The ${d.pairs === 2 ? "first pair" : "pair"} now has to start within ${ms / 1000} s.`);
      }
    }
    if (d.pairs === 2 && s.secondWaitMs === null && s.autoSecondWait) {
      const ms = tighterWait(mine, s.autoSecondWait, "second");
      if (ms !== null) {
        setSettings({ autoSecondWait: { ms, since: Date.now() } });
        said.push(`The second pair now has to start within ${ms / 1000} s.`);
      }
    }
    return said.join(" ") || null;
  };
  // The first limits for those waits come from your own solves.
  useEffect(() => {
    if (def.pairs && !ownRef.current.autoWait) setSettings({ autoWait: { ms: firstWait(recentWaits(0)), since: 0 } });
    if (def.pairs === 2 && !ownRef.current.autoSecondWait) setSettings({ autoSecondWait: { ms: firstWait(recentWaits(1)), since: 0 } });
  }, [def.pairs, setSettings]);

  /** Saving (which never throws), then the solver's part: the page may be closed before that is there. */
  const analyse = async (a: Attempt, base: TrainerAttempt, lessonFirst: boolean) => {
    saveTrainerAttempt(base);
    if (!lessonFirst) coachProgressChanged();
    // F2L is read by its pairs (logic/f2lDrills). The solver's shortest way of a slot or two is slow to find, and the next case would wait for it.
    if (a.def.id === "f2l") return;
    let attempt = base;
    try {
      attempt = await within(withAnalysis(a, base), ANALYSIS_MS);
    } catch (err) {
      console.error("Trainer: analysis", err);
      return;
    }
    // Deleted meanwhile: it stays deleted.
    if (!attemptsRef.current.some((x) => x.id === attempt.id)) return;
    saveTrainerAttempt(attempt);
    attemptsRef.current = attemptsRef.current.map((x) => (x.id === attempt.id ? attempt : x));
    setAttempts(attemptsRef.current);
    if (lastAttempt.current?.id === attempt.id) lastAttempt.current = attempt;
    setSummary((was) =>
      was?.attempt.id === attempt.id
        ? {
            attempt,
            analysis: attempt.moveAnalysis ?? [],
            optimalSolutions: attempt.optimalSolutions ?? [],
            note: was.note,
            habits: was.habits,
            costly: was.costly,
            pairs: was.pairs,
            short: was.short,
            story: was.story,
            flow: was.flow,
            repeats: was.repeats,
          }
        : was
    );
  };

  useEffect(() => {
    const a = currentRef.current;
    if (!a || state.phase !== "active" || !state.moveLog.length || finished.current === a) return;
    if (a.follow) {
      const { answer } = readFollowing(state.moveLog, a.caseState, a.frame, a.follow);
      if (!answer) return;
      const end = () => finishRef.current(a, state.moveLog.slice(0, answer.turns));
      if (!answer.open) return end();
      // A little more than the gesture allows between two turns: the cube reports them late now and then.
      const wait = setTimeout(end, GESTURE_GAP_MS + 100);
      return () => clearTimeout(wait);
    }
    if (checked.current.attempt !== a) checked.current = { attempt: a, turns: 0 };
    const log = state.moveLog;
    const stage = a.def.stage(a.variant, a.slots);
    for (const at of unchecked(a, log, checked.current.turns)) {
      checked.current.turns = at.turns;
      if (at.done) return finish(a, log.slice(0, at.turns));
      if (at.done !== null || !stage) continue;
      // Answers come in order, and one that comes late still counts: it is about its own turn.
      void cubecoreSolver()
        .stageDistance(stage, at.state, { frame: a.frame })
        .then((d) => {
          if (d === 0 && currentRef.current === a && phaseRef.current === "active") finishRef.current(a, log.slice(0, at.turns));
        })
        .catch((err) => console.error("Trainer: distance", err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, state.phase, state.moveLog]);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // The verdict stays while the next scramble is turned, until that case is there to look at.
  useEffect(() => {
    if (state.phase === "active") {
      startedPlan.current = !!currentRef.current && trainModeOf(currentRef.current.def, settingsRef.current) === "plan";
      // One turn, or all of them at once: it is over already, and this verdict is its own.
      if (finished.current === currentRef.current) return;
      setSummary(null);
      setInfo(null);
    } else if (state.phase === "ready" && !currentRef.current?.virtual) {
      setSummary(null);
      if (settingsRef.current.sounds && currentRef.current && trainModeOf(currentRef.current.def, settingsRef.current) === "plan") playTrainerSound("ready");
    }
  }, [state.phase]);

  // ─── help ───

  const nowState = (a: Attempt) => (state.phase === "active" ? applyMoves(a.caseState, state.moveLog.map((m) => m.move).join(" ")) : a.caseState);
  const help = async (whole: boolean) => {
    if (!current) return;
    if (helping) return void (moreHelp.current = current);
    setHelping(true);
    const from = nowState(current);
    try {
      const way = await wayIn(current, from);
      if (!way || currentRef.current !== current) return;
      hintUsedRef.current = true;
      helpShown.current = whole ? 2 : 1;
      if (!whole) return setHint(way);
      const frame = way.frame ?? current.frame;
      setRevealed({ way: { state: from, frame, better: turnsOf(way.tokens, frame), shared: 0 }, front: way.front });
    } catch (err) {
      console.error("Trainer: help", err);
    } finally {
      setHelping(false);
    }
  };
  // Asked again (the four turns, twice in a row) while the first move was still worked out: now the solution.
  useEffect(() => {
    const asked = moreHelp.current;
    if (helping || !asked) return;
    moreHelp.current = null;
    if (asked === currentRef.current && phaseRef.current === "ready") void help(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [helping]);
  // A hint is for the state it was asked in — the next move makes it stale.
  useEffect(() => {
    if (state.phase === "active") setHint(null);
  }, [state.phase, state.moveLog.length]);

  /** The turns since `first` left the cube as it was: they were no start. The planning time goes on. */
  const backToPlanning = (a: Attempt, first: number) => {
    if (!a.virtual) {
      planFrom.current ??= plannedSince(first);
      setShownAt(planFrom.current);
    }
    // The turns are counted from the start again: what was looked at of the old ones says nothing.
    checked.current = { attempt: null, turns: 0 };
    setTargetRef.current("");
    confirmRef.current();
  };

  // Four turns of the bottom face, which leave the cube as it was: before anything else was turned, help; after that, giving up.
  useEffect(() => {
    const a = currentRef.current;
    if (stuck === null || !a || state.phase !== "active" || finished.current === a) return;
    // Turns that came in with the last of the four are in the log as well.
    const { turned, after } = aroundGesture(state.moveLog, stuck);
    if (turned.length) return planning || f2lMark ? recordGivenUp(a, turned) : newCase();
    backToPlanning(a, state.moveLog[0].timestamp);
    // Started already: no more to help with.
    if (after.length) return after.forEach((m) => submitCubeMove(m.move, m.timestamp));
    if (canHelp && helpShown.current < 2) void help(helpShown.current === 1);
    else newCase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stuck]);

  // One turn too many at the end of the scramble, taken back straight away: still planning. Once per case.
  useEffect(() => {
    const a = currentRef.current;
    if (!a || a.virtual || !a.scramble.length || state.phase !== "active" || finished.current === a || planFrom.current !== null || state.moveLog.length < 2) return;
    const first = state.moveLog[0].timestamp;
    const after = afterSlip(state.moveLog, plannedSince(first));
    if (!after) return;
    backToPlanning(a, first);
    after.forEach((m) => submitCubeMove(m.move, m.timestamp));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.moveLog]);

  // ─── progress ───

  const inMode = useMemo(() => {
    const slots = [...settings.slots].sort().join();
    const s = { type: def.id, variant, virtual: settings.virtual, trainMode };
    return attempts.filter(
      (a) =>
        inScope(def.id === "f2l" && !a.slot ? { ...a, slot: "solved" } : a, s) &&
        (def.id !== "f2l" || [...(a.slots ?? [])].sort().join() === slots)
    );
  }, [attempts, def, settings.slots, settings.virtual, trainMode, variant]);
  const scope = useMemo(
    () =>
      inMode.filter(
        // Lengths don't compare with each other; mixed ones do, as a whole.
        (a) => !def.levels || (level === null ? a.difficulty === "mixed" || (difficulty === "auto" && a.difficulty === "auto") : a.targetLength === level)
      ),
    [inMode, def, difficulty, level]
  );
  const autoProgress = useMemo(() => {
    if (!auto) return null;
    const plan = trainMode === "plan";
    // The time only where it changes.
    const text = (i: number) => (auto.steps[i] ? stepText(auto.steps[i], plan && (i === auto.index || auto.steps[i].limit !== auto.steps[auto.index].limit)) : null);
    // Past the last length, and below the first, comes another exercise.
    const beside = (change: 1 | -1) => text(auto.index + change) ?? (isDrill(def.id) && change === 1 ? (afterDrill(def.id, attempts) === "cross" ? "all crosses" : `"${trainerById("cross-bottom")!.label}"`) : null) ?? (plan && settings.climbs ? exerciseBeside(def.id, auto.steps, auto.index, change) : null);
    return {
      now: text(auto.index)!,
      next: beside(1),
      back: beside(-1),
      results: stepResults(attempts, { type: def.id, variant, virtual: settings.virtual, trainMode }, auto.at, settings.passMark),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempts, settings]);

  const deleteAttempt = (id: string) => {
    deleteTrainerAttempt(id);
    attemptsRef.current = attemptsRef.current.filter((a) => a.id !== id);
    setAttempts(attemptsRef.current);
  };

  // ─── view ───

  const shownDef = current?.def ?? def;
  const planning = trainModeOf(shownDef, settings) === "plan";
  const pairs = shownDef.pairs ?? 0;
  const active = state.phase === "active";
  const ready = state.phase === "ready" && !covered;
  const follow = current?.follow;
  const both = shownDef.id === "cross-edge";
  const asking = useMemo(() => !!current?.follow && active && readFollowing(state.moveLog, current.caseState, current.frame, current.follow).crossTurns !== null, [current, active, state.moveLog]);
  useEffect(() => {
    if (asking && settingsRef.current.sounds) playTrainerSound("ready");
  }, [asking]);
  // What was to be followed must not be read off the picture.
  const blind = active && (!!follow || (planning && settings.hideStickers));
  const mask = useMemo(
    () => buildMask(blind ? (_f, c) => (c.kind === "center" ? "regular" : "ignored") : shownDef.mask(follow ? (ready ? followMask(current!) : "") : (current?.variant ?? variant), current?.slots ?? settings.slots), solveFrame),
    [blind, shownDef, current, follow, ready, variant, settings.slots, solveFrame]
  );
  const flatToo = viewPrefs.flatView && !block?.block;
  const roux = shownDef.family === "roux";
  const backBeside = viewPrefs.backView === "side-by-side";
  // Two pictures stand under each other: half the height for each (of the window's, so that a long text makes them no larger).
  const side = flatToo ? `min(calc((100cqh - 1rem) / 2), calc((var(--room) - 9rem) / 2), 20rem, ${backBeside ? "50cqw" : "100cqw"})` : cubeSide(1, backBeside ? "50cqw" : "32rem");
  const tokens = state.targetNotation.trim().split(/\s+/).filter(Boolean);
  const canHelp = !!current && (byAlgorithm(current.def.id) || current.def.id === "f2l" || current.def.stage(current.variant, current.slots) !== null);
  const readyAt = virtual ? shownAt : Math.max(shownAt, state.phase === "ready" ? (state.moveLog.at(-1)?.timestamp ?? 0) : 0);
  // Quiet while turning; still there for a hand that wants it.
  const recede = active ? "opacity-25 hover:opacity-100 focus-within:opacity-100" : "";

  const pickDifficulty = (value: string) => {
    const n = Number(value);
    setSettings(n ? { difficulty: { ...settings.difficulty, [def.id]: "fixed" }, levels: { ...settings.levels, [def.id]: n } } : { difficulty: { ...settings.difficulty, [def.id]: value as Difficulty } });
  };

  const throughGlass = glass !== null && !!summary && (glassAlone || player.playing !== null);
  const f2lMark = (shownDef.id === "f2l" && block?.block?.f2l) || null;
  const f2lResult = summary?.attempt.type === "f2l" && !summary.attempt.isDNF && resultText(summary.attempt, f2lMark);
  const untimed = f2lMark?.mark === "moves" || f2lMark?.mark === "stops";
  const stopWords = f2lMark?.mark === "stops" && summary ? { fact: stopFact(summary.attempt, f2lMark, (slot) => slotColours(slot, FRAMES[summary.attempt.frameId!]).join("-")), trend: trendText(block?.block ? blockAttempts(block.block.id) : [], f2lMark) } : null;
  const worstPair = useMemo(() => mostWasteful(summary?.pairs ?? []), [summary]);
  /** The place in a better way that its sentence is about, on the big cube, while the hands have not gone on yet. */
  const settledAt = useRef(0);
  const showIdea = useCallback(
    (idea: SeenIdea | null) => {
      if (idea && lastTurnAt.current > settledAt.current) return;
      showPeek(idea && { ...idea, mask: edgesOnly(idea.sides, idea.frame) });
    },
    [showPeek]
  );

  const showGlass = useCallback((beside: WaysBeside | null) => {
    setGlass(beside && glassOf(beside) ? beside : null);
    setGlassAlone(!!beside && lastTurnAt.current <= settledAt.current);
  }, []);

  // One idea: shown before the first try at it, and when asked for.
  const drill = DRILL_OF[def.id];
  /** The idea one's own crosses miss, offered where they are begun. */
  const missing = useMemo(() => (def.id === "cross" && !block ? missingIdea(attempts) : null), [def.id, block, attempts]);
  const [teaching, setTeaching] = useState(false);
  const [taught, setTaught] = useState<TrainerType | null>(null);
  const teach = !!drill && (teaching || (taught !== def.id && !attempts.some((a) => a.type === def.id)));
  const takeUp = (idea: DrillIdea) => {
    const d = trainerById(DRILL_TYPE[idea])!;
    setSettings({ type: d.id, lastByFamily: leftAt(settings.lastByFamily, d) });
  };
  const endTeaching = useCallback(() => {
    setTeaching(false);
    setTaught(settingsRef.current.type);
    lookAgainRef.current();
  }, []);
  const lookAgainRef = useRef(lookAgain);
  lookAgainRef.current = lookAgain;
  // The page's own cube was not there meanwhile.
  useEffect(() => {
    if (teach || !currentRef.current) return;
    if (currentRef.current.virtual) view.setState(currentRef.current.caseState);
    else if (sessionRef.current) view.setState(sessionRef.current.state);
  }, [teach, view]);
  const ask = useMemo(() => (current?.help && DRILL_OF[current.def.id] ? drillAsk(current.caseState, current.frame, DRILL_OF[current.def.id]!, current.help) : null), [current]);

  const goal = current ? goalText(current.def, current.variant, current.slots) : "";
  // Help shows the way to the cross, its first move and then all of it; once that may be done there is none.
  const helps = canHelp && !revealed && !(active && pairs > 0);
  const helpLabel = hint ? "Show all of it" : "Help";
  const inBlock = block?.block?.id ?? null;
  // The exercises that end where a solve would go on (services/crossSolves).
  const solveOn = !inBlock && ["cross", "cross-pair", "cross-pairs"].includes(def.id) ? () => openCrossSolves(level === null ? "mixed" : (String(level) as LengthChoice)) : undefined;
  /** Nothing about this block was tried yet: how to hold it is still news. */
  const fresh = !inBlock || !todaysBlock(inBlock)?.done;
  const bottomSide = connected ? solveFrame.face.D : null;
  /** Scrambled the other way up, the side of the gesture is the top, and turning that round and round is a habit. */
  const heard = hold.face.D === solveFrame.face.D;
  /** Missed for the second time: the page says to leave it at that, so it does not offer it either. */
  const enough = !!summary?.flow ? !summary.repeats : !!summary && !f2lResult && settings.repeat && !summary.repeats && !!summary.attempt.retry && verdict(summary.attempt, settings.passMark).passed === false;
  const canRetry = !blockDone && !enough && !!summary?.attempt.caseState;
  const press = blockDone ? afterBlock : covered ? () => revealRef.current() : canRetry ? (summary!.repeats ? newCase : () => retryAttempt(summary!.attempt)) : !summary && scrambling && heard ? newCase : null;
  /** After a miss of the same scramble nothing else waits for it. */
  const playBottom = !press && summary && connected ? bottomSide : null;
  pressRef.current = () => (press ?? (summary ? playRef.current : null))?.();
  /** The one line for the moment that is for looking. */
  const cue = pairs === 2 ? "The cross, the first pair, then one corner of the second." : pairs ? "First the cross, then one corner to watch." : `${current?.variant ? `${goal} ` : ""}Plan all of it, to the last turn.`;
  const limit = planning ? planLimit(shownDef, settings) : 0;
  const sameAgain = flow && current?.retry ? flowTask(flow) : current?.retry && info === SAID_SAME ? said.current?.text : undefined;
  const waits = pairs === 2 ? ` The first has to start within ${pairWait(settings) / 1000}\u00a0s, the second within ${secondWait(settings) / 1000}\u00a0s.` : pairs ? ` It has to start within ${pairWait(settings) / 1000}\u00a0s of the cross.` : "";

  if (teach) return <IdeaLesson key={def.id} idea={drill!} bottom={solveFrame.face.D} note={summary?.note} onEnd={endTeaching} line={inBlock && <SessionLine block={inBlock} brief />} />;
  if (lesson)
    return (
      <div className={`${PAGE} pb-16 text-white`}>
        {inBlock && <SessionLine block={inBlock} bottom={bottomSide} />}
        <div className="mt-6">
          <Lesson key={summary?.attempt.id} {...lesson} onEnd={endLesson} />
        </div>
      </div>
    );

  return (
    <div className={`${PAGE} ${inBlock ? `${SCREEN} pb-4` : "pb-16"} text-white`}>
      {review && reviewed && (
        <TrainerReview
          key={review.attempt.id}
          request={reviewed}
          coached={review.coached}
          onClose={() => {
            setReview(null);
            lookAgain();
          }}
          onCubeTurned={dropMovedAttempt}
          onRetry={(a) => {
            setReview(null);
            // The review may hold it differently (a coached solution): the attempt itself again.
            retryAttempt(attemptsRef.current.find((x) => x.id === a.id) ?? a);
          }}
        />
      )}
      {following && <FollowOnCube {...following} onClose={() => setFollowing(null)} onTurned={dropMovedAttempt} />}
      {showOptions && (
        <TrainerOptions
          def={def}
          settings={settings}
          onChange={setSettings}
          viewPrefs={viewPrefs}
          cubeName={connected ? (cube.deviceName ?? "Cube") : null}
          onDisconnect={() => void cube.disconnect()}
          onSolveOn={solveOn}
          onClose={() => setShowOptions(false)}
        />
      )}

      <div className={inBlock ? "contents" : SCREEN_AND_MORE}>
      {!inBlock && (
      <header className={`flex flex-wrap items-center gap-2 max-sm:[&>select]:min-w-0 max-sm:[&>select]:flex-1 ${recede}`}>
        <select
          aria-label="What to practise"
          className={SELECT}
          value={def.id}
          onChange={(e) => {
            const d = trainerById(e.target.value)!;
            setSettings({ type: d.id, lastByFamily: leftAt(settings.lastByFamily, d) });
          }}
        >
          {entryOf(def.id) === "cross"
            ? CROSS_TYPES.map((id) => <option key={id} value={id}>{trainerById(id)!.label}</option>)
            : STEP_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.steps.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id === "f2l" ? "F2L slots" : t.label}
                    </option>
                  ))}
                </optgroup>
              ))}
        </select>
        {def.variants && !canPlan(def.id) && (
          <select aria-label={def.variants.label} className={SELECT} value={variant} onChange={(e) => setSettings({ variants: { ...settings.variants, [def.id]: e.target.value } })}>
            {def.variants.options.map(([v, label]) => (
              <option key={v} value={v}>
                {def.variants!.label}: {label}
              </option>
            ))}
          </select>
        )}
        {drill ? (
          <select
            aria-label="Difficulty"
            className={SELECT}
            value={auto!.index}
            onChange={(e) => {
              setSettings({ autoSteps: { ...settings.autoSteps, [def.id]: { ...auto!.steps[Number(e.target.value)], since: Date.now() } } });
              newCase();
            }}
          >
            {auto!.steps.map((s, i) => (
              <option key={i} value={i}>
                {stepText(s, true)}
              </option>
            ))}
          </select>
        ) : def.levels ? (
          <select aria-label="Difficulty" className={SELECT} value={difficulty === "fixed" ? String(fixedLevel(def, settings)) : difficulty!} onChange={(e) => pickDifficulty(e.target.value)}>
            <option value="auto">{auto ? `Adapts to you (${stepText({ ...auto.at, limit: 0 }, false)})` : "Adapts to you"}</option>
            {canMix(def.id) && <option value="mixed">Mixed, like real solves</option>}
            {Array.from({ length: def.levels.max - def.levels.min + 1 }, (_, i) => i + def.levels!.min).map((n) => (
              <option key={n} value={n}>
                Always {n} {n === 1 ? "turn" : "turns"}
              </option>
            ))}
          </select>
        ) : (
          <select aria-label="Cases" className={SELECT} value={String(settings.virtual)} onChange={(e) => setSettings({ virtual: e.target.value === "true" })}>
            <option value="false">Scrambled on my cube</option>
            <option value="true">On the screen only</option>
          </select>
        )}
        {/* On a wide window in the same line: it takes no height from the exercise. Its room stays, so that nothing moves when planning or turning begins. */}
        <div className={`max-lg:order-last max-lg:w-full lg:ml-4 [&>div]:mt-0! ${active || (ready && planning && connected) ? "invisible" : ""}`}>
          <GoOnLine trainer={def.id} />
        </div>
        {solveOn && (
          <button className={`${QUIET} ml-auto max-lg:hidden`} title="Whole solves on the Solve page with a cross of this length, and no time limit to plan" onClick={solveOn}>
            Solve to the end
          </button>
        )}
        <button className={`${QUIET} ${solveOn ? "max-lg:ml-auto" : "ml-auto"} max-sm:px-2.5!`} aria-label="Options" onClick={() => setShowOptions(true)}>
          <SlidersHorizontal size={16} /> <span className="max-sm:hidden">Options</span>
        </button>
      </header>
      )}

      {inBlock && <SessionLine block={inBlock} turning={active} looking={ready && connected} bottom={bottomSide} />}

      {/* What is read at the left, the cube beside all of it, as large as the window lets it be. On a phone it stands between the scramble and the result. */}
      <div
        data-testid="stage"
        className={`${REST} mt-4 grid grid-cols-1 items-start gap-x-12 gap-y-4 [@media(max-height:42rem)]:gap-y-2 md:grid-rows-[auto_1fr] lg:gap-x-16 ${
          backBeside ? "md:grid-cols-[minmax(0,1fr)_min(40%,38rem)]" : "md:grid-cols-[minmax(0,1fr)_min(calc(var(--room)-8rem),42%,32rem)]"
        }`}
      >
      {/* How to hold it, and the next turn. */}
      <div className={`min-w-0 ${SETUP} ${virtual && connected ? "sm:min-h-0!" : `max-sm:min-h-[7.25rem] max-sm:[&_[data-testid=hold]]:min-h-[3.4rem]! max-sm:[&_[data-testid=hold]]:flex-nowrap! ${pairs || canPlan(def.id) ? "sm:[@media(max-height:47.5rem)]:min-h-[7.25rem]!" : ""}`} ${active ? "invisible" : ""}`}>
        {connected && <HoldLabel frame={hold} title={scrambling && summary && !blockDone ? (summary.repeats ? SAME : "Next scramble") : undefined} turn={turned && ((scrambling && !!summary && !state.moveLog.length) || state.phase === "ready")} known={!fresh} />}
        {!connected ? (
          <NoCube lost={lost} virtual={settings.virtual} error={cube.error} onConnect={() => void cube.connect()} />
        ) : genError ? (
          <div role="alert" className="flex flex-wrap items-center gap-4">
            <p className="text-[22px]">No scramble. The solver did not answer in time.</p>
            <button className={SECONDARY} onClick={() => void startNextAttempt(genError.wanted)}>
              Try again
            </button>
          </div>
        ) : scrambling && isGenerating && !tokens.length ? (
          <p className="py-2 text-[22px] text-gray-300" role="status">Getting a case. The first one takes a moment.</p>
        ) : scrambling ? (
          <div className={SCRAMBLE} data-now="scramble">
            <MoveSequenceDisplay
              displayFrame={hold}
              moves={tokens}
              progress={selectCurrentProgress(state)}
              tracking={selectTracking(state)}
              arrowTarget={() => cubeRef.current?.arrowTarget()}
              onTooFarOff={() => void startNextAttempt(current?.wanted ? caseAgain(current) : undefined, false, !!current)}
              // An exact cube takes the solver's full scramble, a cross alone or a case not seen yet one like this.
              shorterAnew={current?.wanted && current.def.id !== "cross" && !current.help ? FULL_LENGTH : tokens.length}
              completeText=""
              loading={isGenerating}
            />
          </div>
        ) : null}
      </div>

        <div className={`min-w-0 max-md:order-last ${inBlock ? "" : "pb-5"}`} data-testid="panel" data-phase={covered ? "covered" : state.phase}>
          {active ? (
            <>
              {follow ? <FollowQuestion frame={solveFrame} follow={follow} both={both} asking={asking} /> : !untimed && <SolveClock startTime={state.startTime} endTime={state.endTime} running />}
              <div className={`mt-6 flex flex-wrap items-center gap-1 ${planning ? recede : ""}`}>
                {!planning && <p className={`w-full mb-2 ${untimed ? "text-[28px] font-semibold" : "text-[22px]"}`}>{goal}</p>}
                {untimed && <p className="w-full text-[22px] mb-2 text-gray-200">{markText(f2lMark)}</p>}
                {/* asked for the piece, one turn of the bottom is an answer: four still give up, but the line would confuse */}
                <NextButton label="Skip" onClick={giveUp} bottom={asking ? null : bottomSide}>
                  {!planning && helps && (
                    <button className={QUIET} disabled={helping} onClick={() => void help(!!hint)}>
                      {helpLabel}
                    </button>
                  )}
                </NextButton>
              </div>
            </>
          ) : ready && !summary ? (
            <>
              {connected && planning ? (
                <div className="flex flex-col gap-3" data-testid="cue" data-now="cue">
                  {info && <p className="text-[22px] text-gray-300">{ended(info)}</p>}
                  {follow ? <FollowPlan frame={solveFrame} follow={follow} both={both} /> : <h2 className="text-[28px] font-semibold leading-tight max-w-[30ch] text-balance"><Named>{sameAgain ?? ask ?? cue}</Named></h2>}
                  {def.id === "cross" && !sameAgain && !hint && !revealed && <p className="text-[18px] text-gray-300" data-testid="fingers"><Named>Any side may be in front: no B, few half turns.</Named></p>}
                  {limit > 0 && <PlanClock startedAt={readyAt} limit={limit} beeps={settings.sounds} />}
                </div>
              ) : connected ? (
                <>
                  <h2 className="text-[28px] font-semibold leading-tight max-w-[24ch]"><Named>{goal}</Named></h2>
                  <p className="text-[22px] mt-2 max-w-[36ch] text-gray-200">{info && `${ended(info)} `}{f2lMark && `${markText(f2lMark)} `}{!untimed && "Your first turn starts the time."}</p>
                </>
              ) : (
                <p className="text-[22px] max-w-[36ch] text-gray-200">{info ? ended(info) : goal}</p>
              )}
              <div className="mt-6">
                {connected && helps ? (
                  <NextButton label={helpLabel} onClick={() => void help(!!hint)} bottom={bottomSide} disabled={helping}>
                    <button className={QUIET} onClick={newCase}>
                      Skip
                    </button>
                    {drill && (
                      <button className={QUIET} onClick={() => setTeaching(true)}>
                        Show the idea
                      </button>
                    )}
                  </NextButton>
                ) : (
                  <NextButton label="Skip" onClick={newCase} bottom={bottomSide} />
                )}
              </div>
            </>
          ) : (
            <>
              {summary && f2lResult ? (
                <F2lResult
                  key={summary.attempt.id}
                  result={f2lResult}
                  fact={stopWords ? stopWords.fact : factText(summary.pairs ?? [], (block?.block && blockHow(block.block.id)?.id) ?? null)}
                  trend={stopWords?.trend}
                  bare={!!inBlock}
                  bottom={bottomSide}
                  onPractise={worstPair && connected ? () => setLesson({ pair: worstPair, of: summary.pairs!.length, result: f2lResult }) : undefined}
                  button={canRetry && !covered}
                  onRetry={summary.attempt.caseState ? () => retryAttempt(summary.attempt) : undefined}
                  onOther={summary.repeats ? newCase : undefined}
                  onReplay={summary.attempt.caseState ? () => setReview({ attempt: summary.attempt }) : undefined}
                />
              ) : summary ? (
                <TrainerSummary
                  key={summary.attempt.id}
                  {...summary}
                  mark={settings.passMark}
                  bare={!!inBlock}
                  bottom={bottomSide}
                  button={canRetry && !covered}
                  onRetry={summary.attempt.caseState ? () => retryAttempt(summary.attempt) : undefined}
                  onOther={settings.repeat || summary.repeats ? newCase : undefined}
                  onFlow={connected && !virtual && summary.story?.kind === "hands" && summary.attempt.type === "cross" && !summary.attempt.firstPair && (flowedAt.current === null || newCases() - flowedAt.current >= 10) ? () => flowAgain(summary.attempt) : undefined}
                  player={player}
                  playRef={playRef}
                  playBottom={playBottom}
                  below={below}
                  onWatch={summary.attempt.caseState ? () => setReview({ attempt: summary.attempt, mine: true }) : undefined}
                  onSaid={(text) => (said.current = { id: summary.attempt.id, text })}
                  onPeek={showIdea}
                  onBeside={showGlass}
                  onReplay={summary.attempt.caseState ? (solution, moveIndex) => setReview({ attempt: summary.attempt, solution, moveIndex }) : undefined}
                  onCoached={(coached) => setReview({ attempt: summary.attempt, coached })}
                  onFollow={connected && !virtual ? setFollowing : undefined}
                />
              ) : (
                !covered &&
                (tokens.length > 0 || !scrambling || !connected) &&
                (connected || info) && (
                  <>
                    <p className="text-[22px] max-w-[42ch] text-pretty text-gray-200 empty:hidden">
                      {info ? `${ended(info)} ` : ""}
                      {connected && !inBlock && (planning ? `Do the scramble. Then plan ${pairs === 2 ? "the cross and your first pair, and find the second" : pairs ? "the cross and find your first pair" : follows(def.id) ? "the cross and follow the piece you are shown" : "all of it"} before you turn.${waits}` : "Do the scramble.")}
                    </p>
                    {connected && scrambling && <div className={inBlock && !info ? "" : "mt-6"}><NextButton label="Skip" onClick={newCase} bottom={heard ? bottomSide : null} /></div>}
                    {missing && (
                      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="missing" data-now="offer">
                        <p className="max-w-[46ch] text-pretty text-[18px] leading-snug text-gray-200"><Named>{missing.text}</Named></p>
                        <button className={SECONDARY} onClick={() => takeUp(missing.idea)}>
                          Practise "{DRILL_TEXT[missing.idea].label}"
                        </button>
                      </div>
                    )}
                  </>
                )
              )}
              {covered && (
                <div className={summary ? "mt-5" : ""} data-testid="actions">
                  <NextButton label={!summary ? "Show the case" : summary.repeats ? SAME_CASE : "Next case"} onClick={() => revealRef.current()} bottom={bottomSide} main={!!summary && !blockDone} top>
                    {canRetry && (
                      <button className={QUIET} onClick={summary!.repeats ? newCase : () => retryAttempt(summary!.attempt)}>
                        {summary!.repeats ? ANOTHER_CASE : SAME_CASE}
                      </button>
                    )}
                  </NextButton>
                </div>
              )}
            </>
          )}
          {(ready || active) && hint && !revealed && (
            <p className="mt-4 text-[22px]" data-now="hint">
              Start with <strong className="font-semibold tabular-nums">{hint.tokens[0]}</strong>
              <Named>{hint.front && `, with ${hint.front} in front`}</Named>
            </p>
          )}
          {(ready || active) && revealed && (
            <div className="mt-4">
              <Ways beside={revealed.way} front={revealed.front} player={player} />
            </div>
          )}
        </div>

        <div
          className={`relative w-full self-stretch ${summary ? (backBeside ? (flatToo ? "max-md:h-[5.25rem]" : "max-md:h-[clamp(7.5rem,calc(100svh-45.5rem),20rem)]") : "max-md:h-[clamp(7.75rem,calc(100svh-45.5rem),20rem)]") : "max-md:h-[clamp(9rem,calc(100svh-41rem),20rem)]"} md:col-start-2 md:row-span-2 md:row-start-1 ${active && planning && !virtual ? "opacity-25" : ""}`}
          data-testid="cube"
        >
          <div className={`${CUBE_ROOM} flex gap-4 md:flex-col md:items-end`} style={{ "--side": side } as CSSProperties}>
          <div data-now="cube" className={`relative min-w-0 max-md:h-full max-md:flex-1 md:h-[var(--side)] ${throughGlass ? "[&>:not([data-testid=glass])]:invisible" : ""} ${backBeside ? "md:w-[calc(var(--side)*2)]" : "md:w-[var(--side)]"}`}>
            <CubeVisualisation
              ref={cubeRef}
              visualization="3D"
              mask={peek?.mask ?? mask}
              orientation={peek?.frame ?? hold}
              // A position that is explained stands as it is spoken of.
              followGyro={!peek}
              hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
              hintFaceletsElevation={viewPrefs.hintElevation}
              // What it is about can lie at the back or at the bottom.
              backView={peek && viewPrefs.backView === "none" ? "top-right" : viewPrefs.backView}
              cameraLatitude={roux ? -25 : undefined}
              cameraLongitude={roux ? -35 : undefined}
            />
            {covered && !peek && <div className="absolute inset-0 bg-gray-950" aria-hidden />}
            {/* Which position this is: beside the small picture at the top, as below the cube it would be under the fold. */}
            <p className={`absolute left-0 top-0 max-w-[60%] text-[18px] leading-snug text-gray-300 ${peek ? "" : "invisible"}`} data-testid="peek">
              {peek?.caption}
            </p>
            {throughGlass && <GlassWays key={summary?.attempt.id} beside={glass} playing={player.playing} />}
          </div>
          <div data-now="cube" className={`relative min-w-0 max-md:h-full max-md:flex-1 md:size-[var(--side)] ${flatToo ? "" : "hidden"}`}>
            <CubeVisualisation ref={flatCubeRef} className={throughGlass ? "invisible" : ""} visualization="2D" mask={peek?.mask ?? mask} dragInput="none" />
            {covered && !peek && <div className="absolute inset-0 bg-gray-950" aria-hidden />}
          </div>
          </div>
        </div>
      </div>
      </div>

      {!inBlock && (
      <div className={recede}>
        <div ref={setBelow} />
        {AFTER_CROSS.includes(def.id) && <InSolves attempts={attempts} />}
        <TrainerProgress
          key={`${choiceKey}|${trainMode}`}
          attempts={scope}
          all={inMode}
          plan={trainMode === "plan"}
          mark={settings.passMark}
          auto={autoProgress}
          hasPass={def.levels !== null}
          pairs={def.pairs ?? 0}
          onReview={(a) => setReview({ attempt: a })}
          onRetry={retryAttempt}
          onDelete={deleteAttempt}
        />
      </div>
      )}
    </div>
  );
}

const SAID_SAME = "The same scramble again";
/** For the crosses' mask: the followed piece in colour as well. */
const followMask = (a: Attempt): string => (a.follow ? `${a.follow.slot}${a.def.id === "cross-corner" ? " corner" : ""}` : "");

function choiceKeyOf(s: TrainerSettings): string {
  const def = trainerById(s.type) ?? TRAINERS[0];
  const difficulty = difficultyOf(def, s);
  return [def.id, variantOf(def, s), difficulty, difficulty === "fixed" ? currentLevel(def, s) : "", s.slots.join(), s.bottom[def.family], s.virtual, s.virtual ? trainModeOf(def, s) : ""].join("|");
}

/** The case in play once more, from wherever the cube is now. */
const sameCase = (a: Attempt): WantedCase => ({
  caseState: a.caseState,
  retry: a.retry,
  attempt: { type: a.def.id, slot: a.variant, slots: a.slots, targetLength: a.level ?? 0, frameId: a.frame.id, caseName: a.caseName, difficulty: a.difficulty ?? undefined, ...(a.follow && { follow: { ...a.follow, right: false } }), ...(a.help && { idea: { help: a.help, needed: false } }) } as TrainerAttempt,
});

/** What has to come back with the cross when a case is done once more. Null: every piece (which ones were looked at is not known). */
function keptPieces(def: TrainerDef, a: TrainerAttempt): ShortOptions["keep"] | null {
  if (def.id === "cross" || isDrill(def.id)) return undefined;
  if (a.follow) return { slot: a.follow.slot as F2LSlot, pieces: def.id === "cross-edge" ? "both" : "corner" };
  const [first] = a.firstPair && !isXCross(a) ? a.firstPair.slots : [];
  return def.pairs === 1 && first ? { slot: first as F2LSlot, pieces: "both" } : null;
}

/** A new case (or the wanted one), and the way to it from `from`. */
async function makeCase(s: TrainerSettings, from: State, wanted?: WantedCase, lastSlot?: string): Promise<Attempt> {
  const solver = cubecoreSolver();
  /** Moves shown must lead to the case: a scramble that does not is worse than none. */
  const checkedWay = (moves: Move[] | null, target: State): Move[] => {
    if (!moves || !statesEqual(applyMoves(from, moves), target)) throw new Error("No scramble that leads to the case");
    return moves;
  };
  /** The crosses: a cross drawn at random (or the one of `like`), and few turns to it where that is as good. */
  const toCross = async (frame: Frame, length: number, pairs: 0 | 1 | 2, like?: State, keep?: ShortOptions["keep"], cross?: ShortOptions["cross"]) => {
    const { moves, state } = shortScramble(from, frame, length, { pairs, like, keep, cross });
    return { caseState: state, scramble: s.virtual ? [] : moves ? checkedWay(moves, state) : await to(state) };
  };
  // 21 turns or fewer turn up in milliseconds; on a machine too busy for that, a slightly longer way does.
  const to = async (target: State) =>
    s.virtual ? [] : checkedWay((await solver.solveBetween(from, target)) ?? (await solver.solveBetween(from, target, { maxLength: 25 })), target);
  if (wanted) {
    const a = wanted.attempt;
    const def = trainerById(a.type) ?? TRAINERS[0];
    const frame = FRAMES.find((f) => f.id === a.frameId) ?? frameForBottom(s.bottom[def.family]);
    // Once more, or in a block: only the pieces it is about have to be where they were, so the way back is short as well.
    const keep = keptPieces(def, a);
    const again = keep !== null && !s.virtual && !wanted.whole ? await toCross(frame, a.targetLength, 0, wanted.caseState, keep) : null;
    return {
      def, frame, caseState: again?.caseState ?? wanted.caseState,
      variant: a.slot ?? variantOf(def, s),
      slots: (a.slots as F2LSlot[] | undefined) ?? s.slots,
      level: a.targetLength || null,
      difficulty: wanted.retry ? null : (a.difficulty ?? null),
      retry: wanted.retry,
      wanted: true,
      scramble: again?.scramble ?? (await to(wanted.caseState)),
      virtual: s.virtual,
      caseName: a.caseName,
      // Which of the two pieces is asked for is open again.
      ...(isDrill(def.id) && { help: a.idea?.help ?? "told" }),
      ...(follows(def.id) && { follow: { slot: (a.follow?.slot ?? "FR") as F2LSlot, asked: def.id === "cross-edge" && Math.random() < 0.5 ? "edge" as const : "corner" as const } }),
    };
  }
  const def = trainerById(s.type) ?? TRAINERS[0];
  const variant = variantOf(def, s);
  const frame = frameForBottom(s.bottom[def.family]);
  const level = drawLevel(def, s);
  const base = { def, variant, slots: s.slots, frame, level, difficulty: difficultyOf(def, s), retry: false, wanted: false, virtual: s.virtual };
  if (def.id === "cmll") {
    const pool = CMLL_CASES.filter((c) => c.group !== "Solved" && (variant === "all" || c.group === variant));
    const kase = pool[Math.floor(Math.random() * pool.length)];
    const caseState = unreframe(cmllCaseState(kase.id), frame);
    return { ...base, caseState, scramble: await to(caseState), caseName: kase.id };
  }
  if (def.id === "oll" || def.id === "pll") {
    const ll = llCase(def.id, variant, frame);
    return { ...base, caseState: ll.state, scramble: await to(ll.state), caseName: ll.caseId };
  }
  if (follows(def.id)) {
    const kase = await toCross(frame, level!, 1);
    // By the step, not by the length drawn: a short cross among mixed ones is no beginner's.
    const near = (currentLevel(def, s) ?? Infinity) <= NEAR_UP_TO;
    return { ...base, ...kase, follow: chooseFollow(kase.caseState, frame, { edge: def.id === "cross-edge", near, last: lastSlot }) };
  }
  const idea = DRILL_OF[def.id];
  if (idea) {
    const help = autoState(def, s)!.at.help ?? "named";
    return { ...base, ...(await toCross(frame, level!, 0, undefined, undefined, drawDrill(idea, help, level!))), help };
  }
  if (def.id === "cross" || def.pairs) return { ...base, ...(await toCross(frame, level!, def.pairs ?? 0)) };
  const r =
    def.id === "f2l"
      ? await solver.randomScramble({ preset: "f2l", keep: f2lKeep(s.slots, variant === "free"), frame, from })
      : await solver.stageScramble({ stage: def.stage(variant, s.slots)!, length: level!, frame, from });
  if (!r) throw new Error(`No ${def.label} case at ${level} turns`);
  return { ...base, caseState: r.state, scramble: s.virtual ? [] : checkedWay(r.moves, r.state) };
}

/** One way to do the step; `frame` when it wants to be held differently. */
interface WayIn {
  tokens: string[];
  frame?: Frame;
  front?: string;
}

/** The way to show when asked for help: the coach's easiest, else the shortest. */
async function wayIn(a: Attempt, from: State): Promise<WayIn | null> {
  const idea = DRILL_OF[a.def.id];
  const shown = idea && drillWay(from, a.frame, idea);
  if (shown) return shown;
  if (canCoach(a.def.id) || idea || a.def.pairs || a.follow) {
    const [easiest] = await coachCross(from, a.frame, { limit: 1 });
    if (easiest) return easiest;
  }
  // A pair the way a person does it, where the solver's shortest way teaches nothing.
  if (a.def.id === "f2l") {
    const next = easiestPair(viewOf(from, a.frame), a.frame, goodWay);
    if (next) return { tokens: next.written.split(" ") };
  }
  const [alg] = await solutionsFrom(a, from, 1);
  return alg ? { tokens: alg.split(/\s+/) } : null;
}

/** Ways to do the step from `from`, as held. */
async function solutionsFrom(a: Attempt, from: State, limit: number): Promise<string[]> {
  if (byAlgorithm(a.def.id)) {
    // The case's algorithm (after the AUF it needs), as held.
    try {
      const held = viewOf(from, a.frame);
      const m = a.def.id === "cmll" ? recognizeCmll(held) : a.def.id === "oll" ? recognizeOll(held) : recognizePll(held);
      if (m) {
        const alg = `${m.preAuf} ${m.alg}`.trim();
        if (a.def.id !== "pll") return [alg];
        // PLL ends with the cube solved: the last AUF too.
        const after = applyMoves(held, toFaceTurns(alg).moves);
        const auf = ["", "U", "U2", "U'"].find((u) => isSolved(u ? applyMoves(after, u) : after)) ?? "";
        return [`${alg} ${auf}`.trim()];
      }
      // Solved but for the AUF.
      return a.def.id === "pll" ? ["U", "U2", "U'"].filter((auf) => isSolved(applyMoves(held, auf))).slice(0, 1) : [];
    } catch {
      return []; // not that step any more (e.g. F2L broken)
    }
  }
  const stage = a.def.stage(a.variant, a.slots);
  if (!stage) return [];
  const sols = await cubecoreSolver().stageSolve(stage, from, { frame: a.frame, all: limit > 1, limit });
  return sols.map((s) => heldAlg(s, a.frame));
}

/** The attempt with the solver's part: the shortest ways, and which moves brought it no closer. */
async function withAnalysis(a: Attempt, base: TrainerAttempt): Promise<TrainerAttempt> {
  const optimalSolutions = await solutionsFrom(a, a.caseState, OPTIMAL_SOLUTIONS_SHOWN);
  // Cases solved by algorithm (CMLL, OLL, PLL): no optimum to measure against.
  const optimalLength = base.optimalLength || (byAlgorithm(a.def.id) ? 0 : (optimalSolutions[0]?.split(" ").filter(Boolean).length ?? 0));
  const moveAnalysis: CrossMoveAnalysis[] = [];
  const stage = a.def.stage(a.variant, a.slots);
  // Cross + first pair: the cross is what there is a shortest way for.
  const written = collapseIdenticalMoves(oneFaceAtATime(crossPart(base).moves.map((m) => m.move)));
  if (stage && written.length <= 40) {
    const distance = (s: State) => cubecoreSolver().stageDistance(stage, s, { frame: a.frame });
    let s = a.caseState;
    let before = await distance(s);
    for (const move of written) {
      s = applyMoves(s, move);
      const after = await distance(s);
      moveAnalysis.push({ move: heldAlg(parseAlg(move), a.frame), distBefore: before, distAfter: after, wasted: after >= before });
      before = after;
    }
  }
  return {
    ...base,
    optimalSolutions,
    optimalLength,
    overhead: optimalLength && !base.isDNF ? (base.firstPair?.crossMoves ?? base.moveCount) - optimalLength : 0,
    moveAnalysis,
    wastedMoveCount: moveAnalysis.length ? moveAnalysis.filter((x) => x.wasted).length : undefined,
  };
}
