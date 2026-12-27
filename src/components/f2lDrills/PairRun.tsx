/**
 * One pair until it is right, on the cube in the hands: every turn is said
 * large, one at a time, first the few to the position, then the short way, and
 * then nothing, because it is their turn (logic/f2lDrills/run).
 *
 * The turns are nobody else's while this is up (useSmartCube captureMoves):
 * the page underneath neither records them nor goes on. Nothing needs a mouse.
 */

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyMove, parseAlg, statesEqual, type State } from "@wodzik/cubecore/core";
import type { CubePlayer } from "@wodzik/cubecore/element";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { useTurnArrows } from "../../hooks/useTurnArrows";
import { focusMask } from "../../logic/stepFocus";
import { writtenTurns } from "../../logic/f2lPatterns/good";
import { type Outcome, type PairTask, type Run, askHelp, helpGesture, planned, startRun, target, turn, turnsMade, viewOfLeg } from "../../logic/f2lDrills/run";
import { turnsText } from "../../logic/f2lDrills/words";
import { cubecoreSolver } from "../../services/cubecoreSolver";
import { CubeVisualisation, type CubeVisualisationRef } from "../CubeVisualisation";
import { HoldLabel } from "../crossTraining/HoldLabel";
import { CASE_MOST, CUBE_ROOM, cubeSide, REST, SIDES } from "../practice/layout";
import { NextButton } from "../practice/NextButton";
import { HELD_CAMERA } from "../player/StepPlayer";
import { TokenChunks } from "../player/TokenChunks";

const ARROW = { next: undefined, finish: "#ff9a1f", undo: "#ff4545" } as const;
const findWay = async (from: State, to: State) => {
  const solver = cubecoreSolver();
  return (await solver.solveBetween(from, to)) ?? solver.solveBetween(from, to, { maxLength: 25 });
};

const SIDE = cubeSide(1, CASE_MOST);

export interface PairRunProps {
  task: PairTask;
  /** The position comes without the way, and one good try is enough. */
  test?: boolean;
  /** Over the turns: what this is about. */
  children?: ReactNode;
  /** Under the turns: how the one before went. */
  last?: ReactNode;
  /** Leaving it: "Next scramble" where a try went before, "Skip" where none did. */
  skip: string;
  /** How to hold it was said before. */
  known?: boolean;
  onTry?: (o: Outcome, run: Run) => void;
  onEnd: (run: Run) => void;
}

/** What the last try was, in a few words. */
function said(run: Run): string | null {
  const o = run.last;
  if (!o) return null;
  if (o.how === "right") return o.shown ? "That was it." : `Right, ${turnsText(turnsMade(run.task, o))}.`;
  const n = writtenTurns(run.task.way.written);
  if (o.how === "long") return `That took ${turnsText(o.turns)}. It goes in ${n}.`;
  return "The way comes next.";
}

