/**
 * Lookahead: whole F2Ls from a solved cross, turned to a beat slow enough to
 * find the next pair while this one goes in. The biggest lever on the way to
 * sub-12 (docs/coach/01-research.md 2.2, 3).
 *
 * One mode: one turn a beat. Passed when there was no stop between two pairs,
 * no turns that achieved nothing, and the F2L kept up with the beat
 * (logic/lookahead/judge); two in a row raise the beat, a miss lowers it
 * (logic/lookahead/pace). So whoever does not see the next pair gains nothing
 * by turning on, and the page says so: stop and look, the beat comes down.
 *
 * After a try there is one fact; what keeps happening is shown over many
 * (components/lookahead/Patterns), offered after every SET tries and there
 * whenever no try is going on. A pattern may bring F2Ls of its own kind
 * (`focus`) until it is dropped or the page is left.
 *
 * The hands stay on the cube: the scramble starts from wherever the cube is,
 * the beat sets in when it is done, the first turn starts the try, the last
 * pair ends it, and the next scramble is there. From the scramble's last turn
 * to the last pair the page is empty: nothing on it is worth a look.
 *
 * Time is the cube's own clock (the moves' timestamps); the beat is the audio
 * clock's (services/beat). React only learns afterwards how it went.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Frame, type Move, type State, applyMoves, checks, encodeState, formatAlg, statesEqual, view } from "@wodzik/cubecore/core";
import type { Face } from "@wodzik/cubecore/core";
import { BeatLight } from "../components/lookahead/BeatLight";
import { Controls } from "../components/lookahead/Controls";
import { Patterns } from "../components/lookahead/Patterns";
import { Result } from "../components/lookahead/Result";
import { PRIMARY, QUIET } from "../components/coach/parts";
import { MoveSequenceDisplay } from "../components/MoveSequenceDisplay";
import { useOrientationTrack } from "../hooks/useOrientationTrack";
import { useRotationCounting } from "../hooks/useRotationCounting";
import { useSmartCube } from "../hooks/useSmartCube";
import { isDone } from "../logic/coach/progress";
import { passesThrough } from "../logic/crossTraining/doneWatch";
import { rotationSpans } from "../logic/insights/rotations";
import type { Focus } from "../logic/f2lPatterns/focus";
import { frameQuaternion } from "../logic/frameView";
import { SET, howTo } from "../logic/f2lPatterns/howTo";
import type { Goal } from "../logic/f2lPatterns/patterns";
import { type Practice, focusText, setText } from "../logic/f2lPatterns/words";
import { type Verdict, judge } from "../logic/lookahead/judge";
import { DEFAULT_PACE, DEFAULT_TURNS, type PaceState, STEP, clampPace, nextPace } from "../logic/lookahead/pace";
import { collapseIdenticalMoves } from "../logic/moveReduction";
import { tiltsAndRotations } from "../logic/orientationTrack";
import { BOTTOM_COLOURS, SLOTS, f2lKeep, frameForBottom } from "../logic/trainerCatalog";
import { Beat } from "../services/beat";
import { coachProgressChanged, todaysPlan } from "../services/coachPlan";
import { activeCubeId } from "../services/cubeRegistry";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { calibrateAs, gripRecorder, isCalibrated } from "../services/gyroOrientation";
import { knownWays, setResultOf, startPractice } from "../services/f2lPatterns";
import { type FromSolves, type LookaheadSettings, focusScramble, lookaheadSettings, readUsual, saveLookaheadSettings, askedDone, whatWasAsked } from "../services/lookahead";
import { openTab } from "../services/tabNav";
import { saveTrainerAttempt } from "../services/trainerStore";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import type { SessionConfig } from "../types/session";
import type { TrainerAttempt } from "../types/trainer";

const CONFIG: SessionConfig = { mode: "solve", startMethod: ["cube-move"], stopMethod: ["stage-solved"], useInspection: false, inspectionSeconds: 15 };
/** Scrambled and put aside: the beat stops. The first turn brings it back. */
const PATIENCE_MS = 60_000;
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
  return (
    <SessionProvider config={CONFIG}>
      <Lookahead />
    </SessionProvider>
  );
}

const colour = (f: Face) => BOTTOM_COLOURS.find(([x]) => x === f)![1];

