/**
 * SolveReplay — a recorded solve on cubecore's <cube-player>: the scramble,
 * then every move at the moment it was made (real time, pauses included),
 * with the stages as a segmented bar over the controls (stage-group and cube
 * colours — stageGroups.ts, cubeColors.ts) — hover /
 * playhead shows the stage, click a stage to jump there.
 *
 * With rotations recorded (gyroscope), it's replayed as it was held: the
 * cube picked up in its grip, the x / y / z at their moments. Without them,
 * it's shown as the solver held it: the cross colour down, with the front the
 * app uses everywhere else (frameForBottom — white down: green front), so a
 * yellow-top solver sees yellow on top (user feedback 4).
 *
 * Turning the view: a drag turns the cube itself, freely in every direction
 * (the renderer's own drag orbits the camera and stops short of the poles);
 * a double click puts it back as held.
 *
 * Step focus (`focuses`, logic/stepFocus.ts): the step under the playhead —
 * or the one the analysis pinned (`pinFocus`: a stage row, a timeline group, a
 * "Show me") — is made legible: its pieces in colour, the rest dimmed or grey
 * (cubecore's `mask`), and, for a pair, the view turned about the vertical
 * axis so its slot faces the viewer front-right (eased; only without recorded
 * rotations, whose grip is the recording's own). A double click puts the
 * view back to the step's. A pin holds while a "Show me" loops and while the
 * playhead stays where it was parked or inside the step; any other move of
 * the playhead lets the focus follow it again.
 *
 * Snapping (logic/turnSnap.ts): a click or drag on the bar lands right after
 * a move — the thumb jumps to the nearest turn, never inside a turn or a
 * pause; hovering marks the turn it would land on with its move.
 *
 * Stepping, as in the StepPlayer (components/player): it opens at the start and
 * stands still — only its play button, Space or a "Show me" plays it. ←/→ step
 * one move, Home goes to the start, without clicking the replay first. While
 * stepping (and in a compare, while it stands still) the move due has its
 * arrow on the cube.
 *
 * Compare (`compareOpen`…, the step compare beside it — analysis/StepCompare):
 * the replay is held to one step's moves — parked at its start, the step's
 * focus pinned, its own bar and buttons hidden (the whole solve's; the
 * compare's one transport drives both cubes) — and played, stepped and
 * restarted by the compare: at the recorded timing, or one move at a time at
 * a uniform tempo, always stopping at the step's last move.
 *
 * Gyro (`gyroTrack`: the solve's orientation track, the analysis' Gyro pill):
 * the cube turns as the solver held it — the recorded gyroscope at the
 * playhead, slerped between its ~10 readings a second (orientationAt),
 * followed every frame while playing, scrubbing, stepping, at any speed. The
 * recording is then the PHYSICAL moves (no rotations in it — the gyro turns
 * the whole cube; switching keeps the playhead and playing). It takes the
 * camera from the step focus (the mask stays: pieces in colour, the gyro's
 * view); a drag turns the cube for as long as the button is held, then it
 * eases back to the gyro's; while a step compare is open the replay shows
 * the compare's fixed view (`compareView`, the other cube's), so the two
 * cubes stay side by side the same way round.
 *
 * `seekToStage` (ref) jumps to a stage's start (the stage rows in
 * SolveAnalysis); `playRange` replays one moment of the solve (a verdict's
 * "Show me"): from a second before it to just after, at half speed, three
 * times (over 4 s: once, at full speed), its ends marked on the bar — any
 * pause or seek by hand cancels it.
 */

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import "@wodzik/cubecore/element";
import type { CubePlayer, Marker } from "@wodzik/cubecore/element";
import { type Frame, type Move, parseAlg, turnArrow } from "@wodzik/cubecore/core";
import type { Segment } from "@wodzik/cubecore/timeline";
import type { SolveRecord } from "../types/solve";
import type { StageTiming } from "../logic/stageDetection/stageTiming";
import { useCubeLook } from "../hooks/useCubeLook";
import { groupStageTimings, stageGroupShades, stageSlotLabel } from "./stageGroups";
import { stageCubeColors } from "./cubeColors";
import { useMoveReading } from "../hooks/useMoveReading";
import { type CurrentItem, type DisplayItem, type HeldToken, heldTokens, plainTokens, playbackItems, printedMove } from "../logic/solveRotations";
import { collapseRun } from "../logic/moveReduction";
import { frameQuaternion } from "../logic/frameView";
import { crossDownFrame, crossFaceOf, heldLetter } from "../logic/insights/held";
import { type TurnStop, nearestTurn, turnStops } from "../logic/turnSnap";
import { type Quat, type StepFocus, qAxis, qMul, turnedView } from "../logic/stepFocus";
import { type TrackSample, orientationAt } from "../logic/orientationTrack";
import { useTurnArrows } from "../hooks/useTurnArrows";
import { guardDragSurface, holdDrag } from "./dragGuard";
import { usePlayerKeys } from "./player/usePlayerKeys";

