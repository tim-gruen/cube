/**
 * The exercises about a whole last-layer group, on the algorithm page:
 *
 * - "See it from two sides": any case, and only the top, the front and the
 *   right to go by, as in a solve. After a miss: what tells it from there
 *   (logic/algDrill/see, logic/recognition).
 * - "Say the last turn": any PLL. Knowing the U turn after it before the
 *   algorithm starts, by the one sticker that shows it (logic/recognition/
 *   lastTurn); whether it followed without a stop, the turns tell
 *   (logic/algDrill/lastTurn).
 * - "Tell similar cases apart": a set of cases that are taken for one another,
 *   mixed (logic/algDrill/alikes). Right when the case's own algorithm was done.
 * - "From the last pair into the OLL": in one go. How long it stopped, the
 *   turns tell (logic/algDrill/flow). On the cube by itself: the
 *   pair has to be watched in the hands.
 *
 * One round: a case, the turns, how it went. With the cases on the screen (the
 * default: twenty in a few minutes, the cube stays as it is) the next one is
 * covered until the hands ask for it, so reading the result costs no time.
 * Scrambled on the cube, doing the scramble is what moves on.
 *
 * A case that went wrong comes again at once, and that is not counted.
 *
 * Four turns of the bottom do what the button says (practice/NextButton):
 * uncover the next case, take another one instead of one not begun, bring back
 * the one being turned, or on the cube the one just done.
 */

