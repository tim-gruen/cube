/**
 * WhatToTrain — the Stats page's "What to train": stage trends and the
 * biggest levers (insights/trends) over your last TREND_WINDOW solves
 * against the BASELINE_WINDOW before them.
 *
 *   Stages   each stage's median now, and how far it moved from your usual;
 *   Levers   the parts of the solve ranked by the seconds a solve they would
 *            give back — at your own best quarter, or (switch) at the sub-X
 *            targets (levels.ts). The top three as cards with their trend
 *            (the rolling median, one point a solve, against your usual and
 *            your best quarter), a tip and a Train button; the rest as rows.
 *
 * Train opens the trainer / drill of a lever (services/trendDrill) on the
 * window solve it was worst in. Lime / orange as everywhere in the
 * insights, never the only signal (▼ / ▲ with them).
 */

import { useMemo, useState } from "react";
import { BarChart3, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { type Lever, type LeverId, type RankBy, type StageTrend, TREND_WINDOW } from "../logic/insights/trends";
import { BASELINE_WINDOW } from "../logic/insights/types";
import { sec, signed } from "../logic/insights/verdict";
import { useTrends } from "../hooks/useTrends";
import { resolveLeverDrill } from "../services/trendDrill";
import { getSolves } from "../services/solveStore";
import { openTab } from "../services/tabNav";
import { stageGroupShades } from "./stageGroups";

const GROUP_LABEL: Record<LeverId, string> = {
  cross: "Cross",
  f2l_between: "F2L",
  f2l_inside: "F2L",
  f2l_turn: "F2L",
  rotation: "F2L",
  oll_recog: "OLL",
  oll_exec: "OLL",
  pll_recog: "PLL",
  pll_exec: "PLL",
  auf: "AUF",
  mistakes: "Mistakes",
};
const STAGE_LABEL: Record<StageTrend["group"], string> = { cross: "Cross", f2l: "F2L", oll: "OLL", pll: "PLL", solve: "Solve" };

const colourOf = (l: Lever) => stageGroupShades(GROUP_LABEL[l.id])[0];
const gainOf = (l: Lever, by: RankBy) => (by === "own" ? l.gainOwnMs : l.gainTargetMs);
const deltaColour = (d: number | null, trend: Lever["trend"] | "steady" = "steady") =>
  d === null || trend === "steady" ? undefined : trend === "worse" ? "var(--insight-slow)" : "var(--insight-fast)";

/** The rolling figure as a line, your usual dashed, your best quarter (or the sub-X target: `target`) dotted. */
export function Sparkline({ lever, height = 44, target = false, className = "" }: { lever: Lever; height?: number; target?: boolean; className?: string }) {
  const refMs = target && lever.targetMs !== null ? lever.targetMs : lever.bestQuarterMs;
  const W = 200;
  const H = height;
  const pad = 3;
  const vals = [...lever.spark, refMs, ...(lever.baseMs === null ? [] : [lever.baseMs])];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = Math.max(hi - lo, 50);
  const y = (v: number) => pad + (H - 2 * pad) * (1 - (v - lo) / span);
  const n = lever.spark.length;
  const x = (i: number) => (n <= 1 ? W : pad + ((W - 2 * pad) * i) / (n - 1));
  const path = lever.spark.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = lever.spark[n - 1];
  const colour = colourOf(lever);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`w-full block ${className}`} style={{ height: H }} aria-hidden>
      <line x1={0} x2={W} y1={y(refMs)} y2={y(refMs)} stroke="var(--insight-fast)" strokeWidth={1} strokeDasharray="1 3" vectorEffect="non-scaling-stroke" opacity={0.9} />
      {lever.baseMs !== null && (
        <line x1={0} x2={W} y1={y(lever.baseMs)} y2={y(lever.baseMs)} stroke="currentColor" className="text-gray-500" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      )}
      <path d={path} fill="none" stroke={colour} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {n > 0 && <circle cx={x(n - 1) - 1} cy={y(last)} r={2.5} fill={colour} />}
    </svg>
  );
}

function TrendText({ lever }: { lever: Lever }) {
  if (lever.trend === null) return <span className="text-gray-500">no baseline yet</span>;
  const Icon = lever.trend === "worse" ? TrendingUp : lever.trend === "better" ? TrendingDown : Minus;
  // mistakes, rotations: their time, not their speed
  const amount = lever.id === "mistakes" || lever.id === "rotation";
  const word = lever.trend === "worse" ? (amount ? "more" : "slower") : lever.trend === "better" ? (amount ? "less" : "faster") : "steady";
  return (
    <span className="inline-flex items-center gap-1" style={{ color: deltaColour(lever.deltaMs, lever.trend) }}>
      <Icon size={12} className={lever.trend === "steady" ? "text-gray-500" : undefined} />
      <span className={lever.trend === "steady" ? "text-gray-400" : undefined}>
        {word}
        {lever.trend !== "steady" && ` ${signed(lever.deltaMs!)} s`}
      </span>
    </span>
  );
}

