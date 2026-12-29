/**
 * A see-through cube with only the centres and the four cross edges in it, so
 * that none is lost at the back: they keep their colours wherever they are.
 * Edges that fit each other are joined by a line, and one that a single turn
 * puts in beside them carries a "1" (logic/glass/cross).
 *
 * GlassWays: the user's own way and the better one under each other, turning
 * together. By itself until the hands go on or a way is played; then it
 * follows the page's player (useWayPlayer), so every turn button works on it.
 * Dragging one turns both, to look from anywhere.
 */

import { type MutableRefObject, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Frame, reframe } from "@wodzik/cubecore/core";
import type { WaysBeside } from "../../logic/crossTraining/beside";
import { CROSS_SIDES, type CrossState, FACE_ORDER, faceOf, isHalf, parseTokens, readCross, turnAll } from "../../logic/crossCoach/crossModel";
import { NORMALS, type Vec, edgeInSpace, joints, waiting } from "../../logic/glass/cross";
import { stickerColour } from "../practice/Named";
import type { Playing } from "./useWayPlayer";

const TURNING_MS = 420;
/** From one turn to the next by itself: slow enough to follow two cubes. */
const STEP_MS = 950;
/** Before it starts, and at the end before it starts over. */
const BEFORE_MS = 1600;
const AFTER_MS = 3000;
/** Then it stands still at the beginning: nothing moves beside the words for ever. */
const ROUNDS = 2;

interface Look {
  yaw: number;
  pitch: number;
}
/** From the front, a little from the right and from above. */
const LOOK: Look = { yaw: -0.52, pitch: 0.5 };

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function rotated(v: Vec, axis: Vec, angle: number): Vec {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const x = cross(axis, v);
  const k = dot(v, axis) * (1 - c);
  return [v[0] * c + x[0] * s + axis[0] * k, v[1] * c + x[1] * s + axis[1] * k, v[2] * c + x[2] * s + axis[2] * k];
}
/** How far a turn goes, seen along its axis. */
const angleOf = (m: number) => (isHalf(m) ? -Math.PI : m % 3 === 2 ? Math.PI / 2 : -Math.PI / 2);

const GRID: Vec[] = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z): Vec => [x, y, z])));

