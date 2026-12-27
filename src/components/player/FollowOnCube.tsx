/**
 * FollowOnCube — the solution on the user's own smart cube, one turn at a
 * time. First to the case from wherever the cube is, then through the
 * solution. The next turn fills the screen; making it brings the next one, so
 * nothing needs a mouse until "Again".
 *
 * The state is logic/followCube (cubecore's SequenceTracker underneath, as for
 * every scramble). A wrong turn turns the screen to the turn that takes it
 * back. The cube on the screen always is the cube in the hand, drawn in the
 * grip named at the top, and every letter is for that grip.
 *
 * The turns are nobody else's: while this is open the cube is taken over
 * (useSmartCube captureMoves), so the page underneath neither records them nor
 * advances. On closing, a page waiting on a scramble plans it again by itself
 * (`resyncs`). What the HOST has to do: if an attempt was running, drop it —
 * the cube isn't where that attempt left it. `onTurned` is called on closing
 * exactly when that's the case.
 *
 * `next` makes it one of several: when the way is done the next one comes by
 * itself, and the bottom face turned four times the same way
 * (crossTraining/retryGesture) goes on without it. The host then hands in the
 * next case, and this stays open.
 *
 * It is a dialog of its own; mount it to open it. Mounted over another dialog,
 * hide that one meanwhile (TrainerReview does) or give it a lower layer.
 * Escape closes only this.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Frame, type Mask, type State, statesEqual } from "@wodzik/cubecore/core";
import type { CubePlayer } from "@wodzik/cubecore/element";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { useTurnArrows } from "../../hooks/useTurnArrows";
import { createRetryGesture } from "../../logic/crossTraining/retryGesture";
import { type FollowCase, type FollowState, followAgain, followPlanned, followStart, followTurn, followView, knownWay } from "../../logic/followCube";
import { type SolutionStep, chunkAt, chunksOf } from "../../logic/stepPlayer";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { cubecoreSolver } from "../../services/cubecoreSolver";
import { CubeVisualisation, type CubeVisualisationRef } from "../CubeVisualisation";
import { OverlayModal } from "../OverlayModal";
import { HELD_CAMERA } from "./StepPlayer";
import { TokenChunks } from "./TokenChunks";

export interface FollowOnCubeProps {
  /** Physical cube state the solution starts from. */
  caseState: State;
  frame: Frame;
  /** The solution as held in `frame`. */
  tokens: string[];
  steps?: SolutionStep[];
  onDone?: () => void;
  onClose: () => void;
  /** The pieces to show in colour during the solution (cubecore mask, physical). Default: all. */
  mask?: Mask | null;
  camera?: { latitude: number; longitude: number };
  /** Turns made since the cube was at the case, if known (an attempt just finished): undoing them is the shorter way back. Checked against the cube. */
  turnsSinceCase?: readonly string[];
  /** Called on closing when the cube has been turned: an attempt running underneath no longer matches the cube. */
  onTurned?: () => void;
  /** What it is about, above the turns. `now`: said when the case is there, instead of "Now the solution:". */
  about?: { title: string; text?: string | null; see?: readonly string[]; count?: string | null; now?: string };
  /** On to the next one. `what` comes: "the next moment"; null: this was the last one. */
  next?: { what: string | null; go: () => void };
}

const COLOUR: Record<string, { name: string; css: string }> = Object.fromEntries(BOTTOM_COLOURS.map(([face, name, css]) => [face, { name: name.toLowerCase(), css }]));

/** Between the last turn and the next one of several: time to see that it is done. */
const NEXT_MS = 1200;

const ARROW = { next: undefined, finish: "#ff9a1f", undo: "#ff4545" } as const;

/** 21 turns or fewer nearly always turn up in milliseconds; on a machine too busy for that, a slightly longer way does. */
const findWay = async (from: State, to: State) => {
  const solver = cubecoreSolver();
  return (await solver.solveBetween(from, to)) ?? solver.solveBetween(from, to, { maxLength: 25 });
};

function Swatch({ face }: { face: string }) {
  return (
    <span className="whitespace-nowrap font-semibold text-gray-100">
      <span className="mr-1.5 inline-block size-4 rounded-[3px] align-[-2px] ring-1 ring-black/40" style={{ background: COLOUR[face].css }} />
      {COLOUR[face].name}
    </span>
  );
}