function Lookahead() {
  const { state, submitCubeMove, setTarget, signalStop } = useSession();
  const [asked] = useState(whatWasAsked);
  const [settings, setSettings] = useState<LookaheadSettings>(() => {
    const kept = lookaheadSettings();
    return asked?.pace ? { ...kept, pace: clampPace(asked.pace), streak: 0 } : kept;
  });
  const [focus, setFocus] = useState<Focus | null>(asked?.focus ?? null);
  const [patterns, setPatterns] = useState(false);
  const [usual, setUsual] = useState<FromSolves | null>(null);
  const [started, setStarted] = useState(false);
  const [lost, setLost] = useState(false);
  const [current, setCurrent] = useState<Try | null>(null);
  const [tried, setTried] = useState<Verdict | null>(null);
  /** The tries of this set (as Patterns: SET of them), and what they are counted by. */
  const [set, setSet] = useState<TrainerAttempt[]>([]);
  const [goal, setGoal] = useState<Goal | null>(asked?.goal ?? null);

  const change = useCallback((patch: Partial<LookaheadSettings>) => setSettings((s) => ({ ...s, ...patch })), []);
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
  const cube = useSmartCube({
    onMove: (move, t) => {
      lastMoveAt.current = performance.now();
      submitCubeMove(move, t);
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
  const running = trying && visible && !asleep;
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
  // "Start" in the coach's plan was the click
  useEffect(() => {
    askedDone();
    if (asked && sessionRef.current) start();
  }, [asked, start]);
  // looking at the patterns, the cube may be turned as one likes: no scramble waits for it
  const openPatterns = () => {
    seq.current++;
    setStarted(false);
    setCurrent(null);
    setTried(null);
    setPatterns(true);
  };
  const practise = (p: Practice) => {
    if (p.type !== "drill") return startPractice(p);
    const to = p.pace ?? (p.slower ? pace - STEP : null);
    if (to !== null) change({ pace: clampPace(to), streak: 0 });
    setFocus(p.focus);
    setGoal(p.goal ?? null);
    setSet([]);
    setPatterns(false);
    if (cube.connected) start();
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

  const judged = useRef<Try | null>(null);
  useEffect(() => {
    if (state.phase !== "done" || !current || judged.current === current || state.startTime === null) return;
    judged.current = current;
    const moves = state.moveLog;
    const recorder = gyro ? gripRecorder(gyro) : null;
    const first = recorder?.moveNumberAt(moves[0].timestamp) ?? null;
    const log = recorder && first !== null ? recorder.forMoves(first, moves.length, state.startTime) : null;
    const timeMs = moves.at(-1)!.timestamp - state.startTime;
    const track = gyro ? takeTrack(state.startTime, timeMs) : null;
    const rotations = log && track ? rotationSpans(log.rotations, tiltsAndRotations(track, moves).grips, track) : [];
    // the grip says what was out of sight only if it is known, and the cross is where it has to be
    const sure = recorder && first !== null && gyro && rotationCounting.active && isCalibrated(gyro);
    const usualTurns = usual?.turns ?? DEFAULT_TURNS;
    const verdict = judge({
      start: current.start,
      frame: current.frame,
      moves,
      pace,
      usualTurns,
      rotations,
      gripAt: sure
        ? (n) => {
            const grip = recorder.gripBefore(first + n);
            return grip?.face.D === current.bottom ? grip : null;
          }
        : undefined,
      known: knownWays(),
    });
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
      ...(rotationCounting.active && log ? log : {}),
      moveCount: count,
      optimalLength: 0,
      overhead: 0,
      caseState: encodeState(current.start) ?? undefined,
      frameId: current.frame.id,
      passed: verdict.passed,
      pace,
      isDNF: false,
      cube: activeCubeId(),
    };
    saveTrainerAttempt(attempt);
    coachProgressChanged();
    beat.signal(verdict.passed ? "passed" : "failed");
    const before: PaceState = { pace, streak: settings.streak };
    const now = nextPace(before, verdict.passed);
    change(now);
    setTried(verdict);
    setSet((x) => [...(x.length >= SET ? [] : x), attempt]);
    void nextTry(current.bottom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, current]);

  // ─── the page ───

  const progress = selectCurrentProgress(state);
  const tracking = selectTracking(state);
  const scramble = useMemo(() => current?.scramble.map((m) => formatAlg([m])) ?? [], [current]);
  const frame = frameForBottom(bottom);
  const plan = todaysPlan()?.blocks.find((b) => b.skill === "lookahead" && b.startedAt !== null) ?? null;
  const setPace = (p: number) => change({ pace: clampPace(p), streak: 0 });

  const setDone = tried !== null && set.length >= SET;
  const reached = useMemo(() => (setDone && goal ? setText(goal, setResultOf(goal, set)) : null), [setDone, goal, set]);

  // what to do comes just before the try, not as a lesson after it
  const cue = goal && howTo(goal.key, { ...goal.habit, holds: goal.holds }).steps[0];
  if (trying)
    return (
      <main className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-4xl flex-col px-4 py-6 sm:px-6 sm:py-10">
        <BeatLight beat={settings.light ? light : null} />
        {state.phase === "ready" && (
          <div className="flex flex-col gap-3">
            <p className="text-[28px] font-semibold leading-tight text-white">Find your first pair, then go with the beat</p>
            <p className="max-w-prose text-[22px] leading-snug text-gray-300">{cue ?? "When you don’t see the next pair, stop and look."}</p>
          </div>
        )}
        <button className={`${QUIET} -ml-3 mt-auto self-start font-normal text-gray-500`} onClick={() => void nextTry(bottom)}>
          Another scramble
        </button>
      </main>
    );

  const drop = () => {
    setFocus(null);
    setGoal(null);
  };
  const practised = (focus || goal) && <Practising focus={focus} done={set.length} onDrop={drop} />;

  if (patterns) return <Patterns onPractise={practise} onBack={() => (setPatterns(false), cube.connected && start())} />;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-6 sm:px-6 sm:py-10">
      {!started ? (
        <div className="flex flex-col gap-6">
          <h1 className="text-[28px] font-semibold leading-tight text-white">Lookahead</h1>
          {lost && <p className="text-[22px] leading-snug text-gray-100">The cube disconnected. That try does not count.</p>}
          <p className="max-w-prose text-[22px] leading-snug text-gray-200">You get an F2L with the cross done. Make one turn on every beat, and look for the next pair while this one goes in.</p>
          <p className="max-w-prose text-[22px] leading-snug text-gray-200">When you don’t see the next pair, stop and look. Don’t turn just to keep the beat: the beat slows down until you can follow.</p>
          <p className="max-w-prose text-[15px] text-gray-400">
            A stop between two pairs is a miss, and so are turns for nothing. Two passed in a row and the beat gets faster.
            {settings.pace === null && usual && usual.solves > 0 && ` ${usual.start} is 60 % of your usual F2L pace, a rule of thumb to begin with.`}
          </p>
          {cube.error && !cube.connected && <p className="text-[15px] text-gray-200">{cube.error}</p>}
          {practised}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button className={PRIMARY} onClick={cube.connected ? start : connect}>
              {cube.connected ? "Start the beat" : "Connect cube"}
            </button>
            <button className={`${QUIET} max-sm:-ml-3`} onClick={openPatterns}>
              Your F2L patterns
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex min-h-28 flex-col gap-4 sm:min-h-32">
            <p className="text-[22px] leading-snug text-gray-200">
              {colour(frame.face.U)} on top, {colour(frame.face.F).toLowerCase()} in front
            </p>
            <MoveSequenceDisplay moves={scramble} progress={progress} tracking={tracking} displayFrame={frame} onTooFarOff={() => void nextTry(bottom)} loading={!current} loadingText="Next scramble" completeText="" className="-ml-3 sm:-ml-4 [&_.act-sequence::part(moves)]:justify-start! [&_.act-sequence::part(undo)]:justify-start!" />
          </div>
          {lostTurn && <p className="text-[22px] leading-snug text-gray-100">The cube lost a turn. That try does not count.</p>}
          {tried && <Result verdict={tried} />}
          {!setDone && practised}
          {setDone ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <p className="text-[22px] leading-snug tabular-nums text-gray-200">
                {reached ?? `${SET} tries, ${set.filter((a) => a.passed).length} passed.`}
              </p>
              <button className={PRIMARY} onClick={openPatterns}>
                See your F2L patterns
              </button>
            </div>
          ) : (
            <button className={`${QUIET} -ml-3 self-start`} onClick={openPatterns}>
              Your F2L patterns
            </button>
          )}
          {plan && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-lg tabular-nums text-gray-300">
              {isDone(plan) ? `That was the set, ${plan.passed} of ${plan.target} passed.` : `${plan.done} of ${plan.target} done${plan.done ? `, ${plan.passed} passed` : ""}`}
              {isDone(plan) && (
                <button className={`${QUIET} max-sm:-ml-3`} onClick={() => openTab("coach")}>
                  Back to the plan
                </button>
              )}
            </div>
          )}
        </>
      )}
      <Controls settings={settings} pace={settings.pace === null && !usual ? null : pace} bottom={bottom} onPace={setPace} onChange={change} />
    </main>
  );
}

/** What this set is for, how far it is, and the way out of it. */
function Practising({ focus, done, onDrop }: { focus: Focus | null; done: number; onDrop: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <p className="text-[18px] tabular-nums text-gray-300">
        {focus && `${focusText(focus)} `}
        {done % SET} of {SET} tries done.
      </p>
      <button className={`${QUIET} max-sm:-ml-3`} onClick={onDrop}>
        Stop practising this
      </button>
    </div>
  );
}
