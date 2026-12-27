/**
 * Lookahead: whole F2Ls from a solved cross, in the three steps a coach takes
 * (logic/lookahead/steps): find the next pair before turning this one, two
 * pairs in one go, one turn a beat. The biggest lever on the way to sub-12
 * (docs/coach/01-research.md 2.2, 3; 06-coaching-evidence.md 1).
 *
 * The first two have no clock (logic/lookahead/free judges them). To the beat
 * a try is passed when there was no stop between two pairs, no turns that
 * achieved nothing, and the F2L kept up with it (logic/lookahead/judge); two
 * in a row raise the beat, a miss lowers it (logic/lookahead/pace). After a
 * set the drill moves a step up or down by itself, a choice by hand always
 * goes first, and four missed in a row end the set with what is easier.
 *
 * After a try there is one fact and one sentence on what to do in the next
 * (logic/lookahead/next); what keeps happening is shown over many
 * (components/lookahead/Patterns).
 *
 * In "Find first" the next pair is shown with the cube, not asked for in
 * words: its slot lifted and put back (lookahead/shown). Whoever does not, or
 * has turned it off, does the same F2L without it.
 * After a miss that very F2L can be seen without its stops, the next pair in
 * colour ahead (components/example/DemoDialog): the page's button then.
 *
 * Lost on the way: the bottom face turned four times (lookahead/asked) shows
 * where the next pair is, once more its way (components/lookahead/WayOut).
 *
 * A block of the coach (from the plan, a pattern, a finding) says how many
 * tries there are, what its F2Ls hold more of (`focus`) and what to do, from
 * the one catalogue. There is one count, the block's, and one pass, the
 * drill's; a set without a block is SET tries.
 *
 * Opened for a block of the coach there is nothing to choose or to read around
 * the exercise (components/practice/SessionLine). Four turns of the bottom do
 * what the page's one button says (components/practice/NextButton).
 *
 * The hands stay on the cube: the scramble starts from wherever the cube is,
 * the beat sets in when it is done, the first turn starts the try, the last
 * pair ends it, and the next scramble is there. While something is turned the
 * page is empty: nothing on it is worth a look.
 *
 * Time is the cube's own clock (the moves' timestamps); the beat is the audio
 * clock's (services/beat). React only learns afterwards how it went.
 */

import { PAGE, SCRAMBLE, SCREEN, SETUP } from "../components/practice/layout";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { type Frame, type Move, type State, applyMoves, checks, encodeState, formatAlg, statesEqual, view } from "@wodzik/cubecore/core";
import type { Face } from "@wodzik/cubecore/core";
import { BeatLight } from "../components/lookahead/BeatLight";
import { Controls } from "../components/lookahead/Controls";
import { Patterns } from "../components/lookahead/Patterns";
import { Result } from "../components/lookahead/Result";
import { useWithoutStops } from "../components/example/WithoutStops";
import { QUIET } from "../components/coach/parts";
import { StepChoice } from "../components/lookahead/StepChoice";
import { type Help, WayOut } from "../components/lookahead/WayOut";
import { HoldLabel } from "../components/crossTraining/HoldLabel";
import { ANOTHER, NextButton } from "../components/practice/NextButton";
import { GoOnLine, SessionLine, useBlockDone } from "../components/practice/SessionLine";
import { howTo } from "../logic/practice/howTo";
import { MoveSequenceDisplay } from "../components/MoveSequenceDisplay";
import { useOrientationTrack } from "../hooks/useOrientationTrack";
import { useRotationCounting } from "../hooks/useRotationCounting";
import { useSmartCube } from "../hooks/useSmartCube";
import { isDone } from "../logic/coach/progress";
import { createRetryGesture } from "../logic/crossTraining/retryGesture";
import { passesThrough } from "../logic/crossTraining/doneWatch";
import { rotationSpans } from "../logic/insights/rotations";
import { frameQuaternion } from "../logic/frameView";
import { SET } from "../logic/f2lPatterns/patterns";
import { drillSetup, setText } from "../logic/f2lPatterns/words";
import { withoutAsking } from "../logic/lookahead/asked";
import { judgeFree, ownTurnMs } from "../logic/lookahead/free";
import { type Verdict, judge } from "../logic/lookahead/judge";
import { insideStop } from "../logic/lookahead/insideStop";
import { LATELY, missOf, nextText, rowOfTry, showsHow } from "../logic/lookahead/next";
import { type Move as StepMove, STEP_HOW, STEP_NAME, type Step, TRIES, easier, lostBadly, stepOf } from "../logic/lookahead/steps";
import { type Evidence, evidence, hadOf, withNext, withoutShowing } from "../logic/lookahead/shown";
import { readF2l } from "../logic/f2lPatterns/read";
import { rawOfAttempt } from "../logic/f2lPatterns/rows";
import { advance, crossTurns, standing, wayOut } from "../logic/lookahead/wayOut";
import { WHAT, hadLine, hadText, shownPrompt, haltText, moveText, prompt, worstInside } from "../logic/lookahead/words";
import { DEFAULT_PACE, DEFAULT_TURNS, clampPace } from "../logic/lookahead/pace";
import { collapseIdenticalMoves } from "../logic/moveReduction";
import { tiltsAndRotations } from "../logic/orientationTrack";
import { BOTTOM_COLOURS, SLOTS, f2lKeep, frameForBottom } from "../logic/trainerCatalog";
import { Beat } from "../services/beat";
import { blockHow, blockStep, openLookaheadBlock, todaysBlock } from "../services/coachPlan";
import { activeCubeId } from "../services/cubeRegistry";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { calibrateAs, gripRecorder, isCalibrated } from "../services/gyroOrientation";
import { f2lReport, haltingCases, knownWays, openF2lPatterns, pauseF2lPatterns, refreshF2lPatterns, setResultOf } from "../services/f2lPatterns";
import { type FromSolves, type LookaheadSettings, focusScramble, lookaheadSettings, readUsual, saveLookaheadSettings, askedDone, onLookaheadAsked, timesAsked, whatWasAsked } from "../services/lookahead";
import { keepTry } from "../services/lookaheadTry";
import { afterBlock, afterWords } from "../services/session";
import { say } from "../services/voice";
import { fact } from "../logic/lookahead/words";
import { getTrainerAttempts } from "../services/trainerStore";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import type { MoveRecord, SessionConfig } from "../types/session";
import type { TrainerAttempt } from "../types/trainer";
import { Named } from "../components/practice/Named";
import { Tally } from "../components/practice/Tally";
import { LookPicture } from "../components/practice/LookPicture";
import { SlotTurns } from "../components/lookahead/SlotTurns";
import { lookAt } from "../logic/practice/lookAt";

