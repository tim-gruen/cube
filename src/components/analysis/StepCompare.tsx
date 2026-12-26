/**
 * StepCompare — the selected step (the cross or an F2L pair) side by side
 * (desktop only): the user's own moves on the solve replay, and the step
 * played the optimal way or with its case's standard algorithm on a second
 * <cube-player> of the same size, from the exact state the step started in,
 * held and masked like the replay's step focus (same hold, same slot turn,
 * same mask). See logic/insights/stepCompare.ts.
 *
 * Laid out as one symmetric grid (COMPARE_GRID), the replay's own box placed
 * in it (COMPARE_REPLAY_CELL) so it never remounts:
 *   1. a header — the step, Optimal | Algorithm, close (back to the solve);
 *   2. each cube's label: "Yours · 7 moves  +2 moves" | "Optimal · 5 moves
 *      ‹ 1/3 ›" (several optimal solutions: a cycler, the most
 *      finger-friendly one marked under its moves);
 *   3. the two cubes, equal;
 *   4. each cube's way through the step (moves done / moves);
 *   5. each cube's moves, the one it is at framed the same way;
 *   6. ONE transport for both: restart, step back, play / pause, step, and
 *      the pace of yours — the same even tempo as the alternative (it is the
 *      move paths that are compared) or your recorded timing. Space and ← / →
 *      drive it too, Home restarts; standing still, each cube has the arrow of
 *      its next move. The replay's own bar and buttons hide meanwhile
 *      (SolveReplay's compare*: held to the step's moves).
 * While the optimal solutions are worked out (the solver worker) the second
 * cube shows the step's start and its label / moves say so — nothing is laid
 * over a cube.
 */

import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Pause, Play, RotateCcw, SkipBack, SkipForward, X } from "lucide-react";
import "@wodzik/cubecore/element";
import type { CubePlayer } from "@wodzik/cubecore/element";
import { type Mask, turnArrow } from "@wodzik/cubecore/core";
import { useCubeLook } from "../../hooks/useCubeLook";
import { useTurnArrows } from "../../hooks/useTurnArrows";
import type { SolveReplayRef } from "../SolveReplay";
import { guardDragSurface, holdDrag } from "../dragGuard";
import type { Quat } from "../../logic/stepFocus";
import { type CompareJob, type StepCompare as StepCompareData, alternativeOf, reachesGoal } from "../../logic/insights/stepCompare";
import { cachedStepCompare, loadStepCompare } from "../../services/stepCompareSolver";

export type CompareMode = "optimal" | "alg";

/** The uniform tempo of both cubes (moves per second). */
export const COMPARE_TPS = 2;

/** The grid the compare lays the replay and itself out on (two equal columns). */
export const COMPARE_GRID = "grid grid-cols-2 gap-x-4 gap-y-1.5";
/** Where the replay's box goes in it: the left cube. */
export const COMPARE_REPLAY_CELL = "col-start-1 row-start-3";
/** The move a cube is at, framed — as in the analysis' move lists. */
export const CURRENT_MOVE = "rounded px-0.5 -mx-0.5 bg-sky-400/20 text-white ring-1 ring-sky-400/70";

/** How the view eases back to the step's on a double click (as the replay's). */
const VIEW_EASE = 0.85;

const pageTheme = () => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

/** The alternatives of a job: the standard algorithm at once, the optimal ones from the worker. */
function useAlternatives(jobKey: string, job: CompareJob): { data: StepCompareData | null; error: boolean; alg: StepCompareData["alg"] } {
  const [, setDone] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (cachedStepCompare(jobKey)) return;
    let cancelled = false;
    loadStepCompare(jobKey, job).then(
      () => !cancelled && setDone((n) => n + 1),
      () => !cancelled && setFailed(jobKey)
    );
    return () => {
      cancelled = true;
    };
  }, [jobKey, job]);
  const alg = useMemo(() => {
    if (!job.stdAlg) return null;
    const a = alternativeOf(job.frame, job.stdAlg);
    return reachesGoal(job, a.physical) ? a : null;
  }, [job]);
  return { data: cachedStepCompare(jobKey) ?? null, error: failed === jobKey, alg };
}

/** Moves in held letters, the one the cube is at framed. */
function AltMoves({ moves, applied }: { moves: readonly string[]; applied: number }) {
  return (
    <>
      {moves.map((m, i) => (
        <span key={i}>
          {i > 0 && " "}
          {i === applied - 1 ? <span className={CURRENT_MOVE}>{m}</span> : m}
        </span>
      ))}
    </>
  );
}

