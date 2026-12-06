/**
 * SolveTimeline — one solve on a time axis, as the insight engine laid it
 * out (logic/insights/timelineModel.ts).
 *
 * Encoding (user feedback 2 and 3; UX review S2, S3):
 * - Fill: the stage's own colour (stageGroups.ts — cross violet, F2L indigo,
 *   OLL sky, PLL teal; the units of a group alternate its two shades).
 *   Turning is the solid colour, waiting a light tint of it (an AUF's wait
 *   with a dashed top edge), a mistake orange hatching.
 * - Slower / faster than usual: a bar under the group in `--insight-slow` /
 *   `--insight-fast` (lime, a colour no stage uses), and the label above:
 *   the stage's time, then the difference — "1.84 ▲+0.57". Neutral groups
 *   show their time; a "normal" verdict's contributors and a PB's slow
 *   groups show the difference in gray.
 * - Numbered pins for the ✗ rows; your usual pace as 1 px lines through the
 *   bar at each group's usual end.
 *
 * "strip" on the Solve page (under the verdict), "full" in the analysis
 * (taller, a seconds axis and a legend). Tap, not hover: a tap on a pin picks
 * its item, on a block or a label its unit (the nearest one, so narrow blocks
 * are easy to hit). No stopPropagation — on the Solve page the click bubbles
 * on to the button that opens the analysis.
 *
 * Scrubbing (the modal: `turns` and `onSeek`; logic/turnSnap.ts): a click or
 * drag on the bar lands on the nearest turn — right after a move, never in a
 * pause — and the playhead line jumps there; hovering marks that turn with
 * its move; ←/→ step one move, Home / End. Pins (and the labels row) still
 * pick their item / unit.
 */

import { type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject, memo, useEffect, useRef, useState } from "react";
import type { FocusTarget, TimelineModel } from "../logic/insights/types";
import { type TurnStop, nearestTurn, stepTurn } from "../logic/turnSnap";
import { sec, signed } from "../logic/insights/verdict";
import { stageGroupShades } from "./stageGroups";
import { holdDrag } from "./dragGuard";

interface SolveTimelineProps {
  model: TimelineModel;
  /** strip: Solve page; full: analysis modal (taller, seconds axis, legend). */
  variant: "strip" | "full";
  /** Outlines that item's blocks and pin. */
  selectedItemId?: string | null;
  onPick?: (target: FocusTarget) => void;
  /** Where a scrub may land (turnSnap.turnStops); with onSeek, the bar scrubs the replay. */
  turns?: readonly TurnStop[];
  /** The turn the replay shows now (raw ms), for the playhead line; null: none yet. */
  playheadMs?: number | null;
  /** A scrub landed on a turn (raw ms); `unit`: the block there; `done`: the pointer was let go (or a key). */
  onSeek?: (ms: number, unit: string | null, done: boolean) => void;
}

type Group = TimelineModel["groups"][number];
type Block = TimelineModel["blocks"][number];

const FAST = "var(--insight-fast)";
const SLOW = "var(--insight-slow)";
const MUTED = "var(--color-gray-400)";
const HATCH = `repeating-linear-gradient(135deg, ${SLOW} 0 3px, transparent 3px 6px)`;
/** Pins closer than this (px) to the previous one are raised. */
const PIN_CROWD_PX = 18;
/** Tap: a pin within this many px of the tap takes it. */
const PIN_HIT_PX = 12;
/** 11 px monospace: about this wide per character. */
const CHAR_PX = 6.7;
const LABEL_GAP_PX = 6;
const ROW_PX = 15;

const pct = (x: number) => `${(x * 100).toFixed(3)}%`;
const tint = (colour: string, share: number) => `color-mix(in srgb, ${colour} ${share}%, transparent)`;
const toneColour = (tone: Group["tone"]) => (tone === "fast" ? FAST : tone === "slow" || tone === "broken" ? SLOW : MUTED);

function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** The label above a group: its time and, when it is told, the difference. */
interface Label {
  g: Group;
  /** The stage's time ("✕ 16.82" broken, "skip"). */
  time: string | null;
  /** The difference; on a narrow group only its arrow (the time comes first — user feedback 3). */
  delta: string | null;
  /** Time and full difference, for the tooltip. */
  full: string;
  told: boolean;
  colour: string;
  /** Row 0, or 1 when it would overlap the one before. */
  row: number;
  left: number;
  widthPx: number;
}