const CONFIG: SessionConfig = { mode: "solve", startMethod: ["cube-move"], stopMethod: ["stage-solved"], useInspection: false, inspectionSeconds: 15 };
/** Scrambled and put aside: the beat stops. The first turn brings it back. */
const PATIENCE_MS = 60_000;
/** The way out has grown by so many turns: another one from here. */
const ASTRAY = 2;
/** The cube has to lie still this long before another scramble is tried. */
const STILL_MS = 400;

/** The cube may still send a lost turn again this long after its report (as TrainersPage). */
const LOST_TURN_MS = 1500;

interface Try {
  frame: Frame;
  bottom: Face;
  start: State;
  scramble: Move[];
}

export default function LookaheadPage() {
  const opened = useSyncExternalStore(onLookaheadAsked, timesAsked);
  return (
    <SessionProvider key={opened} config={CONFIG}>
      <Lookahead />
    </SessionProvider>
  );
}

const setSize = (step: Step) => (step === "beat" ? SET : TRIES);
const isFull = (set: readonly TrainerAttempt[]) => set.length > 0 && set.length >= setSize(stepOf(set[set.length - 1]));

/** The turns that solve: without the asking for help and, where it is wanted, without the showing of the next pair. `clicks`: all turns so far, each time help was asked for by the button. */
function ownTurns(all: readonly MoveRecord[], t: Try, showing: boolean, clicks: readonly number[]) {
  const a = withoutAsking(all, t.bottom);
  const s = showing ? withoutShowing(a.moves, t.start, t.frame) : { moves: a.moves, kept: a.moves.map((_, i) => i), shown: [] };
  const raws = s.kept.map(a.raw);
  const upTo = (raw: number) => raws.filter((i) => i < raw).length;
  return {
    moves: s.moves,
    shown: s.shown,
    askedAt: [...a.askedAt.map((n) => s.kept.filter((i) => i < n).length), ...clicks.map(upTo)].sort((x, y) => x - y),
    /** Where the kept turn (or their end) stood among all of them. */
    raw: (n: number) => (n < raws.length ? raws[n] : n > 0 ? raws[n - 1] + 1 : 0),
    /** Turns kept of the first so many. */
    upTo,
  };
}
/** The stop inside a pair a try was missed for, and what answers it. */
function insideOf(a: TrainerAttempt, v: Verdict, ownMs: number) {
  const stop = v.why === "inside" ? worstInside(v) : null;
  const raw = stop && rawOfAttempt({ ...a, pace: 60_000 / ownMs });
  return raw && insideStop(raw, { pair: stop!.pair, ms: stop!.waitMs, known: knownWays(), halting: haltingCases() });
}
const colour = (f: Face) => BOTTOM_COLOURS.find(([x]) => x === f)![1];