/** A cube's way through the step: a thin bar and "done/moves". */
function StepProgress({ done, total, className }: { done: number; total: number; className: string }) {
  const pct = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="flex-1 h-1 rounded-full bg-white/[0.06] overflow-hidden">
        <div className="h-full rounded-full bg-sky-400/70 transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-9 text-right text-[10px] font-mono tabular-nums text-gray-400">
        {done}/{total}
      </span>
    </div>
  );
}

const ctrlBtn = "p-1.5 rounded-md text-gray-400 hover:text-white hover:bg-white/[0.06] transition-colors";
const smallBtn = "p-0.5 rounded text-gray-400 hover:text-white hover:bg-white/[0.06] transition-colors";
// The segmented controls of the analysis (the scorecard's "vs you | vs sub-X").
const segment = (active: boolean) =>
  `px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-40 disabled:pointer-events-none ${active ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`;
const nameCls = "text-[11px] font-semibold text-gray-100";
const countCls = "text-[11px] text-gray-400 tabular-nums";
const movesCls = "text-[11px] font-mono leading-relaxed text-gray-300 break-words";

interface StepCompareProps {
  job: CompareJob;
  /** Names the solve, cross face and the step's range (the worker result's cache key). */
  jobKey: string;
  mode: CompareMode;
  onMode: (mode: CompareMode) => void;
  /** Back to the whole solve. */
  onClose: () => void;
  /** The step's name ("Cross", "Pair 1"). */
  stepName: string;
  /** The step's raw move range (the replay is held to it). */
  rawStart: number;
  rawEnd: number;
  replay: RefObject<SolveReplayRef | null>;
  /** The step focus' mask and view (the hold, turned for a pair's slot). */
  mask: Mask;
  view: Quat;
  /** The user's side: move count, the replay's way through the step (moves done / shown), the moves (the current one framed). */
  yours: { moves: number; done: number; total: number; text: ReactNode };
}

