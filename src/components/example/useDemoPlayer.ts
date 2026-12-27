/**
 * The cube of a demonstration (logic/example/demo): turns one after the other
 * at the user's speed, and the pair to look at in colour. It never starts by
 * itself; whoever shows it has the buttons.
 *
 * What is behind: a second cube, small in the corner or as big beside it, was
 * tried, and stickers floating behind the cube. At this speed nobody looks
 * from one cube to another and back in time, and doubled stickers draw the eye.
 * It is seen from the side where hardly anything is hidden instead; only while
 * the pair to look for has a piece behind from there as well do its stickers float.
 */

import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FRAMES, view } from "@wodzik/cubecore/core";
import { type Demo, SPEEDS, demoMask, turnTime, watchedAt } from "../../logic/example/demo";
import { useCubeLook } from "../../hooks/useCubeLook";
import { useCubePlayer } from "../player/useCubePlayer";

/** The player animates a move over 800 ms of its own time. */
const ELEMENT_TURN_MS = 800;
/** From pressing play to the first turn: long enough to find the first pair. */
const LEAD_MS = 900;
/** Of its time a turn moves; the rest it stands, as a hand does. */
const MOVING = 0.85;
/** What is in its place, and the pair going in: a grey of its own. In their colours, even faded, they drew the eye as well. */
const PLACED = "#8b93a1";
/** From further above than elsewhere: most pieces one looks for lie on top. The side is the demonstration's (demo `side`). */
const CAMERA = { latitude: 36, longitude: 30 };
/** One turn by itself is never quicker than the eye. */
const STEP_MS = 280;

export interface DemoPlayer {
  host: RefObject<HTMLDivElement | null>;
  playing: boolean;
  /** Turns made. */
  done: number;
  toggle: () => void;
  step: (dir: 1 | -1) => void;
  start: () => void;
  faster: (dir: 1 | -1) => void;
}

/** `speed`: a part of the own one (SPEEDS). `onPlayed`: it ran to its end. */
export function useDemoPlayer(demo: Demo, speed: number, onSpeed: (s: number) => void, onPlayed: () => void): DemoPlayer {
  const { host, player } = useCubePlayer();
  const { skin } = useCubeLook();
  const [plain, floating] = useMemo(() => [false, true].map((enabled) => ({ ...skin, mask: { ...skin.mask, oriented: PLACED, dimAmount: 0.75 }, hints: { ...skin.hints, enabled, distance: 1.8, opacity: 0.9, ignoredOpacity: 0 } })), [skin]);
  const [playing, setPlaying] = useState(false);
  const [done, setDone] = useState(0);
  const at = useRef(0);
  /** The turn on its way while playing. */
  const under = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const total = demo.tokens.length;
  const masks = useMemo(() => demo.pairs.map((_, i) => demoMask(demo, i)), [demo]);
  const played = useRef(onPlayed);
  played.current = onPlayed;

  const looks = useRef({ plain, floating });
  looks.current = { plain, floating };
  const worn = useRef<{ on: unknown; look: typeof plain } | null>(null);
  const dress = useCallback(
    (watched: number) => {
      const p = player.current;
      const look = demo.pairs[watched].behind ? looks.current.floating : looks.current.plain;
      if (!p || (worn.current?.on === p && worn.current.look === look)) return;
      worn.current = { on: p, look };
      p.skin = look;
    },
    [player, demo]
  );
  useEffect(() => dress(watchedAt(demo, at.current)), [dress, demo, plain, floating]);

  const show = useCallback(
    (n: number) => {
      at.current = n;
      setDone(n);
      const p = player.current;
      const watched = watchedAt(demo, n);
      dress(watched);
      const mask = masks[watched];
      if (p && p.mask !== mask) p.mask = mask;
    },
    [player, masks, demo, dress]
  );
  const ms = (n: number) => turnTime(demo.tokens[n], demo.beatMs) / speedRef.current;

  /** Stands where the turn on its way ends. */
  const stop = useCallback(() => {
    clearTimeout(timer.current);
    if (under.current) show(at.current + 1);
    under.current = false;
    setPlaying(false);
  }, [show]);

  const start = () => {
    stop();
    player.current?.seekToMove(0);
    show(0);
  };
  const play = () => {
    const p = player.current;
    if (!p) return;
    stop();
    if (at.current >= total) start();
    setPlaying(true);
    // by the clock: a timer that comes late does not make the next turn late as well
    let due = performance.now() + LEAD_MS;
    const beat = () => {
      const n = at.current;
      if (n >= total) {
        stop();
        return played.current();
      }
      const t = ms(n);
      p.rate = ELEMENT_TURN_MS / (t * MOVING);
      p.stepForward();
      under.current = true;
      due = Math.max(due, performance.now() - t / 4) + t;
      timer.current = setTimeout(() => {
        under.current = false;
        show(n + 1);
        beat();
      }, due - performance.now());
    };
    timer.current = setTimeout(beat, LEAD_MS);
  };
  const step = (dir: 1 | -1) => {
    stop();
    const p = player.current;
    const n = at.current + dir;
    if (!p || n < 0 || n > total) return;
    p.rate = ELEMENT_TURN_MS / Math.max(STEP_MS, ms(Math.min(at.current, n)));
    if (dir > 0) p.stepForward();
    else p.stepBack();
    show(n);
  };

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.setAttribute("tempo", "1");
    p.setup = view(demo.start, FRAMES[demo.frameId]);
    p.alg = demo.tokens.join(" ");
    p.seekToMove(0);
    p.setAttribute("back-view", "none");
    p.renderer?.setCamera({ ...CAMERA, longitude: demo.side === "left" ? -CAMERA.longitude : CAMERA.longitude });
    show(0);
    return () => clearTimeout(timer.current);
  }, [player, demo, show]);

  const faster = (dir: 1 | -1) => {
    const i = SPEEDS.indexOf(speedRef.current as (typeof SPEEDS)[number]) + dir;
    const to = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i))];
    speedRef.current = to;
    onSpeed(to);
  };
  return { host, playing, done, toggle: () => (playing ? stop() : play()), step, start, faster };
}