function Lookahead() {
  const { state, submitCubeMove, setTarget, signalStop } = useSession();
  const [asked] = useState(whatWasAsked);
  const [settings, setSettings] = useState<LookaheadSettings>(() => {
    const kept = lookaheadSettings();
    return asked?.pace ? { ...kept, pace: clampPace(asked.pace), streak: 0 } : kept;
  });
  /** The block of the coach the page stands for: only the exercise then. */
  const [inBlock] = useState<string | null>(() => asked?.block ?? null);
  /** The coach's block these tries count for; null: none, or it is done. */
  const [blockId, setBlockId] = useState<string | null>(inBlock);
  const block = blockId === null ? null : todaysBlock(blockId);
  /** The block's own step while it is open, else where the drill is. */
  const step = (block && !isDone(block) && blockStep(blockId!)) || settings.step;
  const how = blockId === null ? null : blockHow(blockId);
  const { focus, goal } = useMemo(() => drillSetup(blockId === null ? null : blockHow(blockId)), [blockId]);
  const [patterns, setPatterns] = useState(!!asked?.patterns);
  const [usual, setUsual] = useState<FromSolves | null>(null);
  const [started, setStarted] = useState(false);
  const [lost, setLost] = useState(false);
  const [current, setCurrent] = useState<Try | null>(null);
  const [tried, setTried] = useState<{ verdict: Verdict; next: string | null; had: string | null } | null>(null);
  /** The set just done, and where it leads. */
  const [moved, setMoved] = useState<{ from: Step; move: StepMove } | null>(null);
  /** Four missed in a row: nothing comes by itself. */
  const [halted, setHalted] = useState(false);
  /** The tries of this sitting at this step. */
  const sitting = useRef<{ passed: boolean }[]>([]);
  const [help, setHelp] = useState<Help & { from: number } | null>(null);
  /** Help asked for with the button in this try: how many turns there were. */
  const [clicks, setClicks] = useState<number[]>([]);
  /** The tries of this set. */
  const [set, setSet] = useState<TrainerAttempt[]>([]);

  // kept at once, not after the next render: this page may be gone before that
  const latest = useRef(settings);
  const change = useCallback((patch: Partial<LookaheadSettings>) => {
    latest.current = { ...latest.current, ...patch };
    saveLookaheadSettings(latest.current);
    setSettings(latest.current);
  }, []);
  useEffect(() => saveLookaheadSettings(settings), [settings]);
  useEffect(() => {
    let here = true;
    void readUsual().then((u) => here && setUsual(u));
    return () => {
      here = false;
    };
  }, []);
  const bottom = settings.bottom ?? usual?.bottom ?? "U";
  const pace = settings.pace ?? usual?.start ?? DEFAULT_PACE;

  // ─── the cube ───

  const lastMoveAt = useRef(0);
  /** Between two tries: what the page's button says. During one the turns ask for help (lookahead/asked). */
  const [gesture] = useState(createRetryGesture);
  const pressRef = useRef<(() => void) | null>(null);
  const cube = useSmartCube({
    onMove: (move, t) => {
      lastMoveAt.current = performance.now();
      submitCubeMove(move, t);
      if (gesture.push(move, t)) pressRef.current?.();
    },
  });
  const sessionRef = useRef(cube.session);
  sessionRef.current = cube.session;
  const gyro = cube.session?.info.capabilities.gyroscope ? cube.session : null;
  const rotationCounting = useRotationCounting();
  const takeTrack = useOrientationTrack(gyro, state.phase === "active", state.startTime);

  // ─── the beat ───

  const [beat] = useState(() => new Beat());
  useEffect(() => () => beat.close(), [beat]);
  useEffect(() => beat.setVolume(settings.sound ? settings.volume : 0), [beat, settings.sound, settings.volume]);
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const f = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  const [asleep, setAsleep] = useState(false);
  const trying = started && !!current && (state.phase === "ready" || state.phase === "active");
  useEffect(() => {
    setAsleep(false);
    if (!started || state.phase !== "ready") return;
    const t = setTimeout(() => setAsleep(true), PATIENCE_MS);
    return () => clearTimeout(t);
  }, [started, state.phase, current]);
  const running = step === "beat" && trying && visible && !asleep && !help;
  const [light, setLight] = useState<{ pace: number; delayMs: number } | null>(null);
  useEffect(() => {
    if (!running) return;
    setLight({ pace, delayMs: beat.start(pace) });
    return () => {
      beat.stop();
      setLight(null);
    };
  }, [running, pace, beat]);
  // Dev only: lets a browser test hear the beat and turn the scramble.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __nactLookahead?: unknown }).__nactLookahead = { beat, scramble: current && formatAlg(current.scramble), bottom: current?.bottom, phase: state.phase };
  }, [beat, current, state.phase]);

  // ─── the next try ───

  const seq = useRef(0);
  const setTargetRef = useRef(setTarget);
  setTargetRef.current = setTarget;
  const focusRef = useRef(focus);
  focusRef.current = focus;
  /** `stillMs`: only once the cube has lain still that long (turns may still be going on). */
  const nextTry = useCallback(async (face: Face, stillMs = 0) => {
    const mine = ++seq.current;
    const frame = frameForBottom(face);
    setCurrent(null);
    setClicks([]);
    while (performance.now() - lastMoveAt.current < stillMs && seq.current === mine) await new Promise((ok) => setTimeout(ok, 100));
    for (;;) {
      const session = sessionRef.current;
      if (seq.current !== mine || !session) return;
      const from = session.state;
      const wanted = focusRef.current;
      const r = await (wanted ? focusScramble(wanted, frame, from) : cubecoreSolver().randomScramble({ preset: "f2l", keep: f2lKeep(SLOTS), frame, from })).catch(() => null);
      if (seq.current !== mine) return;
      // good only from the state it was made for: turned meanwhile, once more when the cube lies still
      if (r && r.moves.length && statesEqual(session.state, from)) {
        setCurrent({ frame, bottom: face, start: r.state, scramble: r.moves });
        setTargetRef.current(formatAlg(r.moves));
        return;
      }
      do await new Promise((ok) => setTimeout(ok, STILL_MS));
      while (performance.now() - lastMoveAt.current < STILL_MS && seq.current === mine);
    }
  }, []);
  // left: nothing goes on
  useEffect(() => () => void seq.current++, []);

  useEffect(() => {
    if (started && cube.connected) void nextTry(bottom);
  }, [started, cube.connected, bottom, focus, nextTry]);
  // marked solved, or corrected by the cube itself: the scramble no longer fits
  const phaseRef = useRef(state.phase);
  phaseRef.current = state.phase;
  const synced = useRef(cube.resyncs);
  useEffect(() => {
    if (synced.current === cube.resyncs) return;
    synced.current = cube.resyncs;
    if (started && phaseRef.current !== "active") void nextTry(bottom);
  }, [cube.resyncs, started, bottom, nextTry]);

  // A turn lost on the way: by the turns seen the F2L is never done, and the beat would go on for ever.
  const [lostTurn, setLostTurn] = useState(false);
  const log = useRef(state.moveLog);
  log.current = state.moveLog;
  const session = cube.session;
  useEffect(() => {
    if (state.phase === "ready") setLostTurn(false);
    if (state.phase !== "active" || !session || !current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = session.on("state", (e) => {
      if (e.reason === "move") return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (passesThrough(current.start, log.current, e.state)) return;
        setTried(null);
        setLostTurn(true);
        void nextTry(current.bottom, LOST_TURN_MS);
      }, LOST_TURN_MS);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [state.phase, session, current, nextTry]);

  const start = useCallback(() => {
    beat.unlock();
    setLost(false);
    setStarted(true);
  }, [beat]);
  // "Start" in the coach's plan was the click; the cube may be handed over a moment later
  const begun = useRef(false);
  useEffect(() => {
    askedDone();
    if (!asked || asked.patterns || !cube.connected || begun.current) return;
    begun.current = true;
    start();
  }, [asked, start, cube.connected]);
  // looking at the patterns, the cube may be turned as one likes: no scramble waits for it
  const openPatterns = () => {
    begun.current = true;
    seq.current++;
    setStarted(false);
    setCurrent(null);
    setTried(null);
    setPatterns(true);
  };
  const connect = () => {
    beat.unlock();
    void cube.connect().then(() => sessionRef.current && start());
  };
  // connected by the button, or by the browser test's simulator
  const wasConnected = useRef(cube.connected);
  useEffect(() => {
    if (wasConnected.current && !cube.connected && started) {
      seq.current++;
      beat.signal("lost");
      setStarted(false);
      setCurrent(null);
      setTried(null);
      setLost(true);
    }
    wasConnected.current = cube.connected;
  }, [cube.connected, started, beat]);

  // ─── the end of a try ───

  // Connected on this page no view has said how the cube is held, and every slot would be named from however it lay
  // then. The scramble was just turned in the grip the page asks for: that is how it is held now.
  const heldAs = state.phase === "ready" ? current?.frame : undefined;
  useEffect(() => {
    if (gyro && heldAs && !isCalibrated(gyro)) calibrateAs(gyro, frameQuaternion(heldAs));
  }, [gyro, heldAs]);
  const alignTo = state.phase === "active" ? gyro : null;
  useEffect(() => {
    alignTo?.alignToGrip();
  }, [alignTo]);

  useEffect(() => {
    if (!current || state.phase !== "active" || !state.moveLog.length) return;
    const now = applyMoves(current.start, state.moveLog.map((m) => m.move).join(" "));
    if (checks.f2lSolved(view(now, current.frame))) signalStop("stage-solved", state.moveLog.at(-1)!.timestamp);
  }, [current, state.phase, state.moveLog, signalStop]);

  // ─── on the way ───

  /** The turns of the F2L, without those that only asked for help. */
  const showing = step === "find" && settings.show;
  const kept = useMemo(() => (current && state.phase === "active" ? ownTurns(state.moveLog, current, showing, clicks) : null), [current, state.phase, state.moveLog, showing, clicks]);
  const at = useMemo(() => (current ? standing(current.start, current.frame, kept?.moves ?? []) : null), [current, kept]);
  const pairsIn = at?.justIn ? at.had.length : null;
  /** Said once: a slot lifted there and back, or help asked for, comes by here again. */
  const heard = useRef<{ of: Try | null; pairs: number }>({ of: null, pairs: 0 });
  useEffect(() => {
    if (!pairsIn || (heard.current.of === current && pairsIn <= heard.current.pairs)) return;
    heard.current = { of: current, pairs: pairsIn };
    // the eyes are on the pieces: heard, where looking begins
    if (pairsIn < 4 && (step === "find" || (step === "two" && pairsIn === 2))) beat.signal("pair");
  }, [pairsIn, step, beat, current]);

  /** Shown since the last pair went in, and nothing turned yet. Nothing comes after the last one. */
  const last = kept?.shown.at(-1);
  const shownNow = last && last.at === kept!.moves.length && at!.had.length < 3 ? last.slot : null;
  const shows = kept?.shown.length ?? 0;
  useEffect(() => {
    if (shows) beat.signal("pair");
  }, [shows, beat]);
  /** How it is done, until it has been done. */
  const neverYet = useMemo(() => !getTrainerAttempts().some((a) => a.shown?.length), [current]);
  const learn = neverYet && !shows;

  const asks = kept?.askedAt.length ?? clicks.length;
  const atRef = useRef(at);
  atRef.current = at;
  // asked: where the pair is; asked again: the way for it
  useEffect(() => {
    const now = atRef.current;
    if (!asks || !now) return setHelp(null);
    setHelp((h) => {
      const way = wayOut(now.v, now.had, h?.way.slot, now.undo);
      return way && { way, had: now.had, shown: h !== null, from: log.current.length };
    });
  }, [asks, current]);
  // the pair is in
  const inNow = at?.had.length ?? 0;
  useEffect(() => setHelp((h) => (h && inNow > h.had.length ? null : h)), [inNow]);
  const left = useMemo(() => {
    if (!help || !current) return [];
    return crossTurns(current.frame, state.moveLog.slice(help.from)).reduce<string[]>((t, m) => advance(t, m), help.way.tokens);
  }, [help, current, state.moveLog]);
  // somebody goes their own way: another one from here
  useEffect(() => {
    const now = atRef.current;
    if (!help?.shown || !now || left.length <= help.way.tokens.length + ASTRAY) return;
    const way = wayOut(now.v, now.had, help.way.slot, now.undo);
    if (way && way.tokens.length < left.length) setHelp({ ...help, way, from: log.current.length });
  }, [left, help]);
  const heldNow = (() => {
    const grip = gyro && isCalibrated(gyro) ? gripRecorder(gyro).grip : null;
    return grip && grip.face.D === current?.bottom ? grip : current?.frame;
  })();
  const shownState = useMemo(() => (help && current ? applyMoves(current.start, state.moveLog.map((m) => m.move).join(" ")) : null), [help, current, state.moveLog]);

  // the patterns are read between tries, never while one is on
  useEffect(() => openF2lPatterns(), []);
  useEffect(() => {
    pauseF2lPatterns(trying);
    return () => pauseF2lPatterns(false);
  }, [trying]);

  const choose = (to: Step) => {
    const again = halted;
    change({ step: to, stepSince: Date.now() });
    setBlockId(null);
    setTried(null);
    setMoved(null);
    setHalted(false);
    setSet([]);
    sitting.current = [];
    if (again) void nextTry(bottom);
  };
  const goOn = () => {
    setHalted(false);
    setTried(null);
    void nextTry(bottom);
  };
  // in a block of the plan the step is the plan's: changing it here would leave the block
  const back = block || inBlock ? null : easier(step);

  const takeEasier = () => (back ? choose(back) : goOn());
  useEffect(() => {
    if (trying || patterns) gesture.disarm();
    else gesture.arm(bottom);
  }, [trying, patterns, started, halted, current, bottom, gesture]);
  /** The try just missed for want of the next pair: it can be seen without its stops. */
  const missed = tried && showsHow(missOf(tried.verdict, step)) ? set.at(-1) : undefined;
  const demo = useWithoutStops();
  /** The try that could not be shown. */
  const [unseen, setUnseen] = useState<string | null>(null);
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (demo.is === "none") setUnseen(askedFor.current);
  }, [demo.is]);
  const see = () => {
    if (!missed || demo.is === "busy" || demo.is === "open") return;
    askedFor.current = missed.id;
    demo.open(missed);
  };
  const canSee = missed !== undefined && unseen !== missed.id;
  const seeLabel = demo.is === "busy" ? "Working it out" : "See it without the stops";

  const judged = useRef<Try | null>(null);
  useEffect(() => {
    if (state.phase !== "done" || !current || judged.current === current || state.startTime === null) return;
    judged.current = current;
    const all = state.moveLog;
    const { moves: own, askedAt, shown: lifts, raw, upTo } = ownTurns(all, current, showing, clicks);
    /** From the first turn that was none of the asking. */
    const off = own[0].relativeMs;
    const shown = lifts.map((s) => ({ ...s, ms: s.ms - off }));
    const moves = own.length < all.length ? own.map((m) => ({ ...m, relativeMs: m.relativeMs - off })) : all;
    const recorder = gyro ? gripRecorder(gyro) : null;
    const first = recorder?.moveNumberAt(all[0].timestamp) ?? null;
    const log = recorder && first !== null ? recorder.forMoves(first, all.length, state.startTime) : null;
    const timeMs = moves.at(-1)!.relativeMs;
    const track = gyro ? takeTrack(state.startTime, all.at(-1)!.timestamp - state.startTime) : null;
    const rotations = (log && track ? rotationSpans(log.rotations, tiltsAndRotations(track, all).grips, track) : []).map((r) => ({ fromMs: r.fromMs - off, toMs: r.toMs - off }));
    // the grip says what was out of sight only if it is known, and the cross is where it has to be
    const sure = recorder && first !== null && gyro && rotationCounting.active && isCalibrated(gyro);
    const input = {
      start: current.start,
      frame: current.frame,
      moves,
      askedAt,
      rotations,
      gripAt: sure
        ? (n: number) => {
            const grip = recorder.gripBefore(first + raw(n));
            return grip?.face.D === current.bottom ? grip : null;
          }
        : undefined,
      known: knownWays(),
    };
    const turned = step === "beat" ? judge({ ...input, pace, usualTurns: usual?.turns ?? DEFAULT_TURNS }) : judgeFree({ ...input, step });
    const ownMs = ownTurnMs(input);
    const had: Evidence[] = shown.length ? evidence({ ...readF2l({ ...input, beat: ownMs }), shown, askedAt, rotations, ownMs }) : [];
    const verdict = withNext(turned, had);
    const miss = missOf(verdict, step);
    const count = collapseIdenticalMoves(moves.map((m) => m.move)).length;
    const attempt: TrainerAttempt = {
      id: crypto.randomUUID(),
      endedAt: Date.now(),
      type: "lookahead",
      face: current.bottom,
      slots: [...SLOTS],
      targetLength: 0,
      scramble: formatAlg(current.scramble),
      timeMs,
      moves,
      ...(rotationCounting.active && log ? { ...log, rotations: log.rotations.map((r) => ({ ...r, after: upTo(r.after), t: r.t - off })) } : {}),
      moveCount: count,
      optimalLength: 0,
      overhead: 0,
      caseState: encodeState(current.start) ?? undefined,
      frameId: current.frame.id,
      passed: verdict.passed,
      ...(step === "beat" ? { pace } : { step }),
      ...(miss ? { missedFor: miss } : {}),
      ...(askedAt.length ? { askedAt, hintUsed: true } : {}),
      ...(showing ? { shown } : {}),
      ...(had.length ? { hadNext: hadOf(had) } : {}),
      isDNF: false,
      cube: activeCubeId(),
    };
    // the block was done before this one: from here on it is just the drill
    const over = block !== null && isDone(block);
    if (over) setBlockId(null);
    const row = rowOfTry(attempt, verdict, ownMs, input.known);
    // what the patterns said before this try: they are read again below
    const statements = f2lReport()?.statements ?? [];
    const mine = [...(over || (!block && isFull(set)) ? [] : set), attempt];
    // the session may leave this page within this: what the try changes is kept in there (services/lookaheadTry)
    const { settings: next, move } = keepTry(attempt, latest.current, { block: over ? null : block, full: isFull(mine), showing });
    change(next);
    refreshF2lPatterns();
    beat.signal(verdict.passed ? "passed" : "failed");
    // after a pass nothing: the hands may go on
    const hadThem = hadText(had, current.frame);
    if (!verdict.passed) say((verdict.why === "next" && hadThem) || fact(verdict));
    const misses = getTrainerAttempts().filter((a) => a.type === "lookahead" && stepOf(a) === step).sort((a, b) => b.endedAt - a.endedAt).slice(0, LATELY).map((a) => a.missedFor);
    setTried({ verdict, next: nextText({ verdict, step, row, statements, misses, inside: insideOf(attempt, verdict, ownMs) }), had: hadThem });
    setSet(mine);
    setMoved(move && { from: step, move });
    sitting.current = [...sitting.current, { passed: verdict.passed }];
    if (move?.why) {
      sitting.current = [];
    } else if (lostBadly(sitting.current)) {
      sitting.current = [];
      seq.current++;
      setCurrent(null);
      setHalted(true);
      return;
    }
    void nextTry(current.bottom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, current]);

  // ─── the page ───

  const progress = selectCurrentProgress(state);
  const tracking = selectTracking(state);
  const scramble = useMemo(() => current?.scramble.map((m) => formatAlg([m])) ?? [], [current]);
  const frame = frameForBottom(bottom);
  const setPace = (p: number) => change({ pace: clampPace(p), streak: 0 });

  const setDone = tried !== null && (block ? isDone(block) : isFull(set));
  // all tries of the block, also those from before a reload: one set, one count
  const size = block?.target ?? 0;
  const reached = useMemo(() => {
    if (!setDone || !goal) return null;
    const tries = getTrainerAttempts().filter((a) => a.type === "lookahead" && !a.retry);
    return setText(goal, setResultOf(goal, tries.slice(-size)));
  }, [setDone, goal, size]);
  const hadSet = useMemo(() => {
    const tries = (block ? getTrainerAttempts().filter((a) => a.type === "lookahead").slice(-size) : set).flatMap((a) => a.hadNext ?? []);
    const [had, n] = tries.reduce(([h, m], x) => [h + x.had, m + x.n], [0, 0]);
    return setDone && n ? hadLine(had, n) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setDone, set, size]);
  const bottomName = colour(bottom).toLowerCase();
  const next = moved ? moveText(moved.from, moved.move) : null;
  const blockDone = useBlockDone(inBlock);
  const skip = () => void nextTry(bottom);
  /** What the page's button says between two tries, and so what four turns of the bottom do. */
  const press = !started ? { label: "Start", does: start } : blockDone ? { label: afterWords(), does: afterBlock } : halted ? { label: back ? `Go to "${STEP_NAME[back]}"` : "Go on", does: takeEasier } : setDone ? { label: "See your F2L patterns", does: openPatterns } : canSee ? { label: seeLabel, does: see } : { label: tried ? ANOTHER : "Skip", does: skip };
  pressRef.current = cube.connected && !trying && !patterns && (!started || halted || current) ? press.does : null;
  if (trying) {
    // (a pair shown before the first turn: the clock runs, but nothing is turned yet)
    const untouched = state.phase === "ready" || kept?.moves.length === 0;
    const said = shownNow ? shownPrompt(shownNow, current.frame) : untouched ? prompt(step, null, showing, learn) : pairsIn === null ? null : prompt(step, pairsIn, showing, learn);
    // a block that is for something of its own (a slot, a stuck piece) says what to look at
    const own = untouched && !shownNow && (step === "beat" || (how && how.id !== STEP_HOW[step].id)) ? howTo(how ?? STEP_HOW[step]).cue : null;
    const look = own ? lookAt(how ?? STEP_HOW[step]) : null;
    // where the next pair is shown both are needed, and the offer of help waits
    const cues = [own, !own || showing ? said?.line : null].filter((c) => c);
    return (
      <main className={`${PAGE} ${SCREEN} gap-6 pb-4`}>
        <BeatLight beat={settings.light ? light : null} />
        {inBlock && <SessionLine block={inBlock} brief turning={!untouched} />}
        {help && heldNow && shownState ? (
          <WayOut help={help} tokens={left} state={shownState} frame={current.frame} held={heldNow} />
        ) : (
          <div data-now="say" className="flex flex-col gap-3">
            {said && <p className="text-[28px] font-semibold leading-tight text-white"><Named>{said.title}</Named></p>}
            {said && cues.length > 0 && (
              <div className="flex items-start gap-5">
                {own && look && <LookPicture look={look} className="mt-1" />}
                <div className="flex flex-col gap-3">
                  {cues.map((c) => (
                    <p key={c} className="max-w-prose text-[22px] leading-snug text-gray-300">
                      <Named>{c}</Named>
                    </p>
                  ))}
                </div>
              </div>
            )}
            {said && showing && learn && !shownNow && <SlotTurns />}
          </div>
        )}
        <div className="mt-auto pt-6">
          {help?.shown ? (
            <button className={`${QUIET} -ml-3`} onClick={skip}>
              Skip
            </button>
          ) : (
            <NextButton label={help ? "Show the way" : "Help"} onClick={() => setClicks((c) => [...c, state.moveLog.length])} bottom={bottom}>
              <button className={QUIET} onClick={skip}>
                Skip
              </button>
            </NextButton>
          )}
        </div>
      </main>
    );
  }

  if (patterns) return <Patterns fromDrill={!asked?.patterns} onBack={() => (setPatterns(false), cube.connected && start())} />;

  // one sentence: of the set once it is done, else for the next try
  const ofSet = !setDone ? null : block ? (reached ?? ([hadSet, next].filter(Boolean).join(" ") || null)) : `${set.filter((a) => a.passed).length} passed. ${hadSet ?? ""} ${next ?? ""}`;
  return (
    <main className={`flex flex-col ${PAGE} gap-6 pb-4`}>
      {inBlock && <SessionLine block={inBlock} brief={halted} bottom={cube.connected && !halted ? bottom : null} />}
      {!started ? (
        <div className="flex flex-col gap-6">
          {!inBlock && (
            <div className="flex flex-col gap-2">
              <h1 className="text-[28px] font-semibold leading-tight text-white">Lookahead</h1>
              <p className="max-w-prose text-[22px] leading-snug text-gray-200">{WHAT}</p>
              <GoOnLine block={openLookaheadBlock()} />
            </div>
          )}
          {lost && <p className="text-[22px] leading-snug text-gray-100">The cube disconnected. That try does not count.</p>}
          {!inBlock && <StepChoice step={step} onStep={choose} />}
          {cube.error && !cube.connected && <p className="text-[15px] text-gray-200">{cube.error}</p>}
          <NextButton label={cube.connected ? "Start" : "Connect cube"} onClick={cube.connected ? start : connect} bottom={cube.connected ? bottom : null} main>
            {!inBlock && (
              <button className={QUIET} onClick={openPatterns}>
                Your F2L patterns
              </button>
            )}
          </NextButton>
        </div>
      ) : (
        <>
          {halted ? (
            <div data-now="say" className="flex flex-col gap-4">
              <p className="text-[28px] font-semibold leading-tight text-white">Four missed in a row. Stop here for a moment.</p>
              <p className="max-w-prose text-[22px] leading-snug text-gray-200"><Named>{haltText(block || inBlock ? "find" : step, bottomName)}</Named></p>
              <NextButton label={press.label} onClick={press.does} bottom={bottom} main>
                {back && (
                  <button className={QUIET} onClick={goOn}>
                    Stay with this step
                  </button>
                )}
                {canSee && (
                  <button className={QUIET} onClick={see}>
                    {seeLabel}
                  </button>
                )}
              </NextButton>
            </div>
          ) : (
          <div className={SETUP}>
            <HoldLabel frame={frame} title={tried && !blockDone ? "Next scramble" : undefined} known={!!tried} />
            <div className={SCRAMBLE}>
            <MoveSequenceDisplay moves={scramble} progress={progress} tracking={tracking} displayFrame={frame} onTooFarOff={skip} shorterAnew={scramble.length} loading={!current} loadingText="Next scramble" completeText="" />
            </div>
          </div>
          )}
          {lostTurn && <p className="text-[22px] leading-snug text-gray-100">The cube lost a turn. That try does not count.</p>}
          {tried && <Result verdict={tried.verdict} next={halted || ofSet ? null : tried.next} had={tried.had} />}
          {missed && !canSee && <p className="text-[18px] text-gray-300">This F2L cannot be shown.</p>}
          {ofSet && !halted && (
            <div className="flex flex-col gap-2">
              {!block && <Tally passed={set.filter((a) => a.passed).length} done={set.length} size={16} />}
              <p className="max-w-prose text-[22px] leading-snug tabular-nums text-gray-200">
                <Named>{ofSet}</Named>
              </p>
            </div>
          )}
          {!halted && !blockDone && (
            <NextButton label={press.label} onClick={press.does} bottom={bottom} main={setDone} disabled={!current && !setDone}>
              {canSee && !setDone && (
                <button className={QUIET} onClick={skip}>
                  {ANOTHER}
                </button>
              )}
              {!inBlock && !setDone && (
                <button className={QUIET} onClick={openPatterns}>
                  Your F2L patterns
                </button>
              )}
            </NextButton>
          )}
        </>
      )}
      {demo.dialog}
      {!inBlock && <Controls step={step} onStep={started ? choose : undefined} settings={settings} pace={settings.pace === null && !usual ? null : pace} bottom={bottom} onPace={setPace} onChange={change} />}
    </main>
  );
}
