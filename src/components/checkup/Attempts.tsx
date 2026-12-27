/**
 * The attempts of a check-up, one after the other, without a click: the
 * scramble leads into the attempt, its last turn into the next scramble, and
 * last-layer cases come up on the screen by themselves once the hands rest.
 * The scrambles, cases and gestures are those of the trainers; what comes next
 * is logic/checkup/tasks.
 *
 * Every attempt is handed over at once (`onTrial`), so stopping costs nothing.
 * While the cube is turned the page is empty. The bottom face four times: an F2L
 * once more, a last-layer case is not known, and a cross that was begun is a
 * plan that did not hold: it counts as lost, or only the good ones would.
 */

import { CUBE_ROOM, cubeSide, PAGE, REST, SCREEN } from "../practice/layout";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Face, IDENTITY_FRAME, type State, applyMoves, buildMask, checks, decodeState, formatAlg, invert, isSolved, parseAlg, statesEqual, view as viewOf } from "@wodzik/cubecore/core";
import { CFOP_MASKS } from "@wodzik/cubecore/cfop";
import { useCaseViewPrefs } from "../../hooks/useCaseViewPrefs";
import { useSmartCube, useSmartCubeConnection } from "../../hooks/useSmartCube";
import { strayed } from "../../logic/algDrill/round";
import { CROSSES, CROSS_LENGTH, CROSS_WARMUP, type Next, REPS, SETS, minutesLeft, nextOf } from "../../logic/checkup/tasks";
import type { Run, Trial } from "../../logic/checkup/types";
import { LOST_MS } from "../../logic/checkup/measure";
import { GESTURE_TURNS, createRetryGesture } from "../../logic/crossTraining/retryGesture";
import { afterSlip, untilStill } from "../../logic/crossTraining/scrambling";
import { shortScramble } from "../../logic/crossTraining/shortScramble";
import { sequenceProgress } from "../../logic/cubecoreSequence";
import { collapseIdenticalMoves } from "../../logic/moveReduction";
import { BOTTOM_COLOURS, frameForBottom } from "../../logic/trainerCatalog";
import { setAttemptRunning } from "../../services/attemptState";
import { cubecoreSolver } from "../../services/cubecoreSolver";
import { playTrainerSound } from "../../services/trainerSounds";
import type { MoveRecord } from "../../types/session";
import { CubeVisualisation, type CubeVisualisationRef } from "../CubeVisualisation";
import { MoveSequenceDisplay } from "../MoveSequenceDisplay";
import { QUIET } from "../coach/parts";
import { HoldLabel } from "../crossTraining/HoldLabel";
import { NoCube } from "../crossTraining/NoCube";
import { Named } from "../practice/Named";
import { TurnRound } from "../practice/FourTimes";

/** No turn for this long with the F2L still in: that was the algorithm, solved or not. */
const REST_MS = 900;
/** A cross or an F2L left alone this long: the way out is shown again. */
const STUCK_MS = 4000;
/** Fewer turns, those of the top left out, are no algorithm. */
const ALGORITHM_TURNS = 5;
/** A case comes up this long after the last turn, and up to so much later: nobody can start by the clock. */
const COVER_MS = 1500;
const COVER_MORE_MS = 1000;

/** scramble: finding one, or doing it. ready: the first turn starts it. covered: a case is about to come up. */
type Phase = "scramble" | "covered" | "ready" | "turning";
interface Current {
  next: Next;
  start: State;
  /** null: only on the screen. */
  scramble: { text: string; from: State } | null;
}

const CASE = cubeSide();

interface Props {
  run: Run;
  /** One attempt, or for a last-layer case nobody knows its two. */
  onTrial: (...trials: Trial[]) => void;
  onStop: () => void;
}