import { CASE_MOST, CUBE_ROOM, cubeSide, PAGE, REST, SCRAMBLE, SCREEN, SETUP, SIDES } from "../practice/layout";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SlidersHorizontal } from "lucide-react";
import { type Face, IDENTITY_FRAME, type State, applyMove, applyMoves, buildMask, checks, encodeState, formatAlg, isSolved, parseAlg, statesEqual, view as viewOf } from "@wodzik/cubecore/core";
import { CFOP_MASKS, OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";
import type { MoveRecord } from "../../types/session";
import type { LastTurn, LastLayerCase } from "../../logic/algDrill/lastTurn";
import { FLOW_MS, inOneGo, lastTurnOf, pllWithLastTurn } from "../../logic/algDrill/lastTurn";
import { type FlowTry, type PllFlowTry, flowCase, flowPasses, inTwoSteps, pllFlowCase, readFlow, readPllFlow, statesOf } from "../../logic/algDrill/flow";
import { judgedTime } from "../../logic/algDrill/judged";
import { nextToSee, seeWeights, seenAfter } from "../../logic/algDrill/see";
import { viewOf as pictureOf } from "../../logic/recognition/cues";
import { shownBefore } from "../../logic/recognition/lastTurn";
import { type AlikeSet, algorithmDone, alikeCase, alikeSets } from "../../logic/algDrill/alikes";
import { isLeftOver, isRepeat, strayed } from "../../logic/algDrill/round";
import { sequenceProgress } from "../../logic/cubecoreSequence";
import { trend } from "../../logic/crossTraining/trends";
import { untilStill } from "../../logic/crossTraining/scrambling";
import { GESTURE_TURNS, createRetryGesture } from "../../logic/crossTraining/retryGesture";
import { howTo } from "../../logic/practice/howTo";
import { frameForBottom } from "../../logic/trainerCatalog";
import { alikeData, alikeResults } from "../../services/alikeData";
import { isWakingTurn } from "../../services/wakingTurns";
import { coachDataVersion, coachSnapshot, onCoachData, openCoachData } from "../../services/coachData";
import { blockSpec, coachProgressChanged, practiceDraft, todaysBlock } from "../../services/coachPlan";
import { afterBlock } from "../../services/session";
import { setAttemptRunning } from "../../services/attemptState";
import { activeCubeId } from "../../services/cubeRegistry";
import { cubecoreSolver } from "../../services/cubecoreSolver";
import { bottomColour, setBottomColour } from "../../services/holdColour";
import { getTrainerAttempts, saveTrainerAttempt } from "../../services/trainerStore";
import { useCaseViewPrefs } from "../../hooks/useCaseViewPrefs";
import { PaintedFor } from "../../hooks/useCubeLook";
import { useSmartCube, useSmartCubeConnection } from "../../hooks/useSmartCube";
import { AlgCaseVisualisation } from "../AlgCaseVisualisation";
import { CubeVisualisation, type CubeVisualisationRef } from "../CubeVisualisation";
import { MoveSequenceDisplay } from "../MoveSequenceDisplay";
import { StillClock } from "../crossTraining/Clocks";
import { HoldLabel } from "../crossTraining/HoldLabel";
import { NoCube } from "../crossTraining/NoCube";
import { QUIET, SELECT } from "../crossTraining/ui";
import { ANOTHER_CASE, NextButton, SAME_CASE } from "../practice/NextButton";
import { SessionLine, useBlockDone } from "../practice/SessionLine";
import { DrillOptions } from "./DrillOptions";
import { FlowResult, FlowTrend } from "./FlowResult";
import { LastTurnShown } from "./LastTurnShown";
import { frontColour } from "./CueCube";
import { SeeResult, SeeTrend, WhatTellsIt } from "./SeeResult";
import { ExerciseSelect, GroupSelect, type LastLayerRequest } from "./ExerciseSelect";
import { Named } from "../practice/Named";

/** No turn for this long after a last layer that is not the one asked for: that was the whole algorithm. */
const REST_MS = 900;
/** Fewer turns than this, those of the top left out, are no algorithm. A Sune has four. */
const ALGORITHM_TURNS = 4;
/** From the last pair on a stop is what it is about: only a long one means that something is wrong. */
const FLOW_REST_MS = 6000;
const FLOW_TYPE = { oll: "ll-flow", pll: "ll-flow-pll" } as const;
const ON_CUBE_KEY = "nact_ll_drill_on_cube";
const FLOW_ON_CUBE_KEY = "nact_ll_flow_on_cube";

type Phase =
  /** Getting the next one, or doing its scramble. */
  | "scramble"
  /** The next one is there, not shown yet. */
  | "covered"
  | "case"
  | "turning";

interface Current extends LastLayerCase {
  retry: boolean;
  /** How to get it onto the cube; null: it is only on the screen. */
  scramble: { text: string; from: State } | null;
}

interface Result {
  name: string;
  passed: boolean;
  /** Say the last turn; null: the PLL was not solved. */
  lastTurn: LastTurn | null;
  /** The case whose algorithm it was, when that was another one. */
  did: string | null;
  /** The cube as the case was shown. */
  state: State;
  /** See it: how long that took. */
  seenMs?: number;
  twoSteps?: true;
  /** A PLL solved: what showed its last turn before it began. */
  shown?: ReturnType<typeof shownBefore>;
  flow?: { t: FlowTry | PllFlowTry; moves: { move: string; at: number }[] };
}

/** The mark of the exercise: the block's, else what a block of today would ask for. */
const markOf = (exercise: LastLayerRequest["exercise"], kind: "oll" | "pll", block?: string): number => {
  const spec = (block && blockSpec(block)) || practiceDraft({ id: exercise === "flow" ? `${kind}-before` : `${kind}-see` })?.spec;
  return spec?.type === "recog" || spec?.type === "ll-flow" ? spec.maxMs : exercise === "flow" ? 900 : 1500;
};

const caseText = (kind: "oll" | "pll", name: string) => (kind === "pll" ? `PLL ${name}` : name);
/** "Ja and Jb", "Ga, Gb, Gc and Gd" */
const listText = (names: readonly string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const setKey = (names: readonly string[]) => names.join("|");
const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s`;
const algOf = (kind: "oll" | "pll", name: string) => (kind === "oll" ? OLL_CASES : PLL_CASES).find((c) => c.id === name)?.alg ?? "";

const readOnCube = () => {
  try {
    return { small: localStorage.getItem(ON_CUBE_KEY) === "true", flow: localStorage.getItem(FLOW_ON_CUBE_KEY) !== "false" };
  } catch {
    return { small: false, flow: true };
  }
};

interface Props extends LastLayerRequest {
  onExercise: (e: LastLayerRequest) => void;
  /** Back to turning single algorithms of this group. */
  onAlgorithms: (group: string) => void;
}

export function LastLayerDrill({ kind, exercise, cases: asked, block, onExercise, onAlgorithms }: Props) {
  const lastTurn = exercise === "last-turn";
  const see = exercise === "see";
  const flow = exercise === "flow";
  const alike = exercise === "alike";
  const [bottom, setBottom] = useState<Face>(() => bottomColour("ll"));
  const frame = useMemo(() => frameForBottom(bottom), [bottom]);
  const [onCubeSet, setOnCubeSet] = useState(readOnCube);
  // what is seen of the cube is the point of "see it": the one in the hands shows all its sides
  const onCube = see ? false : flow ? onCubeSet.flow : onCubeSet.small;
  const [showOptions, setShowOptions] = useState(false);
  const viewPrefs = useCaseViewPrefs(false, "practice");
  const [attempts, setAttempts] = useState(getTrainerAttempts);

  // ─── which cases ───

  // The solves are read in the background; the sets that need them come up when they are.
  useEffect(() => (alike || see ? openCoachData() : undefined), [alike, see]);
  const dataVersion = useSyncExternalStore(onCoachData, coachDataVersion);
  const sets = useMemo((): AlikeSet[] => {
    const own = alikeSets(kind, alikeData(kind, coachSnapshot().cases, getTrainerAttempts()));
    return asked?.length && !own.some((s) => setKey(s.names) === setKey(asked)) ? [{ names: [...asked], why: { by: "usual" } }, ...own] : own;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, asked, dataVersion]);
  const [picked, setPicked] = useState<string | null>(asked?.length ? setKey(asked) : null);
  /** Kept once turning has begun: new data must not change the exercise under the hands. */
  const begun = useRef<string | null>(null);
  const set = sets.find((s) => setKey(s.names) === (picked ?? begun.current)) ?? sets[0];
  const names = alike ? set.names : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mark = useMemo(() => (see || flow ? markOf(exercise, kind, block) : 0), [exercise, kind, block, dataVersion > 0]);
  /** See it: what came up in this sitting. */
  const gone = useRef<{ name: string; missed: boolean }[]>([]);

  // ─── the round ───

  const [phase, setPhaseState] = useState<Phase>("covered");
  const phaseRef = useRef<Phase>("covered");
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const [current, setCurrent] = useState<Current | null>(null);
  const currentRef = useRef<Current | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  /** Turns of the scramble, or of the attempt, as the cube reports them. */
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const movesRef = useRef<MoveRecord[]>([]);
  const stateRef = useRef<State | null>(null);
  const shownAt = useRef(0);
  const [failed, setFailed] = useState(false);
  /** The last layer is lost and nobody turns: how to go on has to be said. */
  const [stuck, setStuck] = useState(false);
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [gesture] = useState(createRetryGesture);
  const cubeRef = useRef<CubeVisualisationRef>(null);
  const connection = useSmartCubeConnection();

  const keep = (list: MoveRecord[]) => {
    movesRef.current = list;
    setMoves(list);
  };
  const begin = (c: Current, p: Phase) => {
    clearTimeout(rest.current);
    currentRef.current = c;
    setCurrent(c);
    keep([]);
    setStuck(false);
    stateRef.current = c.state;
    cubeRef.current?.setState(c.scramble ? c.scramble.from : c.state);
    setPhase(p);
    if (p === "case") shownAt.current = performance.now();
    gesture.arm(frame.face.D);
  };
  /** Counts the requests for a next case: a scramble found for an older one is thrown away. */
  const asking = useRef(0);
  const lastTurnAt = useRef(-Infinity);
  /** `again`: this case, a repeat unless it says it is none (not seen yet, only a new way to it). */
  const next = async (again?: LastLayerCase & { retry?: boolean }, uncovered = false) => {
    const ticket = ++asking.current;
    setFailed(false);
    const retry = isRepeat(again);
    let c: LastLayerCase = again ?? draw();
    // not the same case twice in a row, unless that is all there is
    for (let i = 0; !again && i < 6 && c.name === currentRef.current?.name; i++) c = draw();
    if (!onCube) return begin({ ...c, retry, scramble: null }, uncovered ? "case" : "covered");
    const from = connection?.session?.state;
    if (!from) return setPhase("covered");
    setPhase("scramble");
    setCurrent(null);
    currentRef.current = null;
    const way = (await cubecoreSolver().solveBetween(from, c.state).catch(() => null)) ?? (await cubecoreSolver().solveBetween(from, c.state, { maxLength: 25 }).catch(() => null));
    // The hands may still be turning: a scramble shown now would begin with a mistake, or be replaced under them.
    await untilStill(() => lastTurnAt.current, () => ticket !== asking.current);
    if (ticket !== asking.current) return;
    // turned meanwhile: from where it is now
    const now = connection?.session?.state;
    if (now && !statesEqual(now, from)) return void next({ ...c, retry });
    if (!way || !statesEqual(applyMoves(from, way), c.state)) return setFailed(true);
    begin({ ...c, retry, scramble: { text: formatAlg(way), from } }, "scramble");
  };
  const draw = (): LastLayerCase => {
    if (lastTurn) return pllWithLastTurn(frame);
    if (flow) return { name: "", state: (kind === "oll" ? flowCase : pllFlowCase)(frame) };
    if (!see) return alikeCase(kind, set.names, frame);
    const all = getTrainerAttempts();
    const tries = all.filter((a) => a.type === "ll-see" && a.slot === kind && !a.retry && a.caseName);
    // twice in a row with two algorithms: the one for it is not known yet, and nobody can see what they do not know
    const recent = new Map<string, boolean[]>();
    for (const a of tries) recent.set(a.caseName!, [...(recent.get(a.caseName!) ?? []), !!a.twoSteps].slice(-2));
    const unknown = new Set([...recent].filter(([, two]) => two.length === 2 && two.every(Boolean)).map(([name]) => name));
    const data = alikeData(kind, coachSnapshot().cases, all);
    const seen = tries.map((a) => ({ name: a.caseName!, passed: !!a.passed, ms: a.recognitionMs ?? null }));
    const weights = seeWeights(kind, data, seen, unknown);
    return alikeCase(kind, [nextToSee(weights.size > 4 ? weights : seeWeights(kind, data, seen), gone.current)], frame);
  };

  /** When the last case ended, and whether the hands had come to rest by then. */
  const ended = useRef({ at: -Infinity, rested: false });
  const finish = (outcome: "solved" | "other", rested = false) => {
    clearTimeout(rest.current);
    ended.current = { at: performance.now(), rested };
    const c = currentRef.current!;
    const list = movesRef.current;
    const timed = list.map((m) => ({ move: m.move, at: m.timestamp }));
    const turn = outcome === "solved" && lastTurn ? lastTurnOf(c.state, timed, frame) : null;
    const did = outcome === "other" ? algorithmDone(kind, list.map((m) => m.move), frame) : null;
    const whole = flow ? (kind === "oll" ? readFlow : readPllFlow)(c.state, timed, frame) : null;
    const twoSteps = see && outcome === "solved" && inTwoSteps(kind, c.name, statesOf(c.state, timed.map((m) => m.move), frame), timed, frame);
    // whole milliseconds, as they are shown: what is judged is what is read
    const seenMs = Math.round(see ? seenAfter(timed, shownAt.current, frame.face.U) : Math.max(0, list[0].timestamp - shownAt.current));
    const passed = flow ? whole !== null && flowPasses(whole, mark) : outcome === "solved" && !twoSteps && (!lastTurn || (turn !== null && inOneGo(turn)));
    const shown = lastTurn && outcome === "solved" ? shownOf(c, timed.map((m) => m.move)) : null;
    const timeMs = list.at(-1)!.timestamp - list[0].timestamp;
    // the exercise goes on whatever happens to the record
    setResult({ name: c.name, passed, lastTurn: turn, did, state: c.state, ...(see && { seenMs }), ...(twoSteps && { twoSteps }), ...(shown && { shown }), ...(whole && { flow: { t: whole, moves: timed } }) });
    if (see && !c.retry) gone.current.push({ name: c.name, missed: !passed || seenMs > mark });
    void next(outcome === "other" ? { ...c, retry: true } : undefined);
    saveTrainerAttempt({
      id: crypto.randomUUID(),
      endedAt: Date.now(),
      type: lastTurn ? "last-turn" : see ? "ll-see" : flow ? FLOW_TYPE[kind] : "ll-alike",
      ...(!flow && { slot: kind, caseName: c.name }),
      face: frame.face.D,
      frameId: frame.id,
      targetLength: 0,
      optimalLength: 0,
      overhead: 0,
      scramble: c.scramble?.text ?? "",
      caseState: encodeState(c.state) ?? undefined,
      virtual: !c.scramble,
      recognitionMs: seenMs,
      timeMs,
      execMs: timeMs,
      moves: list,
      moveCount: list.length,
      passed,
      ...(turn && { lastTurn: turn }),
      ...(did && { did }),
      ...(twoSteps && { twoSteps }),
      ...(whole && ("pll" in whole ? { pllFlow: whole } : { flow: whole })),
      ...(c.retry && { retry: true }),
      isDNF: outcome === "other" && lastTurn,
      cube: activeCubeId(),
    });
    coachProgressChanged();
    setAttempts(getTrainerAttempts());
  };

  /** Its own turns, without those of the top before and after, say which algorithm it was and from which side. */
  const shownOf = (c: Current, all: string[]) => {
    const top = frame.face.U;
    let from = 0;
    while (from < all.length && all[from][0] === top) from++;
    let to = all.length;
    while (to > from && all[to - 1][0] === top) to--;
    try {
      return shownBefore(c.name, applyMoves(c.state, all.slice(0, from).join(" ")), all.slice(from, to), frame);
    } catch {
      return null; // the exercise goes on without it
    }
  };

  /** The hands rest: was that an algorithm, and whose? */
  const settle = () => {
    if (phaseRef.current !== "turning" || !stateRef.current) return;
    const s = viewOf(stateRef.current, frame);
    if (flow) return kind === "pll" && onlyTopOff(stateRef.current) ? finish("solved") : setStuck(true);
    if (movesRef.current.filter((m) => m.move[0] !== frame.face.U).length < ALGORITHM_TURNS) return;
    if (!checks.f2lSolved(s)) return setStuck(true);
    const onlyTop = onlyTopOff(stateRef.current);
    // solved but for the top: telling cases apart is done, the last turn is still being thought about
    if (onlyTop && kind === "pll") return lastTurn ? undefined : finish("solved", true);
    finish("other");
  };

  const onlyTopOff = (state: State) => ["", "", "2", "'"].some((x, i) => isSolved(i ? applyMoves(state, frame.face.U + x) : state));

  const reveal = () => {
    if (phaseRef.current !== "covered") return;
    shownAt.current = performance.now();
    setPhase("case");
  };
  const again = () => {
    const c = currentRef.current;
    if (c) void next({ state: c.state, name: c.name }, true);
  };
  const skip = () => void next(undefined, true);
  const blockDone = useBlockDone(block ?? null);
  /** What the button says and does now, and four turns of the bottom with it. */
  const press = (): { label: string; act: () => void } | null => {
    const p = phaseRef.current;
    if (blockDone && p !== "turning") return { label: "", act: afterBlock };
    if (p === "covered") return currentRef.current && { label: !result ? "Show the case" : currentRef.current.retry ? SAME_CASE : "Next case", act: reveal };
    if (p === "turning") return { label: "Again", act: again };
    if (p === "scramble" && result) return currentRef.current?.retry ? { label: ANOTHER_CASE, act: skip } : { label: SAME_CASE, act: () => void next({ state: result.state, name: result.name }) };
    return { label: "Skip", act: skip };
  };

  const cube = useSmartCube({
    onMove: (move, timestamp) => {
      lastTurnAt.current = performance.now();
      if (showOptions) return;
      const c = currentRef.current;
      const p = phaseRef.current;
      if (!c || !move) return;
      if (isWakingTurn() && (p === "covered" || (p === "case" && !c.scramble))) return;
      if (p === "covered") {
        const { at, rested } = ended.current;
        if (move[0] === frame.face.U && isLeftOver(performance.now() - at, rested)) return void (ended.current = { at: performance.now(), rested: false });
        // the bottom is the side of the gesture: one turn of it uncovers nothing
        if (gesture.push(move, timestamp)) press()?.act();
        else if (move[0] !== frame.face.D) reveal();
        return;
      }
      const record: MoveRecord = { move, timestamp, relativeMs: movesRef.current.length ? timestamp - movesRef.current[0].timestamp : 0, phase: p === "scramble" ? "setup" : "active" };
      const list = [...movesRef.current, record];
      cubeRef.current?.addMove(move);
      keep(list);
      if (p === "scramble") {
        if (gesture.push(move, timestamp)) return press()?.act();
        const done = sequenceProgress(c.scramble!.text, { start: c.scramble!.from, frame: IDENTITY_FRAME }, list.map((m) => m.move))?.complete;
        if (!done) return;
        keep([]);
        stateRef.current = c.state;
        shownAt.current = timestamp;
        setPhase("case");
        gesture.arm(frame.face.D);
        return;
      }
      for (const t of parseAlg(move)) stateRef.current = applyMove(stateRef.current!, t);
      if (p === "case") {
        begun.current = names ? setKey(names) : null;
        setPhase("turning");
      }
      // nothing but the four turns: the case was not begun
      if (gesture.push(move, timestamp)) return blockDone ? afterBlock() : list.length <= GESTURE_TURNS ? skip() : again();
      setStuck(false);
      clearTimeout(rest.current);
      const s = viewOf(stateRef.current!, frame);
      if (kind === "oll" ? checks.f2lSolved(s) && checks.topOriented(s) : isSolved(stateRef.current!)) return finish("solved");
      rest.current = setTimeout(settle, flow && !(kind === "pll" && onlyTopOff(stateRef.current!)) ? FLOW_REST_MS : REST_MS);
    },
  });

  const key = names ? setKey(names) : "";
  useEffect(() => {
    setResult(null);
    gone.current = [];
    // what is judged is the look: it begins with a sign of the user, not with the page
    void next(undefined, !see);
    return () => {
      clearTimeout(rest.current);
      asking.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise, kind, key, frame, onCube, onCube && cube.connected]);

  // A cube that breaks off now takes the attempt with it (hooks/useSmartCube), else the clock runs on through the gap.
  useEffect(() => {
    if (phase !== "turning") return;
    const me = {};
    setAttemptRunning(me, true);
    return () => setAttemptRunning(me, false);
  }, [phase]);

  // On the screen only: the turns of an attempt end with the connection, so it is the same case once more. Till the cube is back nobody could turn: no looking.
  useEffect(() => {
    if (onCube) return;
    if (!cube.connected && phaseRef.current === "turning") again();
    if (cube.connected && phaseRef.current === "case") shownAt.current = performance.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cube.connected]);
  // On the cube: it is somewhere else than its turns say (one got lost, "Mark as solved", turned under the options). What was shown leads nowhere then.
  useEffect(() => {
    const c = currentRef.current;
    const now = connection?.session?.state;
    if (!c?.scramble || !now || showOptions) return;
    const scrambling = phaseRef.current === "scramble";
    if (strayed(now, scrambling ? c.scramble.from : c.state, movesRef.current)) void next({ ...c, retry: c.retry || !scrambling }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cube.resyncs, showOptions]);

  // ─── on screen ───

  const mask = useMemo(() => (flow ? null : buildMask(kind === "oll" ? CFOP_MASKS.oll : CFOP_MASKS.pll, frame)), [flow, kind, frame]);
  const turning = phase === "turning";
  const recede = turning ? "opacity-25 hover:opacity-100 focus-within:opacity-100" : "";
  const covered = phase === "covered";
  /** How the last one went, until the next one is there: beside a new question its number and its cues would be taken for this one's. */
  const told = phase === "case" ? null : result;
  const nextText = current?.retry ? `${SAME_CASE}.` : "The next one.";
  const side = cube.connected ? frame.face.D : null;
  const twice = !see && viewPrefs.backView === "side-by-side" ? 2 : 1;
  const caseSide = cubeSide(twice, CASE_MOST);
  const button = press();
  /** Nothing of this block was tried yet. */
  const fresh = !block || !todaysBlock(block)?.done;
  const started = !alike ? attempts.some((a) => a.type === (see ? "ll-see" : flow ? FLOW_TYPE[kind] : "last-turn") && (!see || a.slot === kind)) : attempts .some((a) => a.type === "ll-alike" && set.names.includes(a.caseName ?? ""));

  return (
    <div className={`${PAGE} ${SCREEN} pb-4`} data-testid="last-layer-drill">
      {block ? (
        <SessionLine block={block} turning={turning} bottom={side} />
      ) : (
      <header className={`flex flex-wrap items-center gap-2 ${recede}`}>
        <GroupSelect group={kind} onPick={onAlgorithms} />
        <ExerciseSelect kind={kind} exercise={exercise} onPick={(e) => (e ? onExercise(e) : onAlgorithms(kind))} />
        {alike && (
          <select aria-label="Cases" className={SELECT} value={setKey(set.names)} onChange={(e) => setPicked(e.target.value)}>
            {sets.map((s) => (
              <option key={setKey(s.names)} value={setKey(s.names)}>
                {listText(s.names)}
              </option>
            ))}
          </select>
        )}
        <button className={`${QUIET} ml-auto`} onClick={() => setShowOptions(true)}>
          <SlidersHorizontal size={16} /> Options
        </button>
      </header>
      )}

      <div className={`${block ? "mt-6" : "mt-4"} ${onCube || block ? SETUP : "flex flex-col gap-3"} ${turning ? "invisible" : ""}`}>
        {cube.connected ? <HoldLabel frame={frame} title={phase === "scramble" && result && !blockDone ? (current?.retry ? SAME_CASE : "Next case") : undefined} known={!fresh} /> : <NoCube lost={null} virtual={!onCube} error={cube.error} onConnect={() => void cube.connect()} />}
        {cube.connected && failed && (
          <div role="alert" className="flex flex-wrap items-center gap-4">
            <p className="text-[22px]">No scramble. The solver did not answer in time.</p>
            <button className={QUIET} onClick={() => void next()}>
              Try again
            </button>
          </div>
        )}
        {cube.connected && phase === "scramble" && current?.scramble && (
          <div className={SCRAMBLE}>
            <MoveSequenceDisplay
              displayFrame={frame}
              moves={current.scramble.text.split(" ")}
              progress={sequenceProgress(current.scramble.text, { start: current.scramble.from, frame: IDENTITY_FRAME }, moves.map((m) => m.move))}
              tracking={{ notation: current.scramble.text, target: { start: current.scramble.from, frame: IDENTITY_FRAME }, moves }}
              arrowTarget={() => cubeRef.current?.arrowTarget()}
              onTooFarOff={() => void next(current)}
              completeText=""
            />
          </div>
        )}
      </div>

      <div className={`${block ? "mt-6" : "mt-4"} ${SIDES}`}>
        <div className="flex min-w-0 flex-col gap-6" data-testid="panel" data-phase={phase}>
          {turning ? (
            <div>
              {/* what counts is the look, and that is over */}
              {see ? (
                <StillClock ms={Math.max(0, (moves[0]?.timestamp ?? shownAt.current) - shownAt.current)} />
              ) : (
                // how long the turning takes is not judged: no clock that says so
                !stuck && <p className="text-[22px] text-gray-300">{flow ? (kind === "oll" ? "The pair and the OLL without a stop." : "The OLL and the PLL without a stop.") : lastTurn ? "The last turn follows without a stop." : "Its own algorithm, at your pace."}</p>
              )}
              {stuck ? (
                <p className="mt-6 text-[22px] max-w-[36ch] text-pretty">{flow ? (kind === "oll" ? "Go on until the top has one colour." : "Go on until the cube is solved.") : "That is no last layer any more."}</p>
              ) : null}
              <div className="mt-6">
                <NextButton label="Again" onClick={again} bottom={blockDone ? null : side} />
              </div>
            </div>
          ) : (
            <>
              {told?.flow && <FlowResult t={told.flow.t} moves={told.flow.moves} state={told.state} frame={frame} mark={mark} bare={!!block} />}
              {told?.seenMs !== undefined && <SeeResult kind={kind} name={caseText(kind, told.name)} right={told.passed} seenMs={told.seenMs} mark={mark} did={told.did} own={told.did === told.name} twoSteps={!!told.twoSteps} front={frontColour(frame)} />}
              {told && !told.flow && !see && <ResultText kind={kind} result={told} lastTurn={lastTurn} />}
              {told?.shown && (!told.passed || attempts.filter((a) => a.type === "last-turn" && a.caseName === told.name && a.passed).length < 3) && (
                <LastTurnShown view={told.shown.view} reference={told.shown.ref} turn={told.shown.turn} hold={told.shown.hold} />
              )}
              {told && !told.flow && !lastTurn && (!told.passed || (told.seenMs ?? 0) > mark) && <WhatTellsIt kind={kind} view={pictureOf(told.state, frame)} did={told.did} frame={frame} />}
              {!result && !block && (
                <p className="text-[22px] max-w-[36ch] text-pretty text-gray-200">
                  {phase === "scramble" ? "Do the scramble. Then " : ""}
                  {flow
                    ? kind === "oll"
                      ? `${phase === "scramble" ? "s" : "S"}ay what the edges on top will be when the last pair is in: dot, line, L or cross. Then turn without a stop.`
                      : `${phase === "scramble" ? "d" : "D"}o the OLL. As it ends, look at the corners in front: solved, adjacent or diagonal swap? Then the PLL without a stop.`
                    : lastTurn
                    ? `${phase === "scramble" ? "b" : "B"}ring the PLL into its starting position and say its last turn. Then start.`
                    : `${phase === "scramble" ? "s" : "S"}ay which one it is, then do its algorithm.`}
                </p>
              )}
              {result && phase === "case" && !covered && (
                <p className="text-[22px] text-gray-200">{flow ? (kind === "oll" ? "Dot, line, L or cross? Say it, then the pair and the OLL without a stop." : "The OLL. As it ends: corners solved, adjacent or diagonal swap? Then the PLL without a stop.") : lastTurn ? `${nextText} Bring it into position and say its last turn, then start.` : `${nextText} Which is it?`}</p>
              )}
              {cube.connected && !blockDone && button && (
                <NextButton label={button.label} onClick={button.act} bottom={side} main={covered && !!result} top={covered}>
                  {covered && result && !block && (
                    <button className={QUIET} onClick={current?.retry ? skip : () => void next({ state: result.state, name: result.name }, true)}>
                      {current?.retry ? ANOTHER_CASE : SAME_CASE}
                    </button>
                  )}
                </NextButton>
              )}
            </>
          )}
          <div className={`flex flex-col gap-6 ${turning ? "invisible" : ""}`}>
            {!alike && !started && !block && (
              <ol className="flex list-decimal flex-col gap-1 pl-5 max-w-prose text-[15px] text-gray-300 marker:text-gray-500">
                {howTo({ id: lastTurn ? "auf-last" : flow ? `${kind}-before` : `${kind}-see` }).how.map((s) => (
                  <li key={s}><Named>{s}</Named></li>
                ))}
              </ol>
            )}
            {alike && (!block || (fresh && !result)) && <SideBySide kind={kind} set={set} frame={frame} attempts={attempts} />}
            {!block && lastTurn && <LastTurnTrend attempts={attempts} />}
            {!block && see && <SeeTrend kind={kind} attempts={attempts} mark={mark} />}
            {!block && flow && <FlowTrend kind={kind} attempts={attempts} mark={mark} />}
          </div>
        </div>

        {/* on a phone the case comes first: it is the question. Covered, it would only push the result down */}
        <div className={`${REST} ${turning || !covered ? "max-lg:order-first" : "max-lg:hidden"}`} data-testid="cube">
          <div className={CUBE_ROOM}>
          <div data-now="cube" className="relative mx-auto lg:mr-0" style={{ height: caseSide, width: `calc(${caseSide} * ${twice})` }}>
            <CubeVisualisation
              ref={cubeRef}
              visualization="3D"
              mask={mask}
              orientation={frame}
              // turned with the cube, or with the sides behind on show, it would ask another question
              followGyro={!see}
              // both sides wide enough to compare their stickers: the case is on the screen only
              {...(!onCube && { cameraLatitude: 32, cameraLongitude: 38 })}
              dragInput={see ? "none" : "auto"}
              hintFacelets={!see && viewPrefs.backStickers ? "floating" : "none"}
              hintFaceletsElevation={viewPrefs.hintElevation}
              backView={see ? "none" : viewPrefs.backView}
            />
            {covered && <div className="absolute inset-0 bg-gray-950" aria-hidden />}
          </div>
          </div>
        </div>
      </div>

      {showOptions && (
        <DrillOptions
          bottom={bottom}
          onBottom={(face) => {
            setBottomColour("ll", face);
            setBottom(face);
          }}
          viewPrefs={see ? null : viewPrefs}
          onCube={see ? undefined : {
            on: onCube,
            set: (on) => {
              try {
                localStorage.setItem(flow ? FLOW_ON_CUBE_KEY : ON_CUBE_KEY, String(on));
              } catch {
                // for this visit only
              }
              setOnCubeSet((o) => ({ ...o, [flow ? "flow" : "small"]: on }));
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

/** How this one went: one line, and what it was. */
function ResultText({ kind, result, lastTurn }: { kind: "oll" | "pll"; result: Result; lastTurn: boolean }) {
  const t = result.lastTurn;
  const name = caseText(kind, result.name);
  const headline = () => {
    if (lastTurn && t) {
      if (t.turn === "") return "No last turn needed";
      if (t.corrected) return "The last turn went the wrong way first";
      return inOneGo(t) ? "In one go" : `${judgedTime(t.waitMs ?? 0, FLOW_MS)} before the last turn`;
    }
    if (result.passed) return `Right, ${name}`;
    if (result.did === result.name) return "The right algorithm, from the wrong side";
    return result.did ? `That was the algorithm for ${result.did}` : "That did not solve it";
  };
  return (
    <div data-testid="result" data-passed={result.passed}>
      <p className="text-[40px] font-semibold leading-tight max-w-[20ch] text-balance">{headline()}</p>
      {(lastTurn || !result.passed) && (
        <p className="mt-2 text-[18px] text-gray-300">
          {lastTurn && t ? (
            <>
              <span className="font-semibold text-white">{result.passed ? "Passed." : "Not passed."}</span> It was {name}
              {t.turn ? `, last turn ${t.turn}` : ""}.{!result.passed && !t.corrected && ` Up to ${seconds(FLOW_MS)} counts as one go.`}
            </>
          ) : (
            `This one is ${name}.`
          )}
        </p>
      )}
    </div>
  );
}

/** Over many: how often it was in one go, and the usual wait. */
function LastTurnTrend({ attempts }: { attempts: ReturnType<typeof getTrainerAttempts> }) {
  const mine = attempts.filter((a) => a.type === "last-turn" && !a.retry && a.lastTurn);
  const last = mine.slice(-10);
  if (last.length < 3) return null; // the line above says how that one went
  const waits = trend(mine.map((a) => a.lastTurn!.waitMs ?? undefined));
  const looks = trend(mine.map((a) => a.recognitionMs));
  return (
    <div className="flex flex-col gap-2" data-testid="last-turn-trend">
      <p className="text-[18px] text-gray-300 max-w-[46ch] text-pretty">
        <span className="font-semibold text-white">
          {last.filter((a) => a.passed).length} of the last {last.length} in one go.
        </span>{" "}
        {waits.now !== null && `The usual wait before the last turn is ${seconds(waits.now)}${waits.before !== null ? `, over the ten before it was ${seconds(waits.before)}` : ""}.`}
      </p>
      {/* seeing it before the PLL is no gain if that takes as long */}
      {looks.now !== null && looks.before !== null && <p className="text-[18px] text-gray-300 max-w-[46ch] text-pretty">Before the PLL you look for {seconds(looks.now)}, over the ten before it was {seconds(looks.before)}.</p>}
      <p className="text-[15px] text-gray-400">Up to {seconds(FLOW_MS)} counts as one go. That is a rule of thumb.</p>
    </div>
  );
}

const whyText = (set: AlikeSet, kind: "oll" | "pll"): string => {
  const { why } = set;
  if (why.by === "mixed-up") return `You took one for the other ${why.times} times lately.`;
  if (why.by === "slow") return `You look at ${caseText(kind, why.name)} for ${seconds(why.ms)}, at a usual one for ${seconds(why.usual)}.`;
  return "Often taken for one another. Your solves do not show yet which ones you mix up.";
};

/** The cases next to each other, and how each goes. */
function SideBySide({ kind, set, frame, attempts }: { kind: "oll" | "pll"; set: AlikeSet; frame: ReturnType<typeof frameForBottom>; attempts: ReturnType<typeof getTrainerAttempts> }) {
  const results = alikeResults(kind, set.names, attempts);
  return (
    // the pictures beside the words where there is room: both are looked at before the first case
    <div className="flex flex-wrap items-start gap-x-8 gap-y-2" data-testid="side-by-side">
      <p className="min-w-[16rem] max-w-[46ch] flex-1 text-[18px] text-gray-300 text-pretty">{whyText(set, kind)} Find one place where they differ, and look there first.</p>
      <PaintedFor hold={frame}>
        <ul className="flex flex-wrap gap-x-8 gap-y-5">
          {results.map((r) => (
            <li key={r.name} className="w-28">
              <div className="size-20 sm:size-28">
                <AlgCaseVisualisation alg={algOf(kind, r.name)} visualization="experimental-2D-LL" stickering={kind === "oll" ? "OLL" : "PLL"} className="size-full" />
              </div>
              <p className="mt-2 text-[18px] font-semibold">{r.name}</p>
              <p className="text-[15px] text-gray-400 tabular-nums">
                {r.tries ? (
                  <>
                    {r.right} of {r.tries} right
                    {r.look !== null && <span className="block">{seconds(r.look)} to see it</span>}
                  </>
                ) : (
                  "Not tried yet"
                )}
              </p>
            </li>
          ))}
        </ul>
      </PaintedFor>
    </div>
  );
}