export function PairRun({ task, test = false, children, last, skip, known = false, onTry, onEnd }: PairRunProps) {
  const cube = useSmartCubeConnection();
  const session = cube?.session ?? null;
  const callbacks = useRef({ onTry, onEnd });
  callbacks.current = { onTry, onEnd };

  // Turns can come faster than renders: the state is kept in refs, React shows it.
  const at = useRef<State>(new Uint8Array(session?.state ?? target(startRun(task, new Uint8Array(54), test))));
  const runRef = useRef<Run | null>(null);
  runRef.current ??= startRun(task, at.current, test);
  const [run, setShown] = useState(runRef.current);
  const [failed, setFailed] = useState(false);
  const picture = useRef<CubeVisualisationRef>(null);
  const ended = useRef(false);
  const set = useCallback((next: Run) => {
    const was = runRef.current!;
    if (next === was) return;
    runRef.current = next;
    setShown(next);
    if (next.last && next.last !== was.last) callbacks.current.onTry?.(next.last, next);
    if (next.phase === "done" && !ended.current) {
      ended.current = true;
      callbacks.current.onEnd(next);
    }
  }, []);

  useEffect(() => (picture.current?.arrowTarget() as CubePlayer | null)?.setAttribute("theme", "dark"), []);
  const gesture = useMemo(() => helpGesture(task.frame), [task]);
  const captureMoves = cube?.captureMoves;
  useEffect(() => {
    if (!captureMoves) return;
    const release = captureMoves((move, timestamp) => {
      at.current = applyMove(at.current, parseAlg(move)[0]);
      picture.current?.addMove(move);
      const phase = runRef.current!.phase;
      set(turn(runRef.current!, at.current, move, timestamp));
      // four turns begun before the position was there do not ask for anything about it
      if (gesture.push(move, timestamp) && phase !== "planning") set(askHelp(runRef.current!, at.current));
    });
    return () => void release();
  }, [captureMoves, gesture, set]);

  // The cube said it is somewhere else ("Mark as solved", connected again): from there.
  const resyncs = cube?.resyncs;
  const seen = useRef({ session, resyncs });
  useEffect(() => {
    if (!session) return;
    picture.current?.setState(session.state);
    if (seen.current.session === session && seen.current.resyncs === resyncs) return;
    seen.current = { session, resyncs };
    at.current = new Uint8Array(session.state);
    const was = runRef.current!;
    const fresh = startRun(task, at.current, was.test);
    set({ ...fresh, right: was.right, need: was.need, show: was.show, tries: was.tries });
  }, [session, resyncs, task, set]);

  // No short way there: the solver finds one. Turned meanwhile: again from there.
  useEffect(() => {
    if (run.phase !== "planning") return;
    let cancelled = false;
    setFailed(false);
    void (async () => {
      while (!cancelled) {
        const from = at.current;
        const way = await findWay(from, target(runRef.current!));
        if (cancelled) return;
        if (!statesEqual(at.current, from)) continue;
        if (!way) throw new Error("no way");
        return set(planned(runRef.current!, from, way));
      }
    })().catch((err) => {
      console.error("F2L drill: no way to the position", err);
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [run.phase, set]);

  const view = useMemo(() => viewOfLeg(run), [run]);
  const { shape } = useTurnArrows();
  useEffect(() => {
    picture.current?.arrowTarget()?.showTurnArrows(view?.kind ? view.arrows : null, { shape, scale: 1.2, ...(view?.kind && ARROW[view.kind] ? { color: ARROW[view.kind] } : {}) }, picture);
  }, [view, shape]);

  const undoing = view?.kind === "undo";
  const left = view ? view.tokens.length - view.done : 0;
  /** The way ends with the cube held another way than it began. */
  const turnsOver = /(^|\s)[xyz]/.test(task.way.written);
  const alone = run.phase === "alone";
  const held = run.phase === "shown" ? (view?.frame ?? task.frame) : task.frame;
  const mask = useMemo(() => focusMask("pair", task.frame, task.slot, (["FR", "FL", "BR", "BL"] as const).filter((s) => s !== task.slot)), [task]);
  const line = failed
    ? "No way to the position was found from here. Turn the cube a little."
    : undoing
      ? `${view.wrong} was wrong. Take it back:`
      : run.phase === "planning"
        ? "One moment, looking for a short way there."
        : run.phase === "setup"
          ? `${said(run) ?? (test ? "Turn this first." : "Set it up again.")} ${run.last ? "Set it up once more, " : ""}${turnsText(left)}${run.last ? ":" : " to go:"}`
          : run.phase === "shown"
            ? `${run.last?.how === "long" ? `${said(run)} ` : ""}The short way, ${turnsText(left)}:`
            : null;

  return (
    <div className={SIDES} data-testid="pair-run" data-run-phase={run.phase} data-right={run.right} data-frame={held.id}>
      <div className="min-w-0">
        {children}
        {/* A wide turn or a rotation on the way: said by the turn itself. */}
        <div className={`${children ? "mt-6" : ""} ${held === task.frame ? "" : "invisible"}`}>
          <HoldLabel frame={task.frame} turn={run.phase === "setup" && run.tries > 0 && turnsOver} known={known} />
        </div>
        <div aria-live="assertive" className="mt-3 min-h-[11rem] sm:min-h-[min(15.5rem,35.5svh)]">
          {alone ? (
            <>
              <p className="text-[28px] font-semibold leading-tight">{test && run.tries === 0 ? "Put this pair in, the short way." : "Now you. The same pair, without help."}</p>
              <p className="mt-2 text-[22px] leading-snug text-gray-200">{test && run.tries === 0 ? "No clock. Decide the whole way first." : `It takes ${turnsText(writtenTurns(task.way.written))}. No clock.`}</p>
            </>
          ) : (
            <>
              <p className="text-[22px] leading-snug text-pretty" style={undoing ? { color: "var(--insight-slow)" } : undefined}>
                {line}
              </p>
              <p data-turn className="mt-1 min-h-[1em] text-[104px] font-bold leading-none tracking-tight sm:text-[min(168px,24svh)]" style={{ color: undoing ? "var(--insight-slow)" : "var(--move-current)" }}>
                {view?.turn}
              </p>
            </>
          )}
        </div>
        <div className={`min-h-12 ${undoing ? "opacity-40" : ""}`}>
          {view && <TokenChunks tokens={view.tokens} chunks={[{ from: 0, to: view.tokens.length, label: null }]} labels={false} current={0} look={(i) => (view.status[i] === "done" ? "done" : i === view.token && !undoing ? "due" : "todo")} />}
        </div>
        {last}
        <div className="mt-6 flex flex-col gap-4">
          <NextButton
            label={alone ? "Help" : skip}
            onClick={() => set(alone ? askHelp(run, at.current) : { ...run, phase: "done", leg: null, skipped: true })}
            bottom={run.phase === "planning" ? null : task.frame.face.D}
          >
            {run.need > 1 && (
              <p className="text-[18px] text-gray-200 tabular-nums" data-testid="right">
                {run.right} of {run.need} right
              </p>
            )}
          </NextButton>
        </div>
      </div>
      <div className={REST}>
        <div className={CUBE_ROOM}>
          <div className="mx-auto lg:mr-0" style={{ height: SIDE, width: SIDE }}>
            <CubeVisualisation ref={picture} orientation={held} mask={mask} backView="top-right" cameraLatitude={HELD_CAMERA.latitude} cameraLongitude={HELD_CAMERA.longitude} />
          </div>
        </div>
      </div>
    </div>
  );
}