/** `turning`: this turn, so much of it (0..1) on top of `state`. */
export function drawGlass(canvas: HTMLCanvasElement, state: CrossState, frame: Frame, look: Look, turning: { move: number; done: number } | null) {
  const g = canvas.getContext("2d");
  const [w, h, r] = [canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1];
  if (!g || !w || !h) return;
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) [canvas.width, canvas.height] = [Math.round(w * r), Math.round(h * r)];
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  const css = getComputedStyle(canvas);
  const [glass, body, ground] = [css.color, css.getPropertyValue("--glass-body"), css.getPropertyValue("--color-gray-950")];
  const colour = (face: number) => stickerColour(frame.face[FACE_ORDER[face]]);
  const scale = Math.min(w / 5.3, h / 5.15);
  const seen = (v: Vec) => rotated(rotated(v, NORMALS[0], look.yaw), NORMALS[1], look.pitch);
  const onPage = (v: Vec): Vec => {
    const q = seen(v);
    const f = 12 / (12 - q[2]);
    return [w / 2 + q[0] * scale * f, h / 2 - q[1] * scale * f, q[2]];
  };
  const axis = turning && NORMALS[faceOf(turning.move)];
  const angle = turning ? angleOf(turning.move) * turning.done : 0;
  /** Where a point of the piece at `at` is in the middle of the turn. */
  const moved = (at: Vec, v: Vec): Vec => (axis && dot(at, axis) > 0.5 ? rotated(v, axis, angle) : v);

  interface Quad { points: Vec[]; depth: number; fill: string; line: string; alpha: number; lineAlpha: number }
  const quads: Quad[] = [];
  const face = (at: Vec, n: number, half: number, out: number, q: Omit<Quad, "points" | "depth">, nearer = 0) => {
    const d = NORMALS[n];
    const a: Vec = d[0] ? [0, 1, 0] : [1, 0, 0];
    const b = cross(d, a);
    const points = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => onPage(moved(at, add(add(add(at, d, out), a, i * half), b, j * half))));
    quads.push({ points, depth: onPage(moved(at, add(at, d, out)))[2] + nearer, ...q });
  };
  const towards = (at: Vec, n: number) => seen(moved(at, NORMALS[n]))[2] > 0;

  const edges = CROSS_SIDES.map((_, e) => edgeInSpace(state, e));
  for (const at of GRID) {
    const e = edges.findIndex((x) => x.at.every((v, k) => v === at[k]));
    NORMALS.forEach((d, n) => {
      const front = towards(at, n);
      if (e >= 0) {
        if (!front) return;
        face(at, n, 0.48, 0.48, { fill: body, line: body, alpha: 1, lineAlpha: 1 }, 0.02);
        const sticker = n === edges[e].bottom ? 3 : n === edges[e].side ? FACE_ORDER.indexOf(CROSS_SIDES[e]) : -1;
        if (sticker >= 0) face(at, n, 0.4, 0.49, { fill: colour(sticker), line: "#000", alpha: 1, lineAlpha: 0.45 }, 0.03);
      } else if (dot(at, d) === 1) {
        const centre = at.filter(Boolean).length === 1;
        const on = !!axis && dot(at, axis) > 0.5;
        if (centre) face(at, n, 0.36, 0.48, { fill: colour(n), line: "#000", alpha: front ? 0.95 : 0.22, lineAlpha: 0.35 });
        else face(at, n, 0.44, 0.48, { fill: glass, line: glass, alpha: front ? 0.05 : 0.02, lineAlpha: on ? 0.6 : front ? 0.2 : 0.07 });
      }
    });
  }
  quads.sort((a, b) => a.depth - b.depth);
  g.lineWidth = 1.2;
  for (const q of quads) {
    g.beginPath();
    q.points.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.globalAlpha = q.alpha;
    g.fillStyle = q.fill;
    g.fill();
    g.globalAlpha = q.lineAlpha;
    g.strokeStyle = q.line;
    g.stroke();
  }
  g.globalAlpha = 1;

  // What fits and what waits is said of a position, not of the middle of a turn; a turn of the bottom changes nothing about it.
  if (axis && axis[1] !== -1) return;
  const outside = (e: number, k = 1.5) => onPage(moved(edges[e].at, edges[e].at.map((v) => v * k) as unknown as Vec));
  const size = Math.max(9, scale * 0.24);
  g.strokeStyle = g.fillStyle = "#16a34a";
  g.lineCap = "round";
  g.lineWidth = size * 0.4;
  for (const [a, b] of joints(state)) {
    const [from, to] = [outside(a), outside(b)];
    const corner = add(edges[a].at, edges[b].at);
    const over = onPage(moved(edges[a].at, [corner[0] * 1.1, -1.5, corner[2] * 1.1]));
    g.beginPath();
    g.moveTo(from[0], from[1]);
    g.quadraticCurveTo(over[0], over[1], to[0], to[1]);
    g.stroke();
    for (const p of [from, to]) {
      g.beginPath();
      g.arc(p[0], p[1], size * 0.5, 0, 7);
      g.fill();
    }
  }
  for (const e of waiting(state)) {
    const p = outside(e, 1.55);
    g.beginPath();
    g.arc(p[0], p[1], size, 0, 7);
    g.fillStyle = "#facc15";
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = ground;
    g.stroke();
    g.fillStyle = "#1a1c1f";
    g.font = `700 ${Math.round(size * 1.25)}px ${css.fontFamily}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("1", p[0], p[1] + 1);
  }
}

/** One way: stands after `at` turns, and turns there from the turn before. */
function GlassWay({ start, moves, at, frame, look, name }: { start: CrossState; moves: number[]; at: number; frame: Frame; look: MutableRefObject<Look & { redraw: Set<() => void> }>; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef(0);
  const now = useRef<{ state: CrossState; turning: { move: number; done: number } | null }>({ state: start, turning: null });
  const draw = useRef(() => {});
  draw.current = () => canvas.current && drawGlass(canvas.current, now.current.state, frame, look.current, now.current.turning);
  useEffect(() => {
    const redraw = () => draw.current();
    const views = look.current.redraw;
    views.add(redraw);
    const size = new ResizeObserver(redraw);
    size.observe(canvas.current!);
    return () => {
      views.delete(redraw);
      size.disconnect();
    };
  }, [look]);
  useEffect(() => {
    const from = shown.current;
    shown.current = at;
    const stand = (n: number) => (now.current = { state: turnAll(start, moves.slice(0, n)), turning: null });
    const still = at === 0 || at === from || matchMedia("(prefers-reduced-motion: reduce)").matches;
    stand(still ? at : at - 1);
    draw.current();
    if (still) return;
    const began = performance.now();
    const took = TURNING_MS * (isHalf(moves[at - 1]) ? 1.3 : 1);
    let request = requestAnimationFrame(function step(t) {
      const x = Math.min(1, Math.max(0, (t - began) / took));
      if (x < 1) {
        now.current.turning = { move: moves[at - 1], done: x * x * (3 - 2 * x) };
        request = requestAnimationFrame(step);
      } else stand(at);
      draw.current();
    });
    return () => cancelAnimationFrame(request);
  }, [at, start, moves]);
  return <canvas ref={canvas} role="img" aria-label={`${name}, after ${at} of ${moves.length} turns`} className="block h-full w-full touch-pan-y text-gray-200 [--glass-body:#0d0f12]" />;
}

/** Null: nothing to show for this case (no cross in it that can be read). */
export function glassOf(beside: WaysBeside): { start: CrossState; frame: Frame; yours: number[]; better: number[] } | null {
  const start = readCross(reframe(beside.state, beside.frame));
  if (!start || !beside.yours.tokens.length || !beside.better.tokens.length) return null;
  const plain = (tokens: readonly string[]) => parseTokens(tokens);
  return { start, frame: beside.frame, yours: plain(beside.yours.tokens), better: plain(beside.better.tokens) };
}

export function GlassWays({ beside, playing }: { beside: WaysBeside; playing: Playing | null }) {
  const ways = useMemo(() => glassOf(beside), [beside]);
  const look = useRef({ ...LOOK, redraw: new Set<() => void>() });
  const [alone, setAlone] = useState(0);
  const longest = ways ? Math.max(ways.yours.length, ways.better.length) : 0;
  const by = !!playing;
  useEffect(() => {
    if (by || !longest || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let round = 1;
    let timer: number;
    const step = (n: number) => {
      setAlone(n);
      if (n < longest) timer = window.setTimeout(() => step(n + 1), n ? STEP_MS : BEFORE_MS);
      else
        timer = window.setTimeout(() => {
          if (round++ < ROUNDS) step(0);
          else setAlone(0);
        }, AFTER_MS);
    };
    step(0);
    return () => window.clearTimeout(timer);
  }, [by, longest]);
  // A way was played to its end: the longer one goes on to its own, so that its turns too many are seen.
  const [more, setMore] = useState(0);
  const ended = !!playing && !!ways && !playing.running && playing.at === ways[playing.key === "yours" ? "yours" : "better"].length ? playing.at : null;
  useEffect(() => {
    setMore(0);
    if (ended === null || ended >= longest) return;
    const timer = window.setInterval(() => setMore((n) => Math.min(n + 1, longest - ended)), STEP_MS);
    return () => window.clearInterval(timer);
  }, [ended, longest]);
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  if (!ways) return null;
  const at = playing ? playing.at + (ended === null ? 0 : more) : alone;
  const onDrag = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    look.current.yaw = d.yaw + (e.clientX - d.x) * 0.01;
    look.current.pitch = Math.max(-1.3, Math.min(1.3, d.pitch + (e.clientY - d.y) * 0.01));
    look.current.redraw.forEach((r) => r());
  };
  return (
    <div
      className="absolute inset-0 flex cursor-grab gap-2 md:flex-col"
      data-testid="glass"
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, yaw: look.current.yaw, pitch: look.current.pitch };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={onDrag}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {([["Yours", ways.yours, beside.yours.tokens], ["Better", ways.better, beside.better.tokens]] as const).map(([name, moves, tokens]) => (
        <div key={name} className="relative min-h-0 min-w-0 flex-1">
          <GlassWay start={ways.start} moves={moves} at={Math.min(at, moves.length)} frame={ways.frame} look={look} name={name === "Yours" ? "Your way" : "The better way"} />
          <p className="pointer-events-none absolute left-0 top-0 text-[15px] text-gray-300">
            {name}
            <span className="block text-[22px] font-semibold leading-tight tabular-nums text-white">
              {Math.min(at, moves.length)}
              <span className="text-gray-400"> / {moves.length}</span>
            </span>
            {/* the turn that is made; the letters of the summary are only lit when it is played from there */}
            <span className="block text-[22px] font-semibold leading-tight tabular-nums text-white max-md:hidden">{at > 0 && at <= tokens.length ? tokens[at - 1] : ""}</span>
          </p>
        </div>
      ))}
    </div>
  );
}
