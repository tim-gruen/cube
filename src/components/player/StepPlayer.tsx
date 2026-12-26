/**
 * StepPlayer — a solution to be read, one move at a time.
 *
 * It opens at the start and stands still. The cube shows the position BEFORE
 * the next move; that move is a big letter over the cube, an arrow on it and
 * the solid block among the moves. Next turns it. Nobody has to press pause,
 * jump back and step through again, which is what a film of the solution made
 * people do.
 *
 * Playing is the same thing with the presses done for you: a turn, a stop, a
 * turn (logic/stepPlayer), at a pace that's remembered in this browser. A half
 * turn is one longer sweep, one step.
 *
 * With `steps` the solution comes in labelled chunks; each can be played or
 * looped alone.
 *
 * Keys (usePlayerKeys): ← / → one move, Space play / pause, Home to the start.
 *
 * One token is one move. `tokens` are named for the grip of `setup`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, Pause, Play, Plus, Repeat, RotateCcw } from "lucide-react";
import { type Mask, type Move, type State, formatMove, parseAlg, turnArrow } from "@wodzik/cubecore/core";
import { useTurnArrows } from "../../hooks/useTurnArrows";
import { type PlayRange, type SolutionStep, PACES, chunkAt, chunksOf, nextBeat, playStart, readPace, turnMs } from "../../logic/stepPlayer";
import { TokenChunks } from "./TokenChunks";
import { useCubePlayer } from "./useCubePlayer";
import { usePlayerKeys } from "./usePlayerKeys";

export interface StepPlayerProps {
  /** Position the moves start from, already in the view's frame. */
  setup: State;
  tokens: string[];
  steps?: SolutionStep[];
  mask?: Mask | null;
  camera?: { latitude: number; longitude: number };
  /** Default false, and nothing in the app passes true for solutions. */
  autoPlay?: boolean;
  /** Open with this many moves already made (still paused). Default 0: the start. */
  startAt?: number;
}

const PACE_KEY = "nact_step_pace";
/** As the cube is held: a little from above, both hands' faces in view; the inset has the rest. */
export const HELD_CAMERA = { latitude: 26, longitude: 32 };
/** The player animates a move over 800 ms of its own time (tempo 1); its rate makes that ours. */
const ELEMENT_TURN_MS = 800;
/** From pressing play to the first turn: long enough to look up. */
const LEAD_MS = 400;

function storedPace(): number {
  try {
    return readPace(localStorage.getItem(PACE_KEY));
  } catch {
    return readPace(null);
  }
}

/** The moves, and the tokens and steps to show for them (a token that isn't one move: the moves as they parse, without steps). */
function readTokens(tokens: string[], steps?: SolutionStep[]): { moves: Move[]; shown: string[]; steps?: SolutionStep[] } {
  try {
    const moves = parseAlg(tokens.join(" "));
    return moves.length === tokens.length ? { moves, shown: tokens, steps } : { moves, shown: moves.map(formatMove) };
  } catch {
    return { moves: [], shown: [] };
  }
}

