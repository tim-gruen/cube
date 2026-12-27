/**
 * Plays a way on the page's own cube, a turn at a time, and stands still where
 * one is pressed. Nothing is taken over: the first turn of the cube in the
 * hands ends it (the page calls `showPeek(null)`), and the picture is that
 * cube again.
 */

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { type Frame, type State, applyMoves } from "@wodzik/cubecore/core";
import type { CubePlayer } from "@wodzik/cubecore/element";
import type { Turns } from "../../logic/crossTraining/beside";
import type { CubeVisualisationRef } from "../CubeVisualisation";

/** From one turn to the next: slow enough to see what it does. */
const TURN_MS = 750;
const TURNING_MS = 380;

export interface PlayedWay extends Turns {
  /** Which one it is, among those on the page. */
  key: string;
  state: State;
  frame: Frame;
  caption: string;
}
export interface Playing {
  key: string;
  /** Turns done. */
  at: number;
  running: boolean;
}
export interface WayPlayer {
  playing: Playing | null;
  /** From the beginning, or on from where it stands; pressed while it runs: stop there. */
  toggle: (way: PlayedWay) => void;
  /** Stand after so many turns, the last of them shown. */
  goTo: (way: PlayedWay, at: number) => void;
}

/** `show`: puts a position on the page's cubes in place of the cube in the hands; `shown`: there is one now. */
export function useWayPlayer(cube: RefObject<CubeVisualisationRef | null>, flat: RefObject<CubeVisualisationRef | null>, show: (way: PlayedWay, state: State) => void, shown: boolean): WayPlayer {
  const [playing, setPlaying] = useState<Playing | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const halt = useCallback(() => window.clearTimeout(timer.current), []);
  useEffect(() => halt, [halt]);
  useEffect(() => {
    if (shown) return;
    halt();
    setPlaying(null);
  }, [shown, halt]);

  const place = useCallback((way: PlayedWay, at: number) => show(way, applyMoves(way.state, way.moves.slice(0, at))), [show]);
  /** The turn after `at` on the picture, which stands there. */
  const turn = useCallback(
    (way: PlayedWay, at: number) => {
      const player = cube.current?.arrowTarget() as CubePlayer | null | undefined;
      void player?.renderer?.animate(way.moves[at], TURNING_MS);
      flat.current?.addMove(way.tokens[at]);
    },
    [cube, flat]
  );
  const run = useCallback(
    (way: PlayedWay, at: number) => {
      const running = at < way.moves.length;
      setPlaying({ key: way.key, at, running });
      if (!running) return;
      timer.current = window.setTimeout(() => {
        turn(way, at);
        run(way, at + 1);
      }, TURN_MS);
    },
    [turn]
  );

  const toggle = useCallback(
    (way: PlayedWay) => {
      halt();
      const here = playing?.key === way.key ? playing : null;
      if (here?.running) return setPlaying({ ...here, running: false });
      const from = here && here.at < way.moves.length ? here.at : 0;
      place(way, from);
      run(way, from);
    },
    [playing, halt, place, run]
  );
  const goTo = useCallback(
    (way: PlayedWay, to: number) => {
      halt();
      const at = Math.min(Math.max(to, 0), way.moves.length);
      place(way, Math.max(at - 1, 0));
      if (at) timer.current = window.setTimeout(() => turn(way, at - 1), 60);
      setPlaying({ key: way.key, at, running: false });
    },
    [halt, place, turn]
  );
  return { playing, toggle, goTo };
}