const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };
const sameQuat = (a: Quat, b: Quat) => a.x === b.x && a.y === b.y && a.z === b.z && a.w === b.w;
/** How slowly the view eases to a step's (renderer smoothing, 0 = snap). */
const FOCUS_EASE = 0.85;
/** The gyro view's smoothing (the live cube's is 0.6): soft on a jump, close behind while playing. */
const GYRO_EASE = 0.4;

/** The stage under the playhead (a section's start belongs to it; past the end: the last). */
export function stageAt(segments: readonly Segment[], time: number): string | null {
  const s = segments.find((x) => time >= x.start && time < x.end) ?? (segments.length && time >= segments[segments.length - 1].end ? segments[segments.length - 1] : null);
  return s?.id ?? null;
}

/**
 * The shown moves (held tokens: a run never merged across a rotation, a slice
 * as one) played as the cube's own turns — for the gyro view, where the track
 * turns the cube. A run of one face: that turn merged (R R → R2); a slice or
 * wide move: its face turns.
 */
function physicalItems(record: SolveRecord, held: readonly HeldToken[]): DisplayItem[] {
  const out: DisplayItem[] = [];
  for (const item of playbackItems(held)) {
    if (item.rotation) continue;
    const raw = record.moves.slice(item.first, item.last + 1).map((m) => m.move);
    if (raw.length === 0) continue;
    if (raw.every((m) => m === raw[0])) {
      const merged = collapseRun(raw[0], raw.length);
      if (merged) out.push({ ...item, move: printedMove(merged), turn: merged });
    } else out.push({ ...item, move: raw.join(" "), turn: raw.join(" ") });
  }
  return out;
}

/** The cross face down: the frame a solve without rotations is shown in (null: as recorded — rotations recorded, or no cross). */
function crossDown(record: SolveRecord, held: boolean): Frame | null {
  if (held || record.method === "unknown") return null;
  const bs = record.method === "Roux" ? record.roux : record.method === "LBL" ? record.lbl : record.cfop;
  const face = crossFaceOf(bs ?? []);
  return face ? crossDownFrame(face) : null;
}

/** How the replay holds the cube before any drag: the cross face down (null: as recorded — rotations recorded, or no cross). */
export function replayHold(record: SolveRecord, held: boolean): Quat | null {
  const frame = crossDown(record, held);
  return frame ? frameQuaternion(frame) : null;
}

export interface SolveReplayRef {
  /** Jump to the stage's start (else, with no timed stages — a move-count-only session — to the raw move index). */
  seekToStage: (stage: string, moveIndex: number) => void;
  /** Replay a stretch: from 1 s before `fromMs` to 0.3 s after `toMs`, at half speed, three times, then pause. */
  playRange: (fromMs: number, toMs: number) => void;
  stopRange: () => void;
  /** Jump to a moment (ms of the solve), without playing. */
  seekTo: (ms: number) => void;
  /** Focus on this stage (call before the seek / playRange that goes with it); null: follow the playhead. */
  pinFocus: (stage: string | null) => void;
  /** Hold the replay to one step (raw move range), parked at its start with its focus pinned. */
  compareOpen: (stage: string, rawStart: number, rawEnd: number) => void;
  /** Back to the whole solve (stays where it is). */
  compareClose: () => void;
  /** Play the step: `tempo` moves per second, uniform; null: as recorded. From its start again when at its end. `onEnd`: at its last move. */
  comparePlay: (tempo: number | null, onEnd?: () => void) => void;
  comparePause: () => void;
  /** One move of the step forward (1) or back (−1). */
  compareStep: (dir: 1 | -1) => void;
  /** Back to the step's start. */
  compareRestart: () => void;
}

/** A step the replay is held to (compare). Player move counts: the step starts with `startApplied` done and ends with `endApplied`. */
interface CompareRun {
  startApplied: number;
  endApplied: number;
  /** Real timing: where to stop (just after the last move's turn). */
  endMs: number;
  playing: boolean;
  /** Uniform tempo: the first step's timeout, then the steps' interval. */
  timer: ReturnType<typeof setTimeout> | null;
  onEnd?: () => void;
}
/** Real timing: how long after the step's last move the replay stops (its turn shown whole). */
const COMPARE_TAIL_MS = 350;
/** How long the player animates one step (stepForward's minimum). */
const STEP_TURN_MS = 250;
/**
 * The earliest a move ends in the replay. The player counts a move done from
 * its recorded time on, so the solve's first move (at 0 — it started the
 * timer) would already be done at 0.00: the start, and the cross compare's
 * start, would show the cube one move in. Its turn (the player animates a
 * move ~150 ms) ends here instead.
 */