/** Labels placed left to right: a neutral one gives way when crowded, a told one is raised a row (UX S3). */
export function labelsOf(groups: readonly Group[], width: number): Label[] {
  const out: Label[] = [];
  const ends = [-Infinity, -Infinity];
  for (const g of groups) {
    const told = g.tone !== "neutral" || g.showDelta;
    const time = g.skip ? "skip" : g.tone === "broken" ? `✕ ${sec(g.totalMs)}` : sec(g.totalMs);
    const fullDelta = told && g.tone !== "broken" && !g.skip && g.deltaMs !== null ? `${g.deltaMs > 0 ? "▲" : "▼"}${signed(g.deltaMs)}` : null;
    const gw = (g.x1 - g.x0) * width;
    const full = [time, fullDelta].filter(Boolean).join(" ");
    // narrow: the time stays, the difference shrinks to its arrow (the tooltip and the scorecard have it)
    const delta = fullDelta && full.length * CHAR_PX > gw + 40 ? fullDelta.slice(0, 1) : fullDelta;
    const text = [time, delta].filter(Boolean).join(" ");
    const widthPx = text.length * CHAR_PX;
    if (!told && widthPx > gw + 8) continue; // a neutral time that does not fit its group
    const centre = ((g.x0 + g.x1) / 2) * width;
    const left = Math.min(Math.max(centre - widthPx / 2, 0), Math.max(0, width - widthPx));
    let row = left >= ends[0] + LABEL_GAP_PX ? 0 : left >= ends[1] + LABEL_GAP_PX ? 1 : -1;
    if (row < 0) {
      if (!told) continue;
      const prev = out[out.length - 1];
      if (prev && !prev.told) {
        out.pop();
        ends[prev.row] = out.filter((l) => l.row === prev.row).reduce((a, l) => Math.max(a, l.left + l.widthPx), -Infinity);
        row = left >= ends[0] + LABEL_GAP_PX ? 0 : 1;
      } else row = 1;
    }
    ends[row] = left + widthPx;
    out.push({ g, time, delta, full, told, colour: g.tone === "neutral" ? MUTED : toneColour(g.tone), row, left, widthPx });
  }
  return out;
}

function GroupLabel({ l, width }: { l: Label; width: number }) {
  const style: CSSProperties = { left: width > 0 ? `${l.left}px` : pct(l.g.x0), top: l.row * ROW_PX };
  const timeColour = l.g.tone === "broken" ? SLOW : l.told ? undefined : MUTED;
  return (
    <span className="absolute text-[11px] leading-[15px] font-mono tabular-nums whitespace-nowrap" style={style} title={l.full}>
      {l.time && (
        <span className={l.told && l.g.tone !== "broken" ? "text-gray-300" : "font-semibold"} style={timeColour ? { color: timeColour } : undefined}>
          {l.time}
        </span>
      )}
      {l.delta && (
        <span className="font-semibold" style={{ color: l.colour }}>
          {l.time ? " " : ""}
          {l.delta}
        </span>
      )}
    </span>
  );
}

function blockStyle(b: Block, colour: string, selected: boolean): CSSProperties {
  const base: CSSProperties = { left: pct(b.x0), width: `max(2px, ${pct(b.x1 - b.x0)})` };
  const ring = selected ? ["inset 0 0 0 2px var(--color-white)"] : [];
  if (b.kind === "mistake") return { ...base, background: `${HATCH}, ${tint(colour, 30)}`, boxShadow: ring.join(", ") || undefined };
  if (b.kind === "turn") return { ...base, background: colour, boxShadow: ring.join(", ") || undefined };
  const shadow = b.itemId ? [`inset 0 0 0 1.5px ${SLOW}`, ...ring] : ring;
  return {
    ...base,
    background: tint(colour, b.sub === "auf" ? 45 : 30),
    ...(b.sub === "auf" ? { borderTop: `2px dashed ${colour}` } : {}),
    boxShadow: shadow.join(", ") || undefined,
  };
}