export function Attempts({ run, onTrial, onStop }: Props) {
  const frame = useMemo(() => frameForBottom(run.bottom as Face), [run.bottom]);
  const connection = useSmartCubeConnection();
  const session = useRef(connection?.session);
  session.current = connection?.session;
  const viewPrefs = useCaseViewPrefs(false, "practice");
  const next = nextOf(run);
  /** The same until the attempt is over, then another: what an attempt is prepared for. */
  const step = run.trials.length;

  const [phase, setPhaseState] = useState<Phase>("scramble");
  const phaseRef = useRef<Phase>("scramble");
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const [current, setCurrentState] = useState<Current | null>(null);
  const currentRef = useRef<Current | null>(null);
  const setCurrent = (c: Current | null) => {
    currentRef.current = c;
    setCurrentState(c);
  };
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const movesRef = useRef<MoveRecord[]>([]);
  const keep = (list: MoveRecord[]) => {
    movesRef.current = list;
    setMoves(list);
  };
  const [failed, setFailed] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [note, setNote] = useState("");
  const lastTurnAt = useRef(-Infinity);
  const shownAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [gesture] = useState(createRetryGesture);
  const cubeRef = useRef<CubeVisualisationRef>(null);
  /** Counts the preparations: what was found for an older one is thrown away. */
  const asking = useRef(0);

  const getReady = () => {
    setPhase("ready");
    gesture.arm(frame.face.D);
  };
  const uncoverSoon = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      shownAt.current = performance.now();
      getReady();
    }, COVER_MS + Math.random() * COVER_MORE_MS);
  };

  const prepare = async (n: Next) => {
    const ticket = ++asking.current;
    clearTimeout(timer.current);
    setFailed(false);
    setStuck(false);
    keep([]);
    gesture.disarm();
    if (n.task === "ll") {
      const start = decodeState(run.ll[n.case].state)!;
      setCurrent({ next: n, start, scramble: null });
      // not at once: the cube on the screen may only just have been put there
      setTimeout(() => ticket === asking.current && cubeRef.current?.setState(start));
      setPhase("covered");
      return uncoverSoon();
    }
    setCurrent(null);
    setPhase("scramble");
    const dropped = () => ticket !== asking.current;
    await untilStill(() => lastTurnAt.current, dropped);
    const from = session.current?.state;
    if (dropped() || !from) return;
    // an F2L solved before, whatever its last layer: the short way there
    const known = n.task === "f2l" ? run.ways?.[n.set] : undefined;
    const f2lIn = (s: State) => checks.f2lSolved(viewOf(s, frame));
    if (known && f2lIn(from)) return setCurrent({ next: n, start: applyMoves(from, known), scramble: { text: known, from } });
    // "once more" before anything was turned: it is there already
    if (known && f2lIn(applyMoves(from, formatAlg(invert(parseAlg(known)))))) {
      setCurrent({ next: n, start: from, scramble: { text: "", from } });
      return getReady();
    }
    const solver = cubecoreSolver();
    const short = n.task === "cross" ? shortScramble(from, frame, CROSS_LENGTH) : null;
    const start = short?.state ?? decodeState(run.f2l[n.task === "f2l" ? n.set : 0])!;
    const to = (options?: { maxLength: number }) => solver.solveBetween(from, start, options).catch(() => null);
    // 21 turns or fewer turn up in milliseconds; on a machine too busy for that, a slightly longer way does
    const way = short?.moves ?? (await to()) ?? (await to({ maxLength: 25 }));
    await untilStill(() => lastTurnAt.current, dropped);
    if (dropped()) return;
    const now = session.current?.state;
    // turned meanwhile: from where it is now
    if (now && !statesEqual(now, from)) return void prepare(n);
    if (!way) return setFailed(true);
    setCurrent({ next: n, start, scramble: { text: formatAlg(way), from } });
    // "once more" before anything was turned: it is there already
    if (!way.length) getReady();
  };

  const finish = (ok = true) => {
    clearTimeout(timer.current);
    const { next: n } = currentRef.current!;
    const list = movesRef.current;
    const at = Date.now();
    const ms = Math.round(list.at(-1)!.timestamp - list[0].timestamp);
    const turns = collapseIdenticalMoves(list.map((m) => m.move)).length;
    setNote("");
    // over at once: a turn before the next one is on the page belongs to nothing
    setCurrent(null);
    if (n.task === "ll") {
      onTrial({ task: "ll", at, case: n.case, again: n.again, ok, lookMs: Math.round(Math.max(0, list[0].timestamp - shownAt.current)), ms });
      return;
    }
    playTrainerSound("ready");
    const stopMs = Math.round(Math.max(0, ...list.slice(1).map((m, i) => m.timestamp - list[i].timestamp)));
    onTrial(n.task === "cross" ? { task: "cross", at, ms, turns, stopMs } : { task: "f2l", at, set: n.set, ms, turns });
  };

  /** The hands rest after a last-layer case. */
  const settle = () => {
    const c = currentRef.current;
    if (phaseRef.current !== "turning" || c?.next.task !== "ll") return;
    if (movesRef.current.filter((m) => m.move[0] !== frame.face.U).length < ALGORITHM_TURNS) return;
    const s = viewOf(applyMoves(c.start, movesRef.current.map((m) => m.move).join(" ")), frame);
    if (!checks.f2lSolved(s)) return setStuck(true);
    // solved but for the top: the last turn is no part of what is asked
    finish(run.ll[c.next.case].kind === "pll" && ["U", "U2", "U'"].some((u) => isSolved(applyMoves(s, u))));
  };

  const again = () => {
    const n = currentRef.current?.next;
    if (!n) return;
    const list = movesRef.current;
    if (n.task === "cross" && list.length > GESTURE_TURNS) {
      setCurrent(null);
      setNote("");
      const ms = Math.round(list[list.length - 1 - GESTURE_TURNS].timestamp - list[0].timestamp);
      return onTrial({ task: "cross", at: Date.now(), ms, turns: collapseIdenticalMoves(list.slice(0, -GESTURE_TURNS).map((m) => m.move)).length, stopMs: Math.max(ms, LOST_MS + 1), gaveUp: true });
    }
    if (n.task !== "ll") return void prepare(n);
    clearTimeout(timer.current);
    setCurrent(null);
    const none = { task: "ll", at: Date.now(), case: n.case, ok: false, lookMs: 0, ms: 0 } as const;
    onTrial(...(n.again ? [{ ...none, again: true }] : [{ ...none, again: false }, { ...none, again: true }]));
  };

  const cube = useSmartCube({
    onMove: (move, timestamp) => {
      lastTurnAt.current = performance.now();
      const c = currentRef.current;
      const p = phaseRef.current;
      if (!c || !move) return;
      if (p === "covered") return uncoverSoon();
      let list: MoveRecord[] = [
        ...movesRef.current,
        { move, timestamp, relativeMs: movesRef.current.length ? timestamp - movesRef.current[0].timestamp : 0, phase: p === "scramble" ? "setup" : "active" },
      ];
      if (p === "scramble") {
        if (!sequenceProgress(c.scramble!.text, { start: c.scramble!.from, frame: IDENTITY_FRAME }, list.map((m) => m.move))?.complete) return keep(list);
        keep([]);
        shownAt.current = timestamp;
        return getReady();
      }
      if (c.next.task === "ll") cubeRef.current?.addMove(move);
      else {
        // one turn too many after the scramble, taken back: no start
        const rest = afterSlip(list, shownAt.current);
        if (rest) {
          list = rest;
          if (!list.length) {
            clearTimeout(timer.current);
            keep(list);
            return setPhase("ready");
          }
        }
      }
      keep(list);
      if (p === "ready") setPhase("turning");
      if (gesture.push(move, timestamp)) return again();
      setStuck(false);
      const s = viewOf(applyMoves(c.start, list.map((m) => m.move).join(" ")), frame);
      if (c.next.task !== "ll") {
        if (c.next.task === "cross" ? checks.crossSolved(s) : checks.f2lSolved(s)) return finish();
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setStuck(true), STUCK_MS);
        return;
      }
      const oll = run.ll[c.next.case].kind === "oll";
      if (oll ? checks.f2lSolved(s) && checks.topOriented(s) : isSolved(s)) return finish();
      clearTimeout(timer.current);
      timer.current = setTimeout(settle, REST_MS);
    },
  });

  useEffect(() => {
    // it went with an attempt in the hands: that one is gone
    if (!cube.connected && phaseRef.current === "turning") {
      setNote("The cube disconnected. That one does not count.");
      setPhase("scramble");
    }
    if (next && cube.connected) void prepare(next);
    return () => {
      asking.current++;
      clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, cube.connected]);

  // Somewhere else than its turns say (one got lost, "Mark as solved"): this attempt leads nowhere.
  useEffect(() => {
    const c = currentRef.current;
    const now = session.current?.state;
    if (!c?.scramble || !now) return;
    const scrambling = phaseRef.current === "scramble";
    if (!strayed(now, scrambling ? c.scramble.from : c.start, movesRef.current)) return;
    if (!scrambling) setNote("The cube lost a turn. That one does not count, here it is again.");
    void prepare(c.next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cube.resyncs]);

  const turning = phase === "turning";
  // A cube that breaks off now takes the attempt with it (hooks/useSmartCube).
  useEffect(() => {
    if (!turning) return;
    const me = {};
    setAttemptRunning(me, true);
    return () => setAttemptRunning(me, false);
  }, [turning]);

  const kind = next?.task === "ll" ? run.ll[next.case].kind : "oll";
  const mask = useMemo(() => buildMask(kind === "oll" ? CFOP_MASKS.oll : CFOP_MASKS.pll, frame), [kind, frame]);
  if (!next) return null;
  const bottom = BOTTOM_COLOURS.find(([f]) => f === run.bottom)![1].toLowerCase();
  const { part, count, title, text } = said(next, kind, run.ll.length, phase === "scramble");
  const times = next.task === "f2l" ? run.trials.flatMap((t) => (t.task === "f2l" && t.set === next.set ? [t.ms] : [])) : [];
  const scramble = current?.scramble;

  return (
    <main className={`${PAGE} ${SCREEN} gap-6 pb-4`} data-testid="attempts" data-phase={phase} data-step={step}>
      <div className={`flex flex-col gap-3 ${turning ? "invisible" : ""}`}>
        <p className="text-[15px] tabular-nums text-gray-400">
          Part {part} of {run.ll.length ? 3 : 2}, {count}. About {minutesLeft(run)} min left.
        </p>
        <h1 className="text-[28px] font-semibold leading-tight text-white">{title}</h1>
        <p className="max-w-[44ch] text-pretty text-[22px] leading-snug text-gray-200"><Named>{text}</Named></p>
        {times.length > 0 && (
          <p className="flex flex-wrap gap-x-5 text-[22px] tabular-nums text-gray-300">
            {times.map((t, i) => (
              <span key={i}>{(t / 1000).toFixed(1)} s</span>
            ))}
          </p>
        )}
        {note && <p className="text-[18px] text-gray-200"><Named>{note}</Named></p>}
      </div>

      {!cube.connected ? (
        <NoCube lost={null} virtual={false} error={cube.error} onConnect={() => void cube.connect()} />
      ) : next.task === "ll" ? (
        <div className="flex flex-1 flex-col gap-3 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
          {/* held another way round, the algorithm for the case on the screen does another one */}
          <div className={turning ? "invisible" : ""}>
            <HoldLabel frame={frame} />
          </div>
          <div className={REST} data-testid="case">
          <div className={CUBE_ROOM}>
          <div className="relative mx-auto sm:mr-0" style={{ height: CASE, width: CASE }}>
            <CubeVisualisation
              ref={cubeRef}
              visualization="3D"
              mask={mask}
              orientation={frame}
              followGyro
              hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
              hintFaceletsElevation={viewPrefs.hintElevation}
            />
            {phase !== "ready" && !turning && <div className="absolute inset-0 bg-gray-950" aria-hidden />}
          </div>
          </div>
          </div>
        </div>
      ) : (
        phase === "scramble" && (
          <div className="flex min-h-32 flex-col gap-3">
            <HoldLabel frame={frame} />
            {failed ? (
              <button className={`${QUIET} self-start`} onClick={() => void prepare(next)}>
                No scramble found. Try again
              </button>
            ) : (
              <MoveSequenceDisplay
                displayFrame={frame}
                moves={scramble?.text.split(" ") ?? []}
                progress={scramble ? sequenceProgress(scramble.text, { start: scramble.from, frame: IDENTITY_FRAME }, moves.map((m) => m.move)) : null}
                tracking={scramble ? { notation: scramble.text, target: { start: scramble.from, frame: IDENTITY_FRAME }, moves } : null}
                onTooFarOff={() => void prepare(next)}
                loading={!current}
                loadingText="Next scramble"
                completeText=""
                className="-ml-3 sm:-ml-4 [&_.act-sequence::part(moves)]:justify-start! [&_.act-sequence::part(undo)]:justify-start!"
              />
            )}
          </div>
        )
      )}

      <div className={`mt-auto flex flex-col gap-1 ${turning && !stuck ? "invisible" : ""}`}>
        {/* while scrambling the four turns would only be turns too many */}
        <p className={`${stuck ? "text-[22px] text-white" : "text-[15px] text-gray-400"} ${phase === "scramble" ? "invisible" : ""}`}>
          <TurnRound side={bottom} />
          {next.task === "ll" ? `You do not know the case? Turn the ${bottom} side four times to go on.` : next.task === "cross" ? `Cannot finish it? Turn the ${bottom} side four times to go on.` : `Something went wrong? Turn the ${bottom} side four times and do it again.`}
        </p>
        <button className={`${QUIET} -ml-3 self-start font-normal`} onClick={onStop}>
          Stop here and go on later
        </button>
      </div>
    </main>
  );
}

function said(next: Next, kind: "oll" | "pll", cases: number, scrambling: boolean): { part: number; count: string; title: string; text: string } {
  if (next.task === "cross")
    return {
      part: 1,
      count: `cross ${next.n + 1} of ${CROSSES}`,
      title: scrambling ? "Scramble" : "Plan the whole cross",
      text: scrambling
        ? `Next is a cross with closed eyes.${next.n < CROSS_WARMUP ? " The first one is to get used to it." : ""}`
        : "Take as long as you like. Then close your eyes and turn it. Lost? Open them and finish it.",
    };
  if (next.task === "f2l")
    return {
      part: 2,
      count: `F2L ${next.set + 1} of ${SETS}, time ${next.rep + 1} of ${REPS}`,
      title: scrambling ? "Scramble" : next.rep ? "The same F2L again" : "Solve the F2L",
      text: scrambling
        ? next.rep
          ? "It leads to the same F2L again."
          : `Next is an F2L. It comes ${REPS} times, until you know it by heart.`
        : next.rep
          ? "The same way as before, faster. You know what comes."
          : "The cross is done. Solve it as in a solve.",
    };
  return {
    part: 3,
    count: `case ${next.case + 1} of ${cases}`,
    title: next.again ? "The same one again" : `${kind === "oll" ? "An OLL" : "A PLL"} comes up here`,
    text: next.again ? "Start as soon as you see it." : "Look at the screen, not at your cube. Do its algorithm as soon as you know which it is.",
  };
}