export function StepPlayer({ setup, tokens, steps, mask = null, camera = HELD_CAMERA, autoPlay = false, startAt = 0 }: StepPlayerProps) {
  const root = useRef<HTMLDivElement>(null);
  const { host, player } = useCubePlayer();
  const { shape } = useTurnArrows();
  // Callers may build the arrays as they render: only other moves start the player over.
  const key = `${tokens.join(" ")}|${steps?.map((s) => `${s.from}-${s.to}:${s.label}`).join("|") ?? ""}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { moves, shown, steps: shownSteps } = useMemo(() => readTokens(tokens, steps), [key]);
  const chunks = useMemo(() => chunksOf(shown.length, shownSteps), [shown, shownSteps]);
  const setupKey = setup.join();

  /** Moves made in the position shown. */
  const [done, setDone] = useState(0);
  const [playing, setPlaying] = useState<PlayRange | null>(null);
  const [pace, setPaceState] = useState(storedPace);
  const paceRef = useRef(pace);
  const range = useRef<PlayRange | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    range.current = null;
    setPlaying(null);
  }, []);

  /** Turn the next move on the cube; returns how long that takes. */
  const turn = useCallback(() => {
    const p = player.current;
    const token = shown[p?.applied ?? 0];
    if (!p || token === undefined) return 0;
    const ms = turnMs(token, paceRef.current);
    p.rate = ELEMENT_TURN_MS / ms;
    p.stepForward();
    return ms;
  }, [player, shown]);

  const play = useCallback(
    (r: PlayRange) => {
      const p = player.current;
      if (!p || r.to <= r.from) return;
      clearTimeout(timer.current);
      range.current = r;
      setPlaying(r);
      const from = playStart(p.applied, r);
      if (from !== p.applied) p.seekToMove(from);
      const beat = () => {
        const b = nextBeat(p.applied, r);
        if (b.do === "stop") return stop();
        const before = p.applied;
        let ms = 0;
        if (b.do === "step") ms = turn();
        else p.seekToMove(b.to);
        // the last move: over once it has turned, not a beat later
        const over = b.do === "step" && nextBeat(before + 1, r).do === "stop";
        timer.current = setTimeout(beat, over ? ms + 60 : paceRef.current * 1000);
      };
      timer.current = setTimeout(beat, LEAD_MS);
    },
    [player, turn, stop]
  );

  const next = () => {
    stop();
    turn();
  };
  const back = () => {
    stop();
    const p = player.current;
    if (!p || p.applied === 0) return;
    p.rate = ELEMENT_TURN_MS / turnMs(shown[p.applied - 1] ?? "", paceRef.current);
    p.stepBack();
  };
  const goTo = (move: number) => {
    stop();
    player.current?.seekToMove(move);
  };
  const toggle = () => (range.current ? stop() : play({ from: 0, to: shown.length, loop: false }));

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onTime = () => setDone(p.applied);
    p.addEventListener("timeupdate", onTime);
    return () => p.removeEventListener("timeupdate", onTime);
  }, [player]);

  // Another solution (or position): from its start, standing still.
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.setAttribute("tempo", "1");
    p.setup = setup;
    p.alg = moves.map(formatMove).join(" ");
    p.seekToMove(Math.min(startAt, moves.length));
    setDone(p.applied);
    if (autoPlay) play({ from: 0, to: moves.length, loop: false });
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, setupKey, moves, startAt, autoPlay]);

  useEffect(() => {
    if (player.current) player.current.mask = mask;
  }, [player, mask]);
  useEffect(() => {
    player.current?.renderer?.setCamera({ latitude: camera.latitude, longitude: camera.longitude });
  }, [player, camera.latitude, camera.longitude]);

  // The arrow of the move due (it stays while the move turns).
  useEffect(() => {
    const p = player.current;
    const move = moves[done];
    p?.showTurnArrows(move ? [turnArrow(move)] : null, { shape, scale: 1.15 }, root);
  }, [player, moves, done, shape]);

  usePlayerKeys({ next, back, toggle, start: () => goTo(0) }, root);

  const setPace = (dir: 1 | -1) => {
    const i = PACES.indexOf(pace as (typeof PACES)[number]) + dir;
    const to = PACES[Math.min(PACES.length - 1, Math.max(0, i))];
    paceRef.current = to;
    setPaceState(to);
    try {
      localStorage.setItem(PACE_KEY, String(to));
    } catch {
      // not remembered
    }
  };

  const total = shown.length;
  const atEnd = done >= total;
  const current = chunkAt(chunks, done);
  const whole = !!playing && playing.from === 0 && playing.to === total;
  const isPlaying = (from: number, to: number, loop: boolean) => !whole && playing?.from === from && playing.to === to && playing.loop === loop;
  const labelled = chunks.length > 1;
  const control = "inline-flex items-center justify-center gap-1.5 rounded-xl h-12 font-semibold transition-colors disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--step-due)]";
  const quiet = `${control} bg-white/[0.06] hover:bg-white/[0.12] text-gray-200`;
  const small = "p-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/[0.08] aria-pressed:text-white aria-pressed:bg-white/[0.12] transition-colors disabled:opacity-30";

  return (
    <div ref={root} role="group" aria-label="Step through the solution" className="@container text-gray-200">
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @3xl:gap-6">
        <div className="min-w-0 space-y-3">
          <div className="relative">
            <div ref={host} className="drag-surface h-[clamp(14rem,44vh,26rem)] w-full" />
            <div className="pointer-events-none absolute left-1 top-0" aria-live={playing ? "off" : "polite"}>
              <p className="text-xs text-gray-400 tabular-nums">{total === 0 ? "No moves" : atEnd ? "Done" : `Next: move ${done + 1} of ${total}`}</p>
              {!atEnd && (
                <p data-next-move className="font-mono text-6xl font-bold leading-tight @md:text-7xl" style={{ color: "var(--move-current)" }}>
                  {shown[done]}
                </p>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" className={`${quiet} w-12`} onClick={() => goTo(0)} disabled={done === 0} title="Back to the start (Home)" aria-label="Back to the start">
              <RotateCcw size={18} />
            </button>
            <button type="button" className={`${quiet} flex-1`} onClick={back} disabled={done === 0} title="One move back (←)">
              <ChevronLeft size={20} /> Back
            </button>
            <button
              type="button"
              className={`${control} flex-[1.6] text-white hover:brightness-110`}
              style={{ background: "var(--step-due)", color: "#fff" }}
              onClick={() => (atEnd ? goTo(0) : next())}
              disabled={total === 0}
              title={atEnd ? "Back to the start" : "Turn this move (→)"}
            >
              {atEnd ? "From the start" : <>Next <ChevronRight size={20} /></>}
            </button>
            <button type="button" className={`${quiet} w-14 @md:w-24`} onClick={toggle} disabled={total === 0} title={playing ? "Stop (Space)" : "Play, one move at a time (Space)"} aria-label={playing ? "Stop playing" : "Play"}>
              {playing ? <Pause size={18} /> : <Play size={18} />}
              <span className="hidden @md:inline">{playing ? "Stop" : "Play"}</span>
            </button>
          </div>
        </div>
        <div className="min-w-0 flex flex-col gap-4">
          <TokenChunks
            tokens={shown}
            chunks={chunks}
            current={atEnd ? -1 : current}
            look={(i) => (i < done ? "done" : i === done ? "due" : "todo")}
            onToken={goTo}
            actions={
              labelled
                ? (c) => {
                    const once = isPlaying(c.from, c.to, false), loop = isPlaying(c.from, c.to, true);
                    const name = c.label ?? "these moves";
                    return (
                      <>
                        <button type="button" className={small} aria-pressed={once} title={once ? "Stop" : "Play only this part"} aria-label={`${once ? "Stop" : "Play"} ${name}`} onClick={() => (once ? stop() : (goTo(c.from), play({ from: c.from, to: c.to, loop: false })))}>
                          {once ? <Pause size={16} /> : <Play size={16} />}
                        </button>
                        <button type="button" className={small} aria-pressed={loop} title={loop ? "Stop repeating" : "Repeat this part"} aria-label={`${loop ? "Stop repeating" : "Repeat"} ${name}`} onClick={() => (loop ? stop() : (goTo(c.from), play({ from: c.from, to: c.to, loop: true })))}>
                          <Repeat size={16} />
                        </button>
                      </>
                    );
                  }
                : undefined
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-gray-400 @3xl:mt-auto">
            <span className="hidden @md:inline">Keys: ← → step, Space plays, Home restarts</span>
            <span className="flex items-center gap-0.5 tabular-nums">
              <button type="button" className={small} onClick={() => setPace(-1)} disabled={pace === PACES[0]} aria-label="Play slower" title="Slower">
                <Minus size={14} />
              </button>
              <span className="min-w-28 text-center">Play: {pace} s a move</span>
              <button type="button" className={small} onClick={() => setPace(1)} disabled={pace === PACES[PACES.length - 1]} aria-label="Play faster" title="Faster">
                <Plus size={14} />
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