/** The compare's cells of COMPARE_GRID (a fragment: the replay's box is the grid's other child). */
export function StepCompare({ job, jobKey, mode, onMode, onClose, stepName, rawStart, rawEnd, replay, mask, view, yours }: StepCompareProps) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<CubePlayer | null>(null);
  const { skin } = useCubeLook();
  const { data, error, alg } = useAlternatives(jobKey, job);
  const [pick, setPick] = useState(0);
  const [uniform, setUniform] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [applied, setApplied] = useState(0);
  const done = useRef({ main: true, alt: true });
  const viewRef = useRef(view);
  viewRef.current = view;

  const cross = job.kind === "cross";
  const optimal = data?.optimal ?? [];
  const shown = mode === "alg" ? alg : (optimal[Math.min(pick, optimal.length - 1)] ?? null);
  const shownMoves = useMemo(() => (shown ? shown.held.split(" ").filter(Boolean) : []), [shown]);
  const loading = mode === "optimal" && !data && !error;
  const altName = mode === "alg" ? "Algorithm" : "Optimal";

  // The alternative's cube.
  useEffect(() => {
    const p = document.createElement("cube-player") as CubePlayer;
    p.setAttribute("controls", "none");
    p.setAttribute("tempo", String(COMPARE_TPS));
    p.setAttribute("theme", pageTheme());
    p.style.width = "100%";
    p.style.height = "100%";
    p.style.minWidth = "0";
    p.style.minHeight = "0";
    host.current?.append(p);
    player.current = p;
    // Its drag (the renderer's camera orbit) is ours to keep clean: no native drag, no selection while held.
    const unguard = guardDragSurface(p);
    const hostEl = host.current;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.composedPath()[0] instanceof HTMLCanvasElement)) return;
      e.preventDefault();
      holdDrag();
    };
    // A double click puts the view back to the step's (as on the replay).
    const reset = () => p.renderer?.setOrientation(viewRef.current, VIEW_EASE);
    hostEl?.addEventListener("pointerdown", down, true);
    hostEl?.addEventListener("dblclick", reset);
    const onTime = (e: Event) => setApplied((e as CustomEvent<{ applied: number }>).detail.applied);
    const onEnded = () => {
      done.current.alt = true;
      if (done.current.main) setPlaying(false);
    };
    p.addEventListener("timeupdate", onTime);
    p.addEventListener("ended", onEnded);
    const themeWatch = new MutationObserver(() => p.setAttribute("theme", pageTheme()));
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      themeWatch.disconnect();
      hostEl?.removeEventListener("pointerdown", down, true);
      hostEl?.removeEventListener("dblclick", reset);
      unguard();
      p.removeEventListener("timeupdate", onTime);
      p.removeEventListener("ended", onEnded);
      p.remove();
      player.current = null;
    };
  }, []);

  useEffect(() => {
    if (player.current) player.current.skin = skin;
  }, [skin]);

  // The replay held to the step while this is open.
  useEffect(() => {
    const r = replay.current;
    r?.compareOpen(job.unit, rawStart, rawEnd);
    return () => r?.compareClose();
  }, [replay, job.unit, rawStart, rawEnd]);

  // What the alternative plays: from the step's start, held and masked like the replay. Both cubes back to the start.
  const physical = shown?.physical ?? "";
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.setup = job.state;
    p.alg = physical;
    p.mask = mask;
    p.renderer?.setOrientation(view);
    setApplied(0);
    setPlaying(false);
    done.current = { main: true, alt: true };
    replay.current?.compareRestart();
  }, [job, physical, mask, view, replay]);

  // Standing still: the arrow of the move due (the replay draws its own).
  const { shape } = useTurnArrows();
  useEffect(() => {
    const p = player.current;
    const move = playing ? undefined : p?.moves[applied];
    p?.showTurnArrows(move ? [turnArrow(move)] : null, { shape }, host);
  }, [applied, playing, physical, job, shape]);

  useEffect(() => setPick(0), [jobKey]);

  const pauseBoth = () => {
    replay.current?.comparePause();
    if (player.current?.playing) player.current.pause();
    setPlaying(false);
  };
  const play = () => {
    const p = player.current;
    if (!p) return;
    if (playing) return pauseBoth();
    const hasAlt = p.moves.length > 0;
    done.current = { main: false, alt: !hasAlt };
    setPlaying(true);
    replay.current?.comparePlay(uniform ? COMPARE_TPS : null, () => {
      done.current.main = true;
      if (done.current.alt) setPlaying(false);
    });
    if (hasAlt) {
      if (p.applied >= p.moves.length) p.seek(0);
      p.play();
    }
  };
  const step = (dir: 1 | -1) => {
    pauseBoth();
    replay.current?.compareStep(dir);
    const p = player.current;
    if (!p) return;
    if (dir > 0 && p.applied < p.moves.length) p.stepForward();
    else if (dir < 0 && p.applied > 0) p.stepBack();
  };
  const restart = () => {
    pauseBoth();
    replay.current?.compareRestart();
    player.current?.toStart();
  };
  const setPace = (even: boolean) => {
    pauseBoth();
    setUniform(even);
  };

  // Space and ← / → drive both cubes — captured before either player's own keys see them.
  const keys = useRef({ play, step, restart });
  keys.current = { play, step, restart };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.key === " " || e.key === "k") {
        if (t?.closest?.("button")) return; // a focused button: its own click
        keys.current.play();
      } else if (e.key === "ArrowRight") keys.current.step(1);
      else if (e.key === "ArrowLeft") keys.current.step(-1);
      else if (e.key === "Home") keys.current.restart();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const altCount = shown ? shown.moves : null;
  const diff = altCount !== null ? yours.moves - altCount : null;
  const plural = (n: number) => `${n} ${n === 1 ? "move" : "moves"}`;
  const atEnd = applied >= shownMoves.length && yours.done >= yours.total;

  return (
    <>
      {/* 1. The header. */}
      <div className="col-span-2 row-start-1 flex items-center gap-2 mb-1.5">
        <h3 className="shrink-0 text-[10px] font-semibold uppercase tracking-widest text-gray-400">Compare</h3>
        <span className="truncate text-[11px] font-semibold text-gray-200">{stepName}</span>
        <div className="ml-auto flex items-center gap-0.5 bg-white/[0.04] rounded-lg p-0.5" role="group" aria-label="Compare with">
          <button
            onClick={() => onMode("optimal")}
            aria-pressed={mode === "optimal"}
            className={segment(mode === "optimal")}
            title={`The fewest moves for this ${cross ? "cross" : "pair"} from where it started`}
          >
            Optimal
          </button>
          {!cross && (
            <button
              onClick={() => onMode("alg")}
              aria-pressed={mode === "alg"}
              disabled={!job.stdAlg}
              className={segment(mode === "alg")}
              title={job.stdAlg ? "The case's standard algorithm (with its pre-AUF)" : "No standard algorithm for this case — a piece was stuck in another slot, or the case wasn't recognised"}
            >
              Algorithm
            </button>
          )}
        </div>
        <button onClick={onClose} className={`${ctrlBtn} -mr-1.5`} title="Close the compare — back to the whole solve" aria-label="Close the compare">
          <X size={15} />
        </button>
      </div>

      {/* 2. Labels, the same height on both sides. */}
      <div className="col-start-1 row-start-2 h-6 flex items-center gap-1.5 min-w-0">
        <span className={nameCls}>Yours</span>
        <span className={countCls}>· {plural(yours.moves)}</span>
        {diff !== null && (
          <span
            className="ml-auto text-[11px] font-mono font-semibold tabular-nums text-gray-400"
            style={diff !== 0 ? { color: diff > 0 ? "var(--insight-slow)" : "var(--insight-fast)" } : undefined}
            title={diff === 0 ? `As many moves as the ${altName.toLowerCase()}` : `${plural(Math.abs(diff))} ${diff > 0 ? "more" : "fewer"} than the ${altName.toLowerCase()}`}
          >
            {diff === 0 ? "same count" : `${diff > 0 ? "+" : "−"}${plural(Math.abs(diff))}`}
          </span>
        )}
      </div>
      <div className="col-start-2 row-start-2 h-6 flex items-center gap-1.5 min-w-0">
        <span className={nameCls}>{altName}</span>
        <span className={countCls}>· {altCount !== null ? plural(altCount) : loading ? "working it out" : "—"}</span>
        {loading && <Loader2 size={12} className="animate-spin text-gray-500" />}
        {mode === "optimal" && optimal.length > 1 && (
          <div className="ml-auto flex items-center text-[10px] text-gray-400">
            <button className={smallBtn} onClick={() => setPick((i) => (i + optimal.length - 1) % optimal.length)} title="Previous optimal solution">
              <ChevronLeft size={13} />
            </button>
            <span className="font-mono tabular-nums" title={`${optimal.length} optimal solutions`}>
              {Math.min(pick, optimal.length - 1) + 1}/{optimal.length}
            </span>
            <button className={smallBtn} onClick={() => setPick((i) => (i + 1) % optimal.length)} title="Next optimal solution">
              <ChevronRight size={13} />
            </button>
          </div>
        )}
      </div>

      {/* 3. The alternative's cube (the replay's is the grid's other child). */}
      <div className="col-start-2 row-start-3 w-full aspect-square rounded-xl overflow-hidden bg-gray-950/50 compare-in">
        <div ref={host} className="size-full drag-surface" draggable={false} onDragStart={(e) => e.preventDefault()} />
      </div>

      {/* 4. The way through the step. */}
      <StepProgress className="col-start-1 row-start-4 mt-1" done={yours.done} total={yours.total} />
      <StepProgress className="col-start-2 row-start-4 mt-1" done={shown ? applied : 0} total={shownMoves.length} />

      {/* 5. The moves. */}
      <p className={`col-start-1 row-start-5 ${movesCls}`}>{yours.text}</p>
      <div className="col-start-2 row-start-5">
        {shown ? (
          <p className={movesCls}>
            <AltMoves moves={shownMoves} applied={applied} />
          </p>
        ) : (
          <p className="text-[11px] leading-relaxed text-gray-500">
            {loading ? "Finding the optimal solutions…" : error ? "Couldn't work out the optimal solutions." : "No standard algorithm for this case."}
          </p>
        )}
        {mode === "optimal" && shown?.friendly && optimal.length > 1 && (
          <p className="mt-0.5 text-[10px] font-semibold text-emerald-300" title="Of these optimal solutions, the one with the most R / U and the fewest B / D turns">
            ✓ the most finger-friendly of the {optimal.length}
          </p>
        )}
      </div>

      {/* 6. One transport for both cubes. */}
      <div className="col-span-2 row-start-6 grid grid-cols-[1fr_auto_1fr] items-center gap-2 mt-2 pt-2.5 border-t border-white/[0.06]">
        <span className="text-[10px] text-gray-500" title="Space: play / pause · ← / →: one move, both cubes">
          Space · ← →
        </span>
        <div className="flex items-center gap-1">
          <button className={ctrlBtn} onClick={restart} title="Both cubes back to the step's start">
            <RotateCcw size={14} />
          </button>
          <button className={ctrlBtn} onClick={() => step(-1)} title="One move back, both cubes (←)">
            <SkipBack size={14} />
          </button>
          <button
            data-compare-play
            onClick={play}
            className="p-2 rounded-full bg-white/10 text-white hover:bg-white/[0.16] transition-colors"
            title={playing ? "Pause both (Space)" : atEnd ? "Play the step again on both cubes (Space)" : "Play the step on both cubes (Space)"}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause size={15} /> : <Play size={15} className="translate-x-px" />}
          </button>
          <button className={ctrlBtn} onClick={() => step(1)} title="One move forward, both cubes (→)">
            <SkipForward size={14} />
          </button>
        </div>
        <div className="justify-self-end flex items-center gap-0.5 bg-white/[0.04] rounded-lg p-0.5" role="group" aria-label="Pace of yours">
          <button onClick={() => setPace(true)} aria-pressed={uniform} className={segment(uniform)} title={`Both cubes at ${COMPARE_TPS} moves a second — compare the moves, not the speed`}>
            Even pace
          </button>
          <button onClick={() => setPace(false)} aria-pressed={!uniform} className={segment(!uniform)} title="Yours at your recorded timing, pauses included">
            Your timing
          </button>
        </div>
      </div>
    </>
  );
}
