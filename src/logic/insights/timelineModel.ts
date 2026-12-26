/**
 * The timeline of one solve (spec 4.10): the axis (fixed at
 * AXIS_FACTOR × the usual solve time on the Solve page, fitted to the solve
 * in the modal; one unit folded when the solve runs past it), the blocks
 * (turning solid, waiting hollow where it happened, mistakes hatched), the
 * groups with their tone against the user's usual, the ghost ticks of the
 * usual pace and the numbered pins of the ✗ rows.
 *
 * Pure — the SolveTimeline component only draws this.
 */

import type { SolveRecord } from "../../types/solve";
import { stageGroupLabel } from "../../components/stageGroups";
import { buildBaselines, isSkip, stageTones, type Tone } from "./baselines";
import { contributors } from "./verdict";
export { stageTones, type Tone };
import { aufGaps, categoryOf } from "./facts";
import {
  AXIS_FACTOR,
  BAD_MADS,
  type Baselines,
  DEFAULT_FLOOR_MS,
  GOOD_MADS,
  MIN_SAMPLES,
  type SolveFacts,
  STAGE_FLOOR_MS,
  type TimelineModel,
  TURN_ALLOWANCE_MS,
  type Verdict,
} from "./types";


/** Cumulative group medians, scaled so that the last tick is the median solve time. None without a baseline. */
export function ghostTicks(b: Baselines, groups: readonly string[]): { group: string; ms: number }[] {
  const meds = groups.map((g) => b.groups[g]?.totalMs.median ?? 0);
  const sum = meds.reduce((a, x) => a + x, 0);
  if (b.n < MIN_SAMPLES || sum <= 0) return [];
  let at = 0;
  return groups.map((g, i) => {
    at += meds[i];
    return { group: g, ms: Math.round((at * b.total.median) / sum) };
  });
}

/** The Solve page's axis: AXIS_FACTOR × the usual; past it, one unit is folded (the broken one, else the one most over its usual). */
export function axis(f: SolveFacts, b: Baselines): { maxMs: number; fold: { unit: string; shownMs: number } | null } {
  if (b.n < MIN_SAMPLES) return { maxMs: f.timeMs, fold: null };
  const maxMs = Math.round(AXIS_FACTOR * b.total.median);
  if (f.timeMs <= maxMs) return { maxMs, fold: null };
  const over = (u: SolveFacts["units"][number]) => u.totalMs - (b.units[u.id]?.totalMs.median ?? 0);
  const u = f.units.find((x) => x.broken) ?? [...f.units].sort((x, y) => over(y) - over(x))[0];
  const shownMs = maxMs - (f.timeMs - u.totalMs);
  const least = Math.max(1000, b.units[u.id]?.totalMs.median ?? 0);
  if (shownMs < least) return { maxMs: f.timeMs, fold: null };
  return { maxMs, fold: { unit: u.id, shownMs } };
}

const GROUP_LABEL: Record<string, string> = { cross: "Cross", f2l: "F2L", oll: "OLL", pll: "PLL" };
/** A group's label on the timeline. */
export const timelineGroupLabel = (g: string) => GROUP_LABEL[g] ?? stageGroupLabel(g);

type Block = TimelineModel["blocks"][number];

/** The timeline with no judgement: stage colours and times only. */
export function plainTimeline(m: TimelineModel): TimelineModel {
  return {
    ...m,
    pins: [],
    ghost: [],
    blocks: m.blocks.map(({ itemId: _, ...b }) => b),
    groups: m.groups.map(({ itemId: _, ...g }) => ({ ...g, tone: g.tone === "broken" ? g.tone : "neutral", showDelta: false })),
  };
}

/**
 * The timeline. `scale`: "usual" (Solve page — the axis is AXIS_FACTOR × the
 * usual solve time, so a bar's length means the same from one solve to the
 * next) or "fit" (modal — the axis is the solve). `baselines` null: no
 * comparison (a shared solve). `verdict` names the blocks and pins of its ✗ rows.
 */