export function FollowOnCube({ caseState, frame, tokens, steps, onDone, onClose, mask = null, camera = HELD_CAMERA, turnsSinceCase, onTurned, about, next }: FollowOnCubeProps) {
  const cube = useSmartCubeConnection();
  const session = cube?.session ?? null;
  const caseKey = `${caseState.join()}|${frame.id}|${tokens.join(" ")}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const kase = useMemo<FollowCase>(() => ({ caseState, frame, tokens }), [caseKey]);

  // Turns can come faster than renders: the state is kept in a ref, React shows it.
  const stateRef = useRef<FollowState>(followStart(turnsSinceCase));
  const [state, setShown] = useState(stateRef.current);
  const set = useCallback((s: FollowState) => {
    stateRef.current = s;
    setShown(s);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const picture = useRef<CubeVisualisationRef>(null);
  const callbacks = useRef({ onDone, onClose, onTurned, next });
  callbacks.current = { onDone, onClose, onTurned, next };
  const kaseRef = useRef(kase);
  kaseRef.current = kase;

  // White stickers against the pieces that don't matter: the darker greys, as in the StepPlayer (useCubePlayer).
  useEffect(() => (picture.current?.arrowTarget() as CubePlayer | null)?.setAttribute("theme", "dark"), []);

  const gesture = useRef(createRetryGesture());
  const bottom = frame.face.D;
  useEffect(() => gesture.current.arm(bottom), [bottom, caseKey]);

  // The cube is ours while this is open.
  const captureMoves = cube?.captureMoves;
  useEffect(() => {
    if (!captureMoves) return;
    const release = captureMoves((move, timestampMs) => {
      picture.current?.addMove(move);
      set(followTurn(stateRef.current, kaseRef.current, move));
      if (gesture.current.push(move, timestampMs)) callbacks.current.next?.go();
    });
    return () => {
      if (release()) callbacks.current.onTurned?.();
    };
  }, [captureMoves, set]);

  // The picture starts from the cube — again after its state changed other than by a turn, or it was connected again.
  const resyncs = cube?.resyncs;
  const seen = useRef({ session, resyncs, kase });
  useEffect(() => {
    if (session) picture.current?.setState(session.state);
    const was = seen.current;
    if (was.session === session && was.resyncs === resyncs && was.kase === kase) return;
    seen.current = { session, resyncs, kase };
    set(followAgain(stateRef.current, true));
  }, [session, resyncs, kase, set]);

  // The way to the case, from where the cube is now; turned meanwhile: again from there.
  useEffect(() => {
    if (state.phase !== "planning" || !session) return;
    let cancelled = false;
    setError(null);
    void (async () => {
      while (!cancelled) {
        const from = new Uint8Array(session.state);
        const way = knownWay(kase, from, stateRef.current.sinceCase) ?? (await findWay(from, kase.caseState));
        if (cancelled) return;
        if (!statesEqual(session.state, from)) continue;
        if (!way) throw new Error("no way");
        return set(followPlanned(stateRef.current, kase, from, way));
      }
    })().catch(() => {
      if (!cancelled) setError("No way to this case was found from here. Turn the cube a little and try again.");
    });
    return () => {
      cancelled = true;
    };
    // `state.sinceCase` changes with every turn; the loop reads it itself
  }, [state.phase, session, kase, set, tries]);

  useEffect(() => {
    if (state.phase !== "done") return;
    callbacks.current.onDone?.();
    if (!callbacks.current.next) return;
    const t = setTimeout(() => callbacks.current.next?.go(), NEXT_MS);
    return () => clearTimeout(t);
  }, [state.phase]);

  const view = useMemo(() => (state.leg ? followView(state.leg, frame) : null), [state.leg, frame]);
  const live = state.phase === "setup" || state.phase === "solution";
  const held = state.phase === "solution" || state.phase === "done" ? (view?.frame ?? frame) : frame;

  const { shape } = useTurnArrows();
  useEffect(() => {
    const target = picture.current?.arrowTarget();
    const on = live && view?.kind ? view : null;
    target?.showTurnArrows(on ? on.arrows : null, { shape, scale: 1.2, ...(on && ARROW[on.kind!] ? { color: ARROW[on.kind!] } : {}) }, picture);
  }, [view, live, shape]);

  const again = () => {
    setError(null);
    set(followAgain(stateRef.current));
    setTries((n) => n + 1);
  };
  const againRef = useRef(again);
  againRef.current = again;
  // Before the page and any dialog underneath: Escape closes only this, Space is "Again" and never the page's timer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") callbacks.current.onClose();
      else if (e.key === " ") {
        if (!e.repeat) againRef.current();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const againButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    againButton.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  const chunks = useMemo(() => chunksOf(view?.tokens.length ?? 0, state.phase === "setup" ? undefined : steps), [view?.tokens.length, state.phase, steps]);
  const undoing = live && view?.kind === "undo";
  const left = view ? view.tokens.length - view.done : 0;
  const line = !session
    ? "The cube is not connected."
    : error
      ? error
      : state.phase === "planning"
        ? "Finding the way to the case"
        : undoing
          ? `${view.wrong} was wrong. Take it back:`
          : state.phase === "done"
            ? next?.what ? `Now ${next.what}.` : next ? "That was the last one." : "You are through the solution."
            : view?.kind === "finish"
              ? "Half done. Once more:"
              : state.phase === "setup"
                ? `Set up the case first. ${left} ${left === 1 ? "turn" : "turns"} to go:`
                : chunks[chunkAt(chunks, view?.token ?? 0)]?.label ?? about?.now ?? "Now the solution:";

  return (
    <OverlayModal
      onClose={onClose}
      layerClassName="z-[90]"
      className="w-[min(97vw,72rem)] h-full sm:h-auto"
      bodyClassName="overflow-y-auto px-5 pb-5"
      header={
        <p className="text-[18px] leading-snug text-gray-300">
          {about?.count && <span className="mr-5 tabular-nums text-gray-400">{about.count}</span>}
          Hold <Swatch face={frame.face.U} /> on top, <Swatch face={frame.face.F} /> in front
        </p>
      }
    >
      <div role="dialog" aria-modal="true" aria-label="Follow on my cube" data-follow-phase={state.phase} className="grid gap-x-8 gap-y-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className={`${about ? "h-[28vh]" : "h-[34vh]"} sm:h-[min(62vh,34rem)]`}>
          <CubeVisualisation ref={picture} orientation={held} mask={state.phase === "solution" || state.phase === "done" ? mask : null} backView="top-right" cameraLatitude={camera.latitude} cameraLongitude={camera.longitude} />
        </div>
        <div className="flex min-w-0 flex-col justify-between gap-5">
          {about && (
            <div className="flex flex-col gap-1.5" data-testid="follow-about">
              <h3 className="text-[18px] font-semibold leading-snug text-balance text-white sm:text-[22px]">{about.title}</h3>
              {about.text && <p className="text-[15px] leading-snug text-pretty text-gray-300 sm:text-[18px]">{about.text}</p>}
              {about.see?.map((x) => (
                <p key={x} className="text-[15px] leading-snug text-gray-100 sm:text-[18px]">
                  {x}
                </p>
              ))}
            </div>
          )}
          <div aria-live="assertive">
            <p className="min-h-8 text-[22px] leading-snug" style={undoing ? { color: "var(--insight-slow)" } : undefined}>
              {line}
            </p>
            <p data-turn className={`min-h-[1em] font-bold leading-none tracking-tight ${about ? "text-[72px] sm:text-[128px]" : "text-[128px] sm:text-[200px]"}`} style={{ color: undoing ? "var(--insight-slow)" : "var(--move-current)" }}>
              {live && session ? view?.turn : state.phase === "done" && <span className={`text-gray-100 ${about ? "text-[48px]" : "text-[72px]"}`}>Done</span>}
            </p>
          </div>
          {view && session && (
            <div className={undoing ? "opacity-40" : ""}>
              <TokenChunks
                tokens={view.tokens}
                chunks={chunks}
                labels={false}
                current={live && view.token !== null ? chunkAt(chunks, view.token) : -1}
                look={(i) => (view.status[i] === "done" ? "done" : i === view.token && !undoing && live ? "due" : "todo")}
              />
            </div>
          )}
          {next && session && (
            <p className="text-[15px] leading-snug text-gray-400">
              Turn the {COLOUR[bottom].name} face four times the same way {next.what ? `to go on to ${next.what}` : "to close this"}.
            </p>
          )}
          {session ? (
            <button
              ref={againButton}
              type="button"
              onClick={again}
              disabled={state.phase === "planning" && !error}
              className={`h-14 rounded-xl px-6 text-[18px] font-semibold transition-colors disabled:opacity-35 ${state.phase === "done" ? "bg-gray-100 text-gray-950 hover:bg-white" : "bg-white/[0.08] text-gray-100 hover:bg-white/[0.14]"}`}
              title="Space bar"
            >
              Again
            </button>
          ) : (
            <button ref={againButton} type="button" onClick={() => void cube?.connect()} className="h-14 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white">
              Connect cube
            </button>
          )}
        </div>
      </div>
    </OverlayModal>
  );
}