/** The legend under the modal's timeline (UX S2). */
function Legend() {
  const swatch = "inline-block w-3 h-2.5 rounded-[2px] align-[-1px] mr-1";
  const c = "#6366f1";
  const line = "inline-block w-3 h-[3px] rounded-full mr-1 align-[2px]";
  return (
    <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-400">
      <span>
        <span className={swatch} style={{ background: c }} />
        turning
      </span>
      <span>
        <span className={swatch} style={{ background: tint(c, 30) }} />
        waiting
      </span>
      <span>
        <span className={swatch} style={{ background: `${HATCH}, ${tint(c, 30)}` }} />
        mistake
      </span>
      <span>
        <span className="inline-block w-px h-2.5 bg-current mr-1 align-[-1px] opacity-70" />
        your usual
      </span>
      <span>
        <span className={line} style={{ background: SLOW }} />
        slower than usual
      </span>
      <span>
        <span className={line} style={{ background: FAST }} />
        faster
      </span>
    </p>
  );
}

/** Memoised (review A1): its props are memoised by both callers, so a parent's re-render with nothing new passes it by. */
export const SolveTimeline = memo(function SolveTimeline({ model, variant, selectedItemId = null, onPick, turns, playheadMs = null, onSeek }: SolveTimelineProps) {
  const [barRef, width] = useWidth<HTMLDivElement>();
  // Scrubbing: only on a linear axis (no fold) — the modal's.
  const scrub = !!onSeek && !!turns?.length && !model.fold;
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const lastSeek = useRef<number | null>(null);
  /** The drag in progress (a ref: pointerup and lostpointercapture can come before a re-render). */
  const drag = useRef<{ pointerId: number; release: () => void } | null>(null);
  const turnTimes = turns?.map((t) => t.ms) ?? [];
  const xOfMs = (ms: number) => Math.min(1, Math.max(0, ms / model.maxMs));
  const unitAt = (ms: number) => {
    const x = xOfMs(ms);
    return model.blocks.find((b) => x >= b.x0 && x <= b.x1)?.unit ?? model.blocks.filter((b) => b.x0 <= x).at(-1)?.unit ?? null;
  };
  const turnAtX = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return -1;
    const ms = (Math.min(Math.max(clientX - rect.left, 0), rect.width) / rect.width) * model.maxMs;
    return nearestTurn(ms, turnTimes);
  };
  const seekTurn = (k: number, done: boolean) => {
    const t = turns?.[k];
    if (!t || !onSeek) return;
    if (!done && lastSeek.current === t.ms) return;
    lastSeek.current = t.ms;
    onSeek(t.ms, unitAt(t.ms), done);
  };
  function barDown(e: PointerEvent<HTMLDivElement>) {
    if (!scrub || e.button !== 0) return;
    // no text selection / native drag from the press (the click, for the rows above, still fires)
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    drag.current?.release();
    drag.current = { pointerId: e.pointerId, release: holdDrag() };
    setDragging(true);
    setHover(null);
    lastSeek.current = null;
    seekTurn(turnAtX(e.clientX), false);
  }
  function barMove(e: PointerEvent<HTMLDivElement>) {
    if (!scrub) return;
    const k = turnAtX(e.clientX);
    if (drag.current) seekTurn(k, false);
    else if (e.pointerType === "mouse") setHover(k >= 0 ? k : null);
  }
  function barUp(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    d.release();
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(false);
    seekTurn(turnAtX(e.clientX), true);
  }
  /** Capture lost without a pointerup: the drag ends where it last landed. */
  function barLost(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    d.release();
    setDragging(false);
    const k = lastSeek.current === null ? -1 : turnTimes.indexOf(lastSeek.current);
    if (k >= 0) seekTurn(k, true);
  }
  function barKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!scrub || !turns) return;
    const at = playheadMs ?? lastSeek.current ?? 0;
    const k =
      e.key === "ArrowRight" ? stepTurn(at, turnTimes, 1) : e.key === "ArrowLeft" ? stepTurn(at, turnTimes, -1) : e.key === "Home" ? 0 : e.key === "End" ? turns.length - 1 : null;
    if (k === null) return;
    e.preventDefault();
    if (k >= 0) seekTurn(k, true);
  }
  useEffect(() => () => drag.current?.release(), []);
  const hovered = hover !== null && !dragging ? turns?.[hover] : undefined;
  const full = variant === "full";
  const separator = full ? "bg-gray-900" : "bg-gray-950";

  // Stage colours: each group's shades, alternating over its units.
  const colourOf = new Map<string, string>();
  for (const g of model.groups) {
    const [base, alt] = stageGroupShades(g.label);
    const units = [...new Set(model.blocks.filter((b) => b.group === g.id).map((b) => b.unit))];
    units.forEach((u, i) => colourOf.set(u, i % 2 === 0 ? base : alt));
  }

  // Unit boundaries (a 1 px gap in the page background) and the fold's break mark.
  const unitEdges: number[] = [];
  for (let i = 1; i < model.blocks.length; i++) if (model.blocks[i].unit !== model.blocks[i - 1].unit) unitEdges.push(model.blocks[i].x0);
  const foldBlocks = model.fold ? model.blocks.filter((b) => b.unit === model.fold!.unit) : [];
  const foldAt = foldBlocks.length ? (foldBlocks[0].x0 + foldBlocks[foldBlocks.length - 1].x1) / 2 : null;

  // Pins, left to right: raised when crowding the previous one (N2).
  let lastPx = -Infinity;
  let lastRaised = false;
  const pins = [...model.pins]
    .sort((a, b) => a.x - b.x)
    .map((p) => {
      const px = p.x * width;
      const raised = Math.abs(px - lastPx) < PIN_CROWD_PX && !lastRaised;
      lastRaised = raised;
      lastPx = px;
      return { ...p, raised };
    });

  const labels = labelsOf(model.groups, width);
  const labelRows = labels.some((l) => l.row === 1) ? 2 : 1;
  const ghostLast = model.ghost[model.ghost.length - 1];
  const ticks: number[] = [];
  if (full) for (let s = 0; s * 1000 <= model.maxMs; s += 3) ticks.push(s);

  function handleClick(e: MouseEvent<HTMLDivElement>) {
    if (!onPick || !barRef.current) return;
    // the bar scrubs (its pointer handlers); the rows above it still pick
    if (scrub && barRef.current.parentElement?.contains(e.target as Node)) return;
    const rect = barRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const px = e.clientX - rect.left;
    const x = px / rect.width;
    const pin = model.pins
      .map((p) => ({ p, d: Math.abs(p.x * rect.width - px) }))
      .filter((c) => c.d <= PIN_HIT_PX)
      .sort((a, b) => a.d - b.d)[0];
    if (pin) return onPick({ itemId: pin.p.itemId });
    const block = model.blocks
      .map((b) => ({ b, d: x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0 }))
      .sort((a, b) => a.d - b.d)[0]?.b;
    if (block) onPick(block.kind === "wait" && block.itemId ? { itemId: block.itemId, unit: block.unit } : { unit: block.unit });
  }

  return (
    <div className={`w-full select-none ${onPick ? "cursor-pointer" : ""}`} onClick={handleClick}>
      <div className="relative" style={{ height: labelRows * ROW_PX + 2 }}>
        {labels.map((l) => (
          <GroupLabel key={l.g.id} l={l} width={width} />
        ))}
      </div>
      {pins.length > 0 && (
        <div className="relative h-4 mb-0.5">
          {pins.map((p) => (
            <span
              key={p.itemId}
              className="absolute top-0 size-4 rounded-full grid place-items-center text-[10px] font-bold text-gray-950 font-mono"
              style={{
                left: pct(p.x),
                transform: `translate(-50%, ${p.raised ? -10 : 0}px)`,
                background: SLOW,
                boxShadow: p.itemId === selectedItemId ? "0 0 0 2px var(--color-white)" : undefined,
              }}
            >
              {p.n}
            </span>
          ))}
        </div>
      )}
      <div
        className={`relative ${scrub ? "drag-surface scrub-surface cursor-ew-resize touch-none outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded" : ""}`}
        {...(scrub && {
          draggable: false,
          onDragStart: (e: DragEvent<HTMLDivElement>) => e.preventDefault(),
          tabIndex: 0,
          role: "slider",
          "aria-label": "Replay position — snaps to turns (← → one move)",
          "aria-valuemin": 0,
          "aria-valuemax": Math.round(model.maxMs),
          "aria-valuenow": Math.round(playheadMs ?? 0),
          onPointerDown: barDown,
          onPointerMove: barMove,
          onPointerUp: barUp,
          onPointerCancel: barUp,
          // capture lost without a pointerup (the element re-mounted, the window lost focus): the drag ends there
          onLostPointerCapture: barLost,
          onPointerLeave: () => setHover(null),
          onKeyDown: barKey,
        })}
      >
      <div ref={barRef} className={`relative ${full ? "h-5" : "h-[14px]"} rounded bg-white/[0.06] overflow-hidden`}>
        {model.blocks.map((b, i) => (
          <div key={i} className="absolute inset-y-0" style={blockStyle(b, colourOf.get(b.unit) ?? "#6b7280", !!selectedItemId && b.itemId === selectedItemId)} />
        ))}
        {unitEdges.map((x, i) => (
          <div key={`e${i}`} className={`absolute inset-y-0 w-px ${separator}`} style={{ left: pct(x) }} />
        ))}
        {model.ghost.map((g) => (
          <div key={`g${g.group}`} className="absolute inset-y-0 w-px bg-gray-100 opacity-40 pointer-events-none" style={{ left: pct(g.x) }} />
        ))}
        {foldAt !== null && (
          <div className="absolute inset-y-0 w-2.5 flex justify-center gap-[3px]" style={{ left: pct(foldAt), transform: "translateX(-50%)" }} title={`Folded: ${sec(model.fold!.realMs)} s`}>
            <span className={`w-[3px] h-[140%] -mt-[10%] rotate-[20deg] ${separator}`} />
            <span className={`w-[3px] h-[140%] -mt-[10%] rotate-[20deg] ${separator}`} />
          </div>
        )}
      </div>
      {scrub && playheadMs !== null && (
        <div
          className="absolute -inset-y-[3px] w-[3px] -ml-[1.5px] rounded-full bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)] pointer-events-none transition-[left] duration-100 ease-out"
          style={{ left: pct(xOfMs(playheadMs)) }}
        />
      )}
      {hovered && (
        <div className="absolute -inset-y-[3px] w-px bg-white/70 pointer-events-none" style={{ left: pct(xOfMs(hovered.ms)) }}>
          <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-0.5 px-1 rounded bg-gray-800 border border-white/10 text-[10px] leading-[14px] font-mono font-semibold text-gray-100 whitespace-nowrap">
            {hovered.label || "start"}
          </span>
        </div>
      )}
      </div>
      {/* slower / faster: a bar under the group */}
      <div className="relative h-[3px] mt-[2px]">
        {model.groups
          .filter((g) => g.tone !== "neutral")
          .map((g) => (
            <div key={g.id} className="absolute inset-y-0 rounded-full" style={{ left: pct(g.x0), width: `max(3px, ${pct(g.x1 - g.x0)})`, background: toneColour(g.tone) }} />
          ))}
      </div>
      <div className="relative h-3.5 mt-0.5">
        {model.groups.map((g) => {
          const w = (g.x1 - g.x0) * width;
          const textPx = g.label.length * 7 + 4;
          if (width > 0 && w < textPx * 0.6) return null;
          const centre = ((g.x0 + g.x1) / 2) * width;
          const left = width > 0 ? Math.min(Math.max(centre - textPx / 2, 0), width - textPx) : 0;
          return (
            <span key={g.id} className="absolute top-0 text-[10px] leading-[14px] font-semibold uppercase tracking-wider text-gray-400 whitespace-nowrap" style={{ left: `${left}px` }}>
              {g.label}
            </span>
          );
        })}
      </div>
      {(ghostLast || (foldAt !== null && model.fold)) && (
        <div className="relative h-3.5">
          {ghostLast && (
            <span
              className="absolute top-0 text-[10px] leading-[14px] text-gray-400 font-mono tabular-nums whitespace-nowrap"
              style={ghostLast.x > 0.8 ? { right: `calc(${pct(1 - ghostLast.x)} - 1px)` } : { left: `calc(${pct(ghostLast.x)} - 1px)` }}
            >
              {ghostLast.x > 0.8 ? `your usual ${sec(ghostLast.ms)} ┆` : `┆ your usual ${sec(ghostLast.ms)}`}
            </span>
          )}
          {foldAt !== null && model.fold && (!ghostLast || Math.abs(ghostLast.x - foldAt) > 0.25) && (
            <span className="absolute top-0 text-[10px] leading-[14px] text-gray-400 font-mono tabular-nums whitespace-nowrap" style={{ left: pct(foldAt), transform: "translateX(-50%)" }}>
              ≈ {sec(model.fold.realMs)} s
            </span>
          )}
        </div>
      )}
      {full && (
        <div className="relative h-4 mt-1 border-t border-white/10">
          {ticks.map((s) => (
            <span key={s} className="absolute top-0 flex flex-col items-center" style={{ left: pct((s * 1000) / model.maxMs), transform: "translateX(-50%)" }}>
              <span className="w-px h-1 bg-gray-600" />
              <span className="text-[10px] leading-3 text-gray-400 font-mono tabular-nums">{s}</span>
            </span>
          ))}
        </div>
      )}
      {full && <Legend />}
    </div>
  );
});