function TrainButton({ lever, compact = false }: { lever: Lever; compact?: boolean }) {
  const drill = useMemo(() => resolveLeverDrill(lever, getSolves()), [lever]);
  if (!drill) return compact ? <span /> : null;
  return compact ? (
    <button onClick={drill.run} disabled={drill.disabled} className="text-[11px] font-semibold rounded-md px-1.5 py-0.5 text-gray-400 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap" title={drill.label}>
      Train →
    </button>
  ) : (
    <button onClick={drill.run} disabled={drill.disabled} className="btn-secondary self-start">
      {drill.label}
    </button>
  );
}

function LeverCard({ lever, rank, by, level }: { lever: Lever; rank: number; by: RankBy; level: number }) {
  const gain = gainOf(lever, by);
  const other = by === "own" ? lever.gainTargetMs : lever.gainOwnMs;
  return (
    <div className="rounded-xl border border-white/10 p-3 flex flex-col gap-2 min-w-0" style={rank === 1 ? { borderColor: "color-mix(in srgb, var(--insight-slow) 45%, transparent)" } : undefined}>
      <div className="flex items-center gap-2">
        <span className="size-5 shrink-0 rounded-full grid place-items-center text-[11px] font-bold font-mono text-gray-950" style={{ background: rank === 1 ? "var(--insight-slow)" : "var(--color-gray-400)" }}>
          {rank}
        </span>
        <span className="size-2 shrink-0 rounded-full" style={{ background: colourOf(lever) }} />
        <span className="text-sm font-semibold text-white truncate">{lever.title}</span>
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-2xl font-semibold font-mono tabular-nums text-white">{gain === null ? "—" : sec(gain)}</span>
        <span className="text-xs text-gray-400">s a solve</span>
        <span className="ml-auto text-[11px] text-gray-500 tabular-nums font-mono" title={by === "own" ? `At the sub-${level} target` : "At your own best quarter"}>
          {by === "own" ? `sub-${level}` : "your best"} {other === null ? "—" : `${sec(other)} s`}
        </span>
      </div>
      <Sparkline lever={lever} target={by === "target"} />
      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
        <span className="text-gray-300">now {sec(lever.recentMs)}</span>
        {lever.baseMs !== null && <span className="text-gray-500">usual {sec(lever.baseMs)}</span>}
        {by === "target" ? (
          <span style={{ color: "var(--insight-fast)" }}>{lever.targetMs === null ? "no target" : `sub-${level} ${sec(lever.targetMs)}`}</span>
        ) : (
          <span style={{ color: "var(--insight-fast)" }}>best ¼ {sec(lever.bestQuarterMs)}</span>
        )}
        <span className="ml-auto font-sans">
          <TrendText lever={lever} />
        </span>
      </div>
      <p className="text-xs text-gray-400 leading-snug">{lever.tip}</p>
      <TrainButton lever={lever} />
    </div>
  );
}

function StageTile({ s }: { s: StageTrend }) {
  const label = STAGE_LABEL[s.group];
  const trend = s.deltaMs === null ? "steady" : s.deltaMs >= 100 ? "worse" : s.deltaMs <= -100 ? "better" : "steady";
  return (
    <div className="rounded-xl border border-white/10 px-3 py-2 flex flex-col gap-0.5 min-w-0">
      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-500">
        {s.group !== "solve" && <span className="size-1.5 rounded-full" style={{ background: stageGroupShades(label)[0] }} />}
        {label}
      </span>
      <span className="text-base font-semibold font-mono tabular-nums text-white">{sec(s.recentMs)}</span>
      <span className="text-[11px] font-mono tabular-nums" style={{ color: deltaColour(s.deltaMs, trend) }}>
        {s.deltaMs === null ? <span className="text-gray-500">—</span> : trend === "steady" ? <span className="text-gray-500">± usual</span> : `${trend === "worse" ? "▲" : "▼"} ${signed(s.deltaMs)}`}
      </span>
    </div>
  );
}