export function buildTimeline(
  record: Pick<SolveRecord, "method" | "moves" | "timeMs">,
  facts: SolveFacts,
  baselines: Baselines | null,
  verdict: Verdict | null,
  scale: "usual" | "fit"
): TimelineModel {
  const b = baselines ?? buildBaselines(facts.population, []);
  const t = record.moves.map((m) => m.relativeMs);
  const gapStart = (i: number) => (i === 0 ? 0 : t[i - 1]);
  const usual = b.n >= MIN_SAMPLES ? b.total.median : 0;
  const ax = scale === "usual" ? axis(facts, b) : { maxMs: Math.max(facts.timeMs, usual), fold: null };
  const pb = verdict?.state === "pb";
  const maxMs = Math.max(1, ax.maxMs);

  // The fold: the unit's span compressed linearly.
  const foldUnit = ax.fold ? facts.units.find((u) => u.id === ax.fold!.unit) : undefined;
  const fold = ax.fold && foldUnit && foldUnit.startMove !== null ? { unit: foldUnit.id, realMs: foldUnit.totalMs, shownMs: ax.fold.shownMs } : null;
  const foldFrom = fold && foldUnit ? gapStart(foldUnit.startMove!) : 0;
  const foldTo = fold ? foldFrom + fold.realMs : 0;
  const shown = (ms: number) => {
    if (!fold || ms <= foldFrom) return ms;
    if (ms >= foldTo) return ms - fold.realMs + fold.shownMs;
    return foldFrom + ((ms - foldFrom) * fold.shownMs) / fold.realMs;
  };
  const x = (ms: number) => Math.min(1, Math.max(0, shown(ms) / maxMs));

  // Which gaps a mistake owns: "all" or only the turning part, and which mistake.
  const mark: ("all" | "turn" | undefined)[] = [];
  const owner: (string | undefined)[] = [];
  const mistakeId = (m: SolveFacts["mistakes"][number]) =>
    m.kind === "broken"
      ? `mistake:broken:${m.unit}`
      : m.kind === "alg"
        ? `mistake:alg:${m.unit}`
        : m.kind === "misslot" || m.kind === "twisted" || m.kind === "pairBroken"
          ? "mistake:pair"
          : `mistake:${m.kind}`;
  for (const m of facts.mistakes)
    if (m.kind !== "undo")
      for (let i = m.fromMove + 1; i <= m.toMove; i++) {
        mark[i] = "all";
        owner[i] = mistakeId(m);
      }
  // an undo: every gap after its first move, as the facts count it (review A5); the first move's turn
  for (const m of facts.mistakes)
    if (m.kind === "undo") {
      for (let i = m.fromMove + 1; i <= m.toMove; i++) {
        mark[i] = "all";
        owner[i] = mistakeId(m);
      }
      if (!mark[m.fromMove]) {
        mark[m.fromMove] = "turn";
        owner[m.fromMove] = mistakeId(m);
      }
    }

  // The ✗ rows shown: blocks they name (none on a PB — no orange).
  const shownBad = new Set(pb ? [] : (verdict?.bad ?? []).map((x) => x.id));
  const auf = aufGaps(facts.units);
  const aufItem = (u: SolveFacts["units"][number], i: number) =>
    u.id === "oll" ? "auf:oll" : u.auf && u.auf.post && i > u.endMove! - u.auf.post.turns ? "auf:end" : "auf:pll";
  const method = record.method;
  const blocks: Block[] = [];
  const push = (blk: Omit<Block, "x0" | "x1">) => {
    if (blk.toMs <= blk.fromMs) return;
    const last = blocks[blocks.length - 1];
    if (last && last.unit === blk.unit && last.kind === blk.kind && last.itemId === blk.itemId && last.sub === blk.sub && last.toMs === blk.fromMs) {
      last.toMs = blk.toMs;
      last.x1 = x(blk.toMs);
      return;
    }
    blocks.push({ ...blk, x0: x(blk.fromMs), x1: x(blk.toMs) });
  };
  for (const u of facts.units) {
    if (u.startMove === null) continue;
    for (let i = u.startMove; i <= u.endMove!; i++) {
      const from = gapStart(i);
      const to = t[i];
      const waitTo = Math.max(from, to - TURN_ALLOWANCE_MS);
      const base = { unit: u.id, group: u.group };
      const own = owner[i] && shownBad.has(owner[i]!) ? { itemId: owner[i] } : {};
      if (mark[i] === "all") {
        push({ ...base, kind: "mistake", fromMs: from, toMs: to, ...own });
        continue;
      }
      if (auf.has(i)) {
        const id = aufItem(u, i);
        push({ ...base, kind: "wait", sub: "auf", fromMs: from, toMs: waitTo, ...(shownBad.has(id) ? { itemId: id } : {}) });
      } else {
        const cat = categoryOf(method, u, i === u.startMove);
        push({ ...base, kind: "wait", fromMs: from, toMs: waitTo, ...(shownBad.has(cat) ? { itemId: cat } : {}) });
      }
      if (mark[i] === "turn") push({ ...base, kind: "mistake", fromMs: waitTo, toMs: to, ...own });
      else push({ ...base, kind: "turn", fromMs: waitTo, toMs: to });
    }
  }

  const tones = new Map(stageTones(facts, b).map((s) => [s.group, s]));
  // A "normal" verdict names the groups that moved the solve most: their deltas are drawn, in gray.
  const named = new Set<string>();
  if (verdict?.state === "normal" && b.n >= MIN_SAMPLES && verdict.deltaMs !== null && Math.abs(verdict.deltaMs) >= 500 && !verdict.headline.startsWith("A normal"))
    for (const c of contributors(facts, b, verdict.deltaMs < 0 ? -1 : 1)) named.add(c.group);
  const groups: TimelineModel["groups"] = [];
  for (const [g, s] of tones) {
    const us = facts.units.filter((u) => u.group === g && u.startMove !== null);
    if (!us.length) continue;
    const from = gapStart(us[0].startMove!);
    const to = t[us[us.length - 1].endMove!];
    // A PB: a slow group is drawn neutral, its delta in gray.
    const tone = pb && s.tone === "slow" ? "neutral" : s.tone;
    const showDelta = s.deltaMs !== null && (s.tone === "fast" || s.tone === "slow" || named.has(g));
    const skip = facts.units.some((u) => u.group === g && isSkip(u));
    groups.push({
      id: g,
      label: timelineGroupLabel(g),
      x0: x(from),
      x1: x(to),
      totalMs: s.totalMs,
      deltaMs: s.deltaMs,
      tone,
      showDelta,
      ...(shownBad.has(`stage:${g}`) ? { itemId: `stage:${g}` } : {}),
      ...(skip ? { skip: true as const } : {}),
    });
  }

  const groupIds = [...new Set(facts.units.map((u) => u.group))];
  const ghost = ghostTicks(b, groupIds).map((g) => ({ ...g, x: x(g.ms) }));

  const pins: TimelineModel["pins"] = [];
  if (!pb)
    (verdict?.bad ?? []).forEach((item, i) => {
      if (item.replay) pins.push({ n: i + 1, itemId: item.id, x: x(item.replay.fromMs) });
    });

  return { maxMs, fold, usualMs: b.n >= MIN_SAMPLES ? b.total.median : null, blocks, groups, ghost, pins };
}
