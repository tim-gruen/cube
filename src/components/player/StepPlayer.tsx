/**
 * StepPlayer — a solution to be read, one move at a time.
 *
 * It opens at the start and stands still. The cube shows the position BEFORE
 * the next move; that move is a letter readable at arm's length, an arrow on
 * the cube and the solid block among the moves. Next turns it. Nobody has to
 * press pause, jump back and step through again, which is what a film of the
 * solution made people do.
 *
 * Playing is the same thing with the presses done for you: a turn, a stop, a
 * turn (logic/stepPlayer), at a pace that's remembered in this browser. A half
 * turn is one longer sweep, one step.
 *
 * Three controls: Back, Next, Play. What is wanted now and then (the pace; with
 * `steps`, playing or repeating only the part one is at) sits in Options.
 *
 * Keys (usePlayerKeys): ← / → one move, Space play / pause, Home to the start.
 *
 * One token is one move. `tokens` are named for the grip of `setup`.
 */

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { type Mask, type Move, type State, formatMove, parseAlg, turnArrow } from "@wodzik/cubecore/core";
import { useTurnArrows } from "../../hooks/useTurnArrows";
import { type Chunk, type PlayRange, type SolutionStep, PACES, chunkAt, chunksOf, nextBeat, playStart, readPace, turnMs } from "../../logic/stepPlayer";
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
  /** More for the Options, so a page around the player needs no second place for them. */
  options?: ReactNode;
}

/** Back, Next, Play: every replay's (analysis/ReplayControls too). */
export const PLAYER_BUTTON = "h-14 rounded-xl px-4 text-[18px] font-semibold text-gray-100 bg-white/[0.08] hover:bg-white/[0.14] transition-colors disabled:opacity-35 disabled:pointer-events-none";

/** What Play plays. */
type Extent = "all" | "part" | "repeat";
const EXTENTS: readonly [Extent, string][] = [
  ["all", "All of it"],
  ["part", "One part"],
  ["repeat", "One part, repeated"],
];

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

export function StepPlayer({ setup, tokens, steps, mask = null, camera = HELD_CAMERA, autoPlay = false, startAt = 0, options }: StepPlayerProps) {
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
  const [extent, setExtent] = useState<Extent>("all");
  const labelled = chunks.length > 1;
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
  const toggle = () => {
    if (range.current) return stop();
    const at = player.current?.applied ?? 0;
    const part: Chunk | undefined = labelled && extent !== "all" ? chunks[at >= shown.length ? 0 : chunkAt(chunks, at)] : undefined;
    play(part ? { from: part.from, to: part.to, loop: extent === "repeat" } : { from: 0, to: shown.length, loop: false });
  };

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
  const small = "grid size-10 place-items-center rounded-lg text-gray-300 hover:bg-white/[0.08] disabled:opacity-35";

  return (
    <div ref={root} role="group" aria-label="Step through the solution" className="@container text-gray-200">
      <div className="grid gap-x-10 gap-y-5 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          <div className="relative">
            <div ref={host} className="drag-surface h-[clamp(14rem,35vh,25rem)] @3xl:h-[clamp(14rem,44vh,27rem)] w-full" />
            <p data-next-move className="pointer-events-none absolute left-0 top-0 text-[88px] font-bold leading-none tracking-tight @2xl:text-[120px]" style={{ color: "var(--move-current)" }} aria-live={playing ? "off" : "polite"}>
              {atEnd ? <span className="text-[40px] text-gray-100">{total ? "Done" : "Nothing to turn"}</span> : shown[done]}
            </p>
          </div>
          <div className="grid grid-cols-[1fr_1.6fr_1fr] gap-2">
            <button type="button" className={PLAYER_BUTTON} onClick={back} disabled={done === 0} title="Left arrow key">
              Back
            </button>
            <button type="button" className={PLAYER_BUTTON} onClick={() => (atEnd ? goTo(0) : next())} disabled={total === 0} title={atEnd ? "Home key" : "Right arrow key"}>
              {atEnd ? "From the start" : "Next"}
            </button>
            <button type="button" className={PLAYER_BUTTON} onClick={toggle} disabled={total === 0} title="Space bar">
              {playing ? "Stop" : "Play"}
            </button>
          </div>
        </div>
        <div className="flex min-w-0 flex-col justify-between gap-4">
          <TokenChunks tokens={shown} chunks={chunks} current={atEnd ? -1 : chunkAt(chunks, done)} look={(i) => (i < done ? "done" : i === done ? "due" : "todo")} onToken={goTo} />
          <details className="text-[15px]">
            <summary className="inline-flex h-10 cursor-pointer items-center text-gray-400 hover:text-gray-100">Options</summary>
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1 tabular-nums">
                <span className="mr-auto">Play a move every {pace} s</span>
                <button type="button" className={small} onClick={() => setPace(-1)} disabled={pace === PACES[0]} aria-label="Slower" title="Slower">
                  <Minus size={18} />
                </button>
                <button type="button" className={small} onClick={() => setPace(1)} disabled={pace === PACES[PACES.length - 1]} aria-label="Faster" title="Faster">
                  <Plus size={18} />
                </button>
              </div>
              {labelled && (
                <label className="flex items-center justify-between gap-3">
                  Play
                  <select
                    className="h-10 rounded-lg bg-gray-800 px-3 text-gray-100"
                    value={extent}
                    onChange={(e) => {
                      stop();
                      setExtent(e.target.value as Extent);
                    }}
                  >
                    {EXTENTS.map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {options}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