function SegButtons<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, string, string?])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-1 bg-white/[0.04] rounded-lg p-0.5">
      {items.map(([id, label, title]) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          title={title}
          aria-pressed={value === id}
          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${value === id ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const POPULATION_LABEL = (p: string) => {
  const [, pre, start] = p.split("|");
  return `CFOP${pre !== "0" ? " · from a later stage" : ""} · ${start === "cube" ? "timer starts on the first turn" : "timer started by hand"}`;
};

export function WhatToTrain() {
  const [by, setBy] = useState<RankBy>("own");
  const { trends, pending } = useTrends({ rankBy: by, prime: true });

  if (!trends)
    return (
      <div className="flex flex-col items-center gap-2 py-16 text-center text-gray-500">
        <BarChart3 size={28} />
        <p className="text-sm">{pending ? "Working out your earlier solves…" : "No CFOP solves to compare yet — trends start after a few CFOP solves on the Solve tab."}</p>
        {!pending && (
          <button onClick={() => openTab("solve")} className="text-xs font-semibold text-[var(--accent-bright)] hover:underline">
            Go to Solve →
          </button>
        )}
      </div>
    );

  const levers = trends.levers;
  const top = levers.slice(0, 3);
  const rest = levers.slice(3);
  return (
    <div className="flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-center gap-3">
        <SegButtons
          items={[
            ["own", "vs your best quarter", "What your better solves already do: each solve at least as fast as your best 25 %"],
            ["target", `vs sub-${trends.level}`, `Rules of thumb for a sub-${trends.level} solve — what to train, not a verdict`],
          ]}
          value={by}
          onChange={setBy}
        />
        <span className="text-[11px] text-gray-500">
          Your last {trends.windowN} solves{trends.baseN > 0 ? ` against the ${trends.baseN} before` : ""} · {POPULATION_LABEL(trends.population)}
          {trends.gyro && " · with the gyroscope"}
          {pending && " · still reading earlier solves…"}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {trends.stages.map((s) => (
          <StageTile key={s.group} s={s} />
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Biggest levers · seconds a solve to win back</span>
        <div className="grid grid-cols-3 gap-3">
          {top.map((l, i) => (
            <LeverCard key={l.id} lever={l} rank={i + 1} by={by} level={trends.level} />
          ))}
        </div>
      </div>

      {rest.length > 0 && (
        <div className="panel overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-widest text-gray-500 text-right">
                <th className="text-left font-semibold px-3 py-2" colSpan={2}>
                  Lever
                </th>
                <th className="font-semibold px-2 py-2 text-left w-32" title={`The median over ${TREND_WINDOW} solves, one point a solve`}>
                  Trend
                </th>
                <th className="font-semibold px-2 py-2">Now</th>
                <th className="font-semibold px-2 py-2" title={`Against the ${BASELINE_WINDOW} solves before`}>
                  vs usual
                </th>
                <th className="font-semibold px-2 py-2">Best ¼</th>
                <th className="font-semibold px-2 py-2" title="Seconds a solve back at your best quarter">
                  Your best
                </th>
                <th className="font-semibold px-2 py-2" title={`Seconds a solve back at the sub-${trends.level} targets`}>
                  Sub-{trends.level}
                </th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rest.map((l, i) => (
                <tr key={l.id} className="border-t border-white/[0.05] text-right font-mono tabular-nums text-gray-300" title={l.tip}>
                  <td className="pl-3 py-1.5 w-6 text-left text-gray-500">{i + 4}</td>
                  <td className="text-left px-2 py-1.5 font-sans">
                    <span className="inline-flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: colourOf(l) }} />
                      <span className="text-sm font-semibold text-gray-100">{l.title}</span>
                    </span>
                  </td>
                  <td className="px-2 py-1 w-32">
                    <Sparkline lever={l} height={20} target={by === "target"} />
                  </td>
                  <td className="px-2">{sec(l.recentMs)}</td>
                  <td className="px-2 font-sans">
                    <TrendText lever={l} />
                  </td>
                  <td className="px-2" style={{ color: "var(--insight-fast)" }}>
                    {sec(l.bestQuarterMs)}
                  </td>
                  <td className={`px-2 ${by === "own" ? "text-gray-100 font-semibold" : ""}`}>{sec(l.gainOwnMs)}</td>
                  <td className={`px-2 ${by === "target" ? "text-gray-100 font-semibold" : ""}`}>{l.gainTargetMs === null ? "—" : sec(l.gainTargetMs)}</td>
                  <td className="px-3 text-right">
                    <TrainButton lever={l} compact />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-[11px] text-gray-500 leading-relaxed max-w-3xl">
        A lever is the time a solve would give back if none of your last {trends.windowN} were slower there than the level shown — your own best quarter (the fastest 25 % of
        your last {trends.windowN + trends.baseN} solves), or the sub-{trends.level} rule of thumb. Skips, xcrosses and broken steps are left out, as in the per-solve analysis;
        mistakes are their own lever. The line: the median of the {TREND_WINDOW} solves up to each point, <span className="text-gray-400">usual</span> dashed,{" "}
        <span style={{ color: "var(--insight-fast)" }}>{by === "own" ? "best quarter" : `sub-${trends.level} target`}</span> dotted.
      </p>
    </div>
  );
}