const FIRST_MOVE_MS = 150;

/** playRange: lead-in before the moment, run-out after it, passes, speed. */
const RANGE_LEAD_MS = 1000;
const RANGE_TAIL_MS = 300;
const RANGE_PASSES = 3;
const RANGE_RATE = 0.5;
/** A longer stretch plays once, at full speed (UX S8). */
const RANGE_LONG_MS = 4000;

interface RangeLoop {
  start: number;
  end: number;
  markers: Marker[];
  pass: number;
  /** What to put back. */
  rate: number;
  savedMarkers: Marker[] | null;
  /** The last time seen, to tell a seek by hand from playback. */
  last: number;
}

/** The stages as player segments: back to back from the timer start, recognition first. */
export function stageSegmentsFor(timings: readonly StageTiming[]): Segment[] {
  const segments: Segment[] = [];
  let at = 0;
  for (const group of groupStageTimings(timings)) {
    const [base, alt] = stageGroupShades(group.label);
    group.timings
      .filter((t) => t.totalMs > 0)
      .forEach((t, i) => {
        const cube = stageCubeColors(t, timings);
        const slot = stageSlotLabel(t.stage);
        // no recognition split: hatching means a mistake in the analysis (UX S2)
        segments.push({
          start: at,
          end: at + t.totalMs,
          label: group.label,
          detail: group.timings.length > 1 ? (slot ?? t.stage) : undefined,
          id: t.stage,
          moves: t.moveCount,
          color: cube?.[0] ?? (i % 2 === 0 ? base : alt),
        });
        at += t.totalMs;
      });
  }
  return segments;
}

const pageTheme = () => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

interface SolveReplayProps {
  record: SolveRecord;
  timings: readonly StageTiming[];
  className?: string;
  /** The move (or rotation) last played — for marking it in the move lists. */
  onCurrent?: (current: CurrentItem | null) => void;
  /** Step focus by stage id (stepFocuses); null / left out: the plain replay. */
  focuses?: Record<string, StepFocus> | null;
  /** The stage focused now (null: none). */
  onFocus?: (stage: string | null) => void;
  /** Gyro: the solve's orientation track — the cube turns as it was held (null / left out: off). */
  gyroTrack?: readonly TrackSample[] | null;
  /** The step compare's view (the other cube's): the replay's while a compare is open with the gyro on. */
  compareView?: Quat | null;
}

export const SolveReplay = forwardRef<SolveReplayRef, SolveReplayProps>(
  ({ record, timings, className = "", onCurrent, focuses = null, onFocus, gyroTrack = null, compareView = null }, ref) => {
    const host = useRef<HTMLDivElement>(null);
    /** The record the recording was built for (a gyro switch keeps the playhead; another solve starts over). */
    const recordIdRef = useRef<string | null>(null);
    const player = useRef<CubePlayer | null>(null);
    const segmentsRef = useRef<Segment[]>([]);
    const playerIndexRef = useRef<(raw: number) => number>((i) => i);
    /** Raw move index → the player's moves done once it is done (its item played whole). */
    const playerEndRef = useRef<(raw: number) => number>((i) => i + 1);
    const moveTimesRef = useRef<number[]>([]);
    const compareRef = useRef<CompareRun | null>(null);
    const itemOfMoveRef = useRef<DisplayItem[]>([]);
    /** Where a scrub of the bar may land (turnSnap). */
    const stopsRef = useRef<TurnStop[]>([]);
    const loopRef = useRef<RangeLoop | null>(null);
    /** The hold (cross down) and the drags on top of it. */
    const holdRef = useRef<Quat>(IDENTITY);
    const viewRef = useRef<Quat>(IDENTITY);
    const onCurrentRef = useRef(onCurrent);
    onCurrentRef.current = onCurrent;
    const onFocusRef = useRef(onFocus);
    onFocusRef.current = onFocus;
    const focusesRef = useRef(focuses);
    focusesRef.current = focuses;
    /** The step focused (undefined: not yet), the pinned one, where the playhead was parked with a pin. */
    const shownFocusRef = useRef<string | null | undefined>(undefined);
    const pinRef = useRef<string | null>(null);
    const parkRef = useRef<number | null>(null);
    /** The step's view (the hold, turned for a pair); a double click goes back to it. */
    const stepViewRef = useRef<Quat>(IDENTITY);
    /** Rotations recorded: the recording turns the cube itself — no view turns. */
    const heldRecRef = useRef(false);
    /** Gyro on: the track turns the cube (no view turns either); the drag holding it; the last orientation shown. */
    const gyroRef = useRef<readonly TrackSample[] | null>(null);
    const draggingRef = useRef(false);
    const gyroShownRef = useRef<{ t: number; q: Quat } | null>(null);
    const compareViewRef = useRef(compareView);
    compareViewRef.current = compareView;

    /** Show the focus of the pinned step, else of the one under the playhead (`force`: even if it is the same step). */
    const refreshFocus = (force = false) => {
      const p = player.current;
      if (!p) return;
      const fs = focusesRef.current;
      const stage = fs ? (pinRef.current ?? stageAt(segmentsRef.current, p.currentTime)) : null;
      const f = stage ? (fs?.[stage] ?? null) : null;
      const key = f?.unit ?? null;
      if (!force && key === shownFocusRef.current) return;
      shownFocusRef.current = key;
      p.mask = f?.mask ?? null;
      onFocusRef.current?.(key);
      if (gyroRef.current) return; // the gyro's view (the mask still the step's)
      const view = f && !heldRecRef.current ? turnedView(holdRef.current, f.turnDeg) : holdRef.current;
      // a new view only when the step's differs: a drag stays while the slot does
      if (!sameQuat(view, stepViewRef.current)) {
        stepViewRef.current = view;
        viewRef.current = view;
        p.renderer?.setOrientation(view, FOCUS_EASE);
      }
    };
    /** A pin ends when the playhead leaves its stage, unless a "Show me" loops or it is still where it was parked. */
    const checkPin = () => {
      const p = player.current;
      const pin = pinRef.current;
      if (!p || !pin || loopRef.current || compareRef.current) return;
      const t = p.currentTime;
      if (parkRef.current !== null && Math.abs(t - parkRef.current) < 1) return;
      const s = segmentsRef.current.find((x) => x.id === pin);
      if (s && t >= s.start - 1 && t <= s.end + 1) return;
      pinRef.current = null;
      parkRef.current = null;
    };
    /** Stepped by hand since it last played: the move due is drawn on the cube. */
    const steppingRef = useRef(false);
    const arrowRef = useRef(-1);
    const arrowShapeRef = useRef<"box" | "circle">("circle");
    arrowShapeRef.current = useTurnArrows().shape;
    const refreshArrow = () => {
      const p = player.current;
      if (!p) return;
      const c = compareRef.current;
      const on = c ? !c.playing && p.applied >= c.startApplied && p.applied < c.endApplied : steppingRef.current && !p.playing;
      const at = on && p.applied < p.moves.length ? p.applied : -1;
      if (at === arrowRef.current) return;
      arrowRef.current = at;
      p.showTurnArrows(at < 0 ? null : [turnArrow(p.moves[at])], { shape: arrowShapeRef.current }, host);
    };
    /** Step by hand (not in a compare: its own transport has the keys). */
    const byHand = (run: (p: CubePlayer) => void) => {
      const p = player.current;
      if (!p || compareRef.current) return;
      steppingRef.current = true;
      run(p);
      refreshArrow();
    };
    usePlayerKeys(
      {
        next: () => byHand((p) => p.stepForward()),
        back: () => byHand((p) => p.stepBack()),
        start: () => byHand((p) => p.toStart()),
        toggle: () => !compareRef.current && player.current?.toggle(),
      },
      host
    );
    const { skin } = useCubeLook();
    const reading = useMoveReading();

    /** Stop a playRange loop: put speed and markers back; `pause`: also stop playing. */
    const endLoop = (pause: boolean) => {
      const p = player.current;
      const l = loopRef.current;
      loopRef.current = null; // first: our own pause below must not count as one by hand
      if (!p || !l) return;
      p.rate = l.rate;
      p.markers = l.savedMarkers;
      if (pause && p.playing) p.pause();
      if (pause) parkRef.current = p.currentTime;
    };

    /** Stop the step playing; `atEnd`: it reached its last move (settle there, tell the compare). */
    const stopCompare = (atEnd: boolean) => {
      const c = compareRef.current;
      const p = player.current;
      if (!c) return;
      if (c.timer) {
        clearTimeout(c.timer);
        clearInterval(c.timer);
      }
      c.timer = null;
      const was = c.playing;
      c.playing = false;
      if (was && p?.playing) p.pause(); // only our own playing: a "Show me" started meanwhile keeps going
      if (atEnd && p) p.seekToMove(c.endApplied);
      if (was && atEnd) c.onEnd?.();
      refreshArrow();
    };

    useEffect(() => {
      const p = document.createElement("cube-player") as CubePlayer;
      p.setAttribute("progress", "");
      p.setAttribute("markers", "");
      p.setAttribute("theme", pageTheme());
      p.style.width = "100%";
      p.style.height = "100%";
      p.style.minWidth = "0";
      p.style.minHeight = "0";
      // Controls and bar are drawn in currentColor — the page's text colour.
      p.style.color = pageTheme() === "light" ? "#1f2937" : "#e5e7eb";
      host.current?.append(p);
      player.current = p;
      let shown: DisplayItem | null = null;
      const onTime = () => {
        const item = p.applied > 0 ? (itemOfMoveRef.current[p.applied - 1] ?? null) : null;
        if (item === shown) return;
        shown = item;
        onCurrentRef.current?.(
          item ? (item.rotation ? { rotation: true, after: item.after! } : { rotation: false, first: item.first, last: item.last }) : null
        );
      };
      p.addEventListener("timeupdate", onTime);
      const onFocusTime = () => {
        checkPin();
        refreshFocus();
      };
      const onLoopTime = () => {
        const l = loopRef.current;
        if (!l) return;
        const time = p.currentTime;
        // A jump the playback didn't make (ours set `last` first): a seek by hand.
        if (time < l.last - 50 || time > l.last + 1000) return endLoop(false);
        l.last = time;
        if (time < l.end) return;
        if (l.pass >= RANGE_PASSES) return endLoop(true);
        l.pass++;
        l.last = l.start;
        p.seek(l.start);
        if (!p.playing) p.play();
      };
      // Compare, real timing: stop at the step's last move.
      const onCompareTime = () => {
        const c = compareRef.current;
        if (!c?.playing || c.timer) return;
        if (p.applied > c.endApplied || (p.applied >= c.endApplied && p.currentTime >= c.endMs)) stopCompare(true);
      };
      // A pause by hand (ours clear the loop first).
      const onPause = () => {
        if (loopRef.current) endLoop(false);
      };
      p.addEventListener("timeupdate", onLoopTime);
      p.addEventListener("timeupdate", onCompareTime);
      // after the loop's handler: a loop ended by hand has let go of the pin's hold
      p.addEventListener("timeupdate", onFocusTime);
      p.addEventListener("pause", onPause);
      const onPlay = () => {
        steppingRef.current = false;
        refreshArrow();
      };
      p.addEventListener("play", onPlay);
      p.addEventListener("timeupdate", refreshArrow);
      // Free rotation: a drag on the cube (not the controls) turns the cube, about the
      // screen's vertical and horizontal axes; the renderer's camera orbit never sees it.
      const onCanvas = (e: Event) => e.composedPath()[0] instanceof HTMLCanvasElement;
      let last: { x: number; y: number } | null = null;
      const down = (e: PointerEvent) => {
        if (!onCanvas(e) || e.button !== 0) return;
        e.stopPropagation();
        // no native drag of the canvas, no selection across the modal (dblclick still fires)
        e.preventDefault();
        holdDrag();
        last = { x: e.clientX, y: e.clientY };
        // gyro: the drag starts from what is shown and holds it until let go
        if (gyroRef.current && gyroShownRef.current) viewRef.current = gyroShownRef.current.q;
        draggingRef.current = true;
        (e.composedPath()[0] as HTMLCanvasElement).setPointerCapture?.(e.pointerId);
      };
      const move = (e: PointerEvent) => {
        if (!last) return;
        e.stopPropagation();
        const dx = e.clientX - last.x, dy = e.clientY - last.y;
        last = { x: e.clientX, y: e.clientY };
        const r = p.renderer;
        if (!r) return;
        const lon = (r.cameraOptions.longitude * Math.PI) / 180;
        const lat = (r.cameraOptions.latitude * Math.PI) / 180;
        // the camera's right axis, and its up axis (both in world space)
        const right = [Math.cos(lon), 0, -Math.sin(lon)];
        const up = [-Math.sin(lat) * Math.sin(lon), Math.cos(lat), -Math.sin(lat) * Math.cos(lon)];
        const turn = qMul(qAxis(right[0], right[1], right[2], dy * 0.5), qAxis(up[0], up[1], up[2], dx * 0.5));
        viewRef.current = qMul(turn, viewRef.current);
        r.setOrientation(viewRef.current);
      };
      const up = (e: PointerEvent) => {
        if (!last) return;
        e.stopPropagation();
        last = null;
        draggingRef.current = false;
        gyroShownRef.current = null; // back to the gyro's view
      };
      const reset = (e: MouseEvent) => {
        if (!onCanvas(e)) return;
        if (gyroRef.current) return; // the gyro's view comes back by itself
        viewRef.current = stepViewRef.current;
        p.renderer?.setOrientation(viewRef.current);
      };
      // Snap to turns: after the player's own handlers (registered first) have
      // seeked to the pointer, the thumb moves on to the nearest turn.
      const bar = p.shadowRoot?.querySelector<HTMLElement>(".progress") ?? null;
      const track = p.shadowRoot?.querySelector<HTMLElement>(".track") ?? null;
      const tick = document.createElement("div");
      tick.setAttribute("part", "snap-tick");
      tick.style.cssText =
        "position:absolute;top:50%;width:2px;height:calc(var(--cc-progress-height) + 10px);transform:translate(-50%,-50%);" +
        "background:currentColor;border-radius:1px;pointer-events:none;z-index:1;display:none";
      const chip = document.createElement("span");
      chip.style.cssText =
        "position:absolute;top:calc(100% + 2px);left:50%;transform:translateX(-50%);padding:0 4px;border-radius:4px;" +
        "font:600 10px/14px ui-monospace,monospace;white-space:nowrap;" +
        "background:var(--cc-tooltip-bg,#111827);color:var(--cc-tooltip-fg,currentColor);border:1px solid var(--cc-tooltip-border,transparent)";
      tick.append(chip);
      track?.append(tick);
      const stopTimes = () => stopsRef.current.map((s) => s.playerMs);
      const snap = () => {
        const k = nearestTurn(p.currentTime, stopTimes());
        const to = stopsRef.current[k]?.playerMs;
        if (to !== undefined && to !== p.currentTime) p.seek(to);
      };
      const hideTick = () => {
        tick.style.display = "none";
      };
      const showTick = (clientX: number) => {
        const r = track?.getBoundingClientRect();
        if (!r || r.width <= 0 || p.duration <= 0) return hideTick();
        const time = (Math.min(Math.max(clientX - r.left, 0), r.width) / r.width) * p.duration;
        const s = stopsRef.current[nearestTurn(time, stopTimes())];
        if (!s) return hideTick();
        tick.style.left = `${(Math.min(s.playerMs, p.duration) / p.duration) * 100}%`;
        chip.textContent = s.label || "start";
        tick.style.display = "block";
      };
      const barDown = (e: PointerEvent) => {
        // the player captured the pointer (a drag off the bar keeps seeking); no selection meanwhile
        e.preventDefault();
        holdDrag();
        hideTick();
        snap();
      };
      const barMove = (e: PointerEvent) => {
        if (bar?.classList.contains("dragging")) return snap();
        if (e.pointerType === "mouse") showTick(e.clientX);
      };
      bar?.addEventListener("pointerdown", barDown);
      bar?.addEventListener("pointermove", barMove);
      bar?.addEventListener("pointerleave", hideTick);
      const hostEl = host.current;
      const unguard = guardDragSurface(p);
      hostEl?.addEventListener("pointerdown", down, true);
      hostEl?.addEventListener("pointermove", move, true);
      hostEl?.addEventListener("pointerup", up, true);
      hostEl?.addEventListener("pointercancel", up, true);
      hostEl?.addEventListener("dblclick", reset, true);
      const themeWatch = new MutationObserver(() => {
        p.setAttribute("theme", pageTheme());
        p.style.color = pageTheme() === "light" ? "#1f2937" : "#e5e7eb";
      });
      themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return () => {
        hostEl?.removeEventListener("pointerdown", down, true);
        hostEl?.removeEventListener("pointermove", move, true);
        hostEl?.removeEventListener("pointerup", up, true);
        hostEl?.removeEventListener("pointercancel", up, true);
        hostEl?.removeEventListener("dblclick", reset, true);
        themeWatch.disconnect();
        unguard();
        bar?.removeEventListener("pointerdown", barDown);
        bar?.removeEventListener("pointermove", barMove);
        bar?.removeEventListener("pointerleave", hideTick);
        tick.remove();
        p.removeEventListener("timeupdate", onTime);
        p.removeEventListener("timeupdate", onLoopTime);
        p.removeEventListener("timeupdate", onCompareTime);
        stopCompare(false);
        compareRef.current = null;
        p.removeEventListener("timeupdate", onFocusTime);
        p.removeEventListener("pause", onPause);
        p.removeEventListener("play", onPlay);
        p.removeEventListener("timeupdate", refreshArrow);
        loopRef.current = null;
        p.remove();
        player.current = null;
      };
    }, []);

    useEffect(() => {
      if (player.current) player.current.skin = skin;
    }, [skin]);

    useEffect(() => {
      const p = player.current;
      if (!p) return;
      // With rotations recorded (gyroscope): picked up as it was held, the
      // rotations in between, each move as it was seen. One step per shown
      // move: U U is one U2 (U' U' one U2', turned that way).
      const gyro = gyroTrack && gyroTrack.length > 0 ? gyroTrack : null;
      const held = heldTokens(record, reading);
      // gyro: the physical moves (the track turns the cube, rotations and all), one step per shown move
      const items = gyro && held ? physicalItems(record, held) : playbackItems(gyro ? plainTokens(record) : (held ?? plainTokens(record)));
      const moves: { move: Move; t: number }[] = [];
      const itemOfMove: DisplayItem[] = [];
      for (const item of items)
        for (const move of parseAlg(item.turn ?? item.move)) {
          moves.push({ move, t: Math.max(FIRST_MOVE_MS, item.t) });
          itemOfMove.push(item);
        }
      const scramble = parseAlg(held && !gyro && record.startRotation ? `${record.scramble} ${record.startRotation}` : record.scramble);
      // Raw move index → the player's (rotations and collapsed runs shift it).
      const at: number[] = [];
      const atEnd: number[] = [];
      itemOfMove.forEach((item, n) => {
        for (let i = item.first; i <= item.last; i++) {
          at[i] ??= n;
          atEnd[i] = n + 1;
        }
      });
      playerIndexRef.current = (i) => at[i] ?? i;
      playerEndRef.current = (i) => atEnd[i] ?? i + 1;
      moveTimesRef.current = moves.map((m) => m.t);
      itemOfMoveRef.current = itemOfMove;
      // The turns a scrub lands on, lettered as the lists letter them (without rotations: the cross down;
      // gyro: the physical moves played, named as held).
      const frame = crossDown(record, !!held);
      const heldName = new Map<number, string>();
      if (gyro && held) for (const it of playbackItems(held)) if (!it.rotation) heldName.set(it.first, it.move);
      stopsRef.current = turnStops(items, (i) => record.moves[i]?.relativeMs).map((s) => ({
        ...s,
        ...(frame && s.label ? { label: heldLetter(frame, s.label) } : {}),
        ...(heldName.has(s.first) ? { label: heldName.get(s.first)! } : {}),
        ...(s.first >= 0 ? { playerMs: Math.max(FIRST_MOVE_MS, s.playerMs) } : {}),
      }));
      // Switching the gyro on / off: the same moment, still playing if it was.
      const same = recordIdRef.current === record.id;
      recordIdRef.current = record.id;
      const keepMs = same ? p.currentTime : 0;
      const wasPlaying = same && p.playing;
      p.recording = { scramble, moves, totalMs: Math.max(record.timeMs, moves.at(-1)?.t ?? 0) };
      arrowRef.current = -1; // other moves: drawn anew
      p.showTurnArrows(null, {}, host);
      if (!same) steppingRef.current = false;
      if (keepMs > 0) p.seek(keepMs);
      if (wasPlaying && !p.playing) p.play();
      // Held as solved: the cross colour down (the recorded grip when rotations were recorded; gyro: the track's).
      holdRef.current = gyro ? IDENTITY : (replayHold(record, !!held) ?? IDENTITY);
      heldRecRef.current = !!held;
      gyroRef.current = gyro;
      gyroShownRef.current = null;
      viewRef.current = holdRef.current;
      stepViewRef.current = holdRef.current;
      if (!gyro) p.renderer?.setOrientation(viewRef.current, same ? FOCUS_EASE : 0);
      if (!same) {
        pinRef.current = null;
        parkRef.current = null;
      }
      shownFocusRef.current = undefined; // the focus is shown again (its view, or the gyro's)
    }, [record, reading, gyroTrack]);

    // Gyro: every frame, the track's orientation at the playhead (not while a drag holds the cube; a compare: its fixed view).
    useEffect(() => {
      if (!gyroTrack || gyroTrack.length === 0) return;
      let raf = 0;
      const frame = () => {
        raf = requestAnimationFrame(frame);
        const p = player.current;
        const r = p?.renderer;
        if (!p || !r || draggingRef.current) return;
        if (compareRef.current) {
          const v = compareViewRef.current;
          if (v && gyroShownRef.current?.q !== v) {
            gyroShownRef.current = { t: -1, q: v };
            r.setOrientation(v, FOCUS_EASE);
          }
          return;
        }
        const t = p.currentTime;
        if (gyroShownRef.current && gyroShownRef.current.t === t) return;
        const q = orientationAt(gyroTrack, t);
        if (!q) return;
        // a jump (seek, scrub, a drag let go): eased; playing: close behind
        const jump = !gyroShownRef.current || Math.abs(t - gyroShownRef.current.t) > 250;
        gyroShownRef.current = { t, q };
        viewRef.current = q;
        r.setOrientation(q, jump ? FOCUS_EASE : GYRO_EASE);
      };
      raf = requestAnimationFrame(frame);
      return () => cancelAnimationFrame(raf);
    }, [gyroTrack]);

    useEffect(() => {
      segmentsRef.current = stageSegmentsFor(timings);
      if (player.current) player.current.segments = segmentsRef.current;
    }, [timings]);

    // After the recording and the sections: the focus of where the playhead is (focuses changed: rebuilt).
    useEffect(() => {
      refreshFocus(true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focuses, timings, record, reading, gyroTrack]);

    useImperativeHandle(ref, () => ({
      seekToStage: (stage, moveIndex) => {
        const p = player.current;
        if (!p) return;
        const s = segmentsRef.current.find((x) => x.id === stage);
        if (s) p.seek(s.start);
        else p.seekToMove(playerIndexRef.current(moveIndex));
      },
      playRange: (fromMs, toMs) => {
        const p = player.current;
        if (!p) return;
        if (loopRef.current) endLoop(false);
        const start = Math.max(0, fromMs - RANGE_LEAD_MS);
        const markers = [
          { time: fromMs, label: "" },
          { time: toMs, label: "" },
        ];
        if (p.playing) p.pause(); // before the loop exists: not a pause by hand
        const end = Math.min(toMs + RANGE_TAIL_MS, p.duration > 0 ? p.duration - 20 : Infinity);
        const long = toMs - fromMs > RANGE_LONG_MS;
        loopRef.current = { start, end, markers, pass: long ? RANGE_PASSES : 1, rate: p.rate, savedMarkers: p.markers, last: start };
        p.rate = long ? 1 : RANGE_RATE;
        p.markers = markers;
        p.seek(start);
        p.play();
      },
      stopRange: () => endLoop(true),
      seekTo: (ms) => {
        const p = player.current;
        if (!p) return;
        if (loopRef.current) endLoop(true);
        parkRef.current = Math.max(0, ms);
        p.seek(Math.max(0, ms));
      },
      pinFocus: (stage) => {
        pinRef.current = stage;
        parkRef.current = null;
        refreshFocus();
      },
      compareOpen: (stage, rawStart, rawEnd) => {
        const p = player.current;
        if (!p) return;
        if (loopRef.current) endLoop(true);
        stopCompare(false);
        const startApplied = playerIndexRef.current(rawStart);
        const endApplied = Math.max(startApplied, playerEndRef.current(rawEnd));
        const times = moveTimesRef.current;
        const last = times[endApplied - 1] ?? 0;
        const next = times[endApplied];
        const endMs = next !== undefined ? Math.min(last + COMPARE_TAIL_MS, Math.max(last, next - 1)) : last + COMPARE_TAIL_MS;
        compareRef.current = { startApplied, endApplied, endMs, playing: false, timer: null };
        p.setAttribute("controls", "none");
        p.removeAttribute("progress");
        pinRef.current = stage;
        parkRef.current = null;
        p.seekToMove(startApplied);
        refreshFocus();
        refreshArrow();
      },
      compareClose: () => {
        if (!compareRef.current) return;
        stopCompare(false);
        compareRef.current = null;
        player.current?.removeAttribute("controls");
        player.current?.setAttribute("progress", "");
        steppingRef.current = false;
        refreshArrow();
        parkRef.current = player.current?.currentTime ?? null;
      },
      comparePlay: (tempo, onEnd) => {
        const p = player.current;
        const c = compareRef.current;
        if (!p || !c) return;
        stopCompare(false);
        c.onEnd = onEnd;
        if (p.applied >= c.endApplied || p.applied < c.startApplied) p.seekToMove(c.startApplied);
        c.playing = true;
        refreshArrow();
        if (tempo === null) {
          p.play(); // at the player's own speed (its speed button)
          return;
        }
        const tick = () => {
          if (p.applied >= c.endApplied) return stopCompare(true);
          p.stepForward();
        };
        // In step with the alternative's cube (its move k done at k beats): each step starts a turn's length before the beat.
        const beat = 1000 / tempo;
        c.timer = setTimeout(() => {
          if (!c.playing) return;
          tick();
          if (c.playing) c.timer = setInterval(tick, beat);
        }, Math.max(0, beat - STEP_TURN_MS));
      },
      comparePause: () => stopCompare(false),
      compareStep: (dir) => {
        const p = player.current;
        const c = compareRef.current;
        if (!p || !c) return;
        stopCompare(false);
        if (dir > 0 && p.applied < c.endApplied) p.stepForward();
        else if (dir < 0 && p.applied > c.startApplied) p.stepBack();
      },
      compareRestart: () => {
        const p = player.current;
        const c = compareRef.current;
        if (!p || !c) return;
        stopCompare(false);
        p.seekToMove(c.startApplied);
      },
    }));

    return <div ref={host} className={`drag-surface ${className}`} draggable={false} onDragStart={(e) => e.preventDefault()} />;
  }
);
SolveReplay.displayName = "SolveReplay";
