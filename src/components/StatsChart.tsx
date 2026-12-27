/**
 * Series chart of solve values (times by default, or e.g. move counts via
 * `values` + `formatValue`) with moving averages.
 * Lines: single time (gray), Ao5 (indigo), Ao12 (orange), Ao100 (purple) —
 * each independently toggle-able via the chips above the chart, so e.g.
 * "just Single + Ao12" is one click each. A fullscreen button opens the
 * same chart (sharing the same visibility choices) in a bigger modal for a
 * closer look.
 */

import { memo, useDeferredValue, useEffect, useMemo, useState } from "react";
import { LineChart, Maximize2 } from "lucide-react";
import { ComposedChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { ao5, ao12, ao100, averagesOf, best, mean, formatTimeMs } from "../logic/statistics";
import { OverlayModal } from "./OverlayModal";
import { useChartShown } from "../hooks/useChartShown";

interface StatsChartProps {
  /** Values in chronological order (oldest first) — solve times in ms by default; anything where lower is better works (e.g. move counts) given a matching `formatValue`. */
  values: number[];
  /** The same with a DNF as Infinity, for the averages under the chart: they count one as everywhere else, the line cannot draw it. */
  withDnf?: number[];
  /** How a value is rendered on the axis, tooltip, and stat cards. Defaults to formatTimeMs. */
  formatValue?: (value: number) => string;
  showAo5?: boolean;
  showAo12?: boolean;
  showAo100?: boolean;
  /** A fixed pixel height, or "fill" to stretch to whatever height the parent gives it (needs a sized flex ancestor — see TrainerPanel's stats column, used by SolvePage's "stack" layout so the chart matches the timer+cube column's height instead of sitting at a fixed size). */
  height?: number | "fill";
}

type Metric = "single" | "ao5" | "ao12" | "ao100";

const METRIC_COLOR: Record<Metric, string> = {
  single: "var(--color-gray-400)",
  ao5: "#818cf8",
  ao12: "#fb923c",
  ao100: "#c084fc",
};
const METRIC_LABEL: Record<Metric, string> = { single: "Single", ao5: "Ao5", ao12: "Ao12", ao100: "Ao100" };

interface ChartPoint {
  index: number;
  single: number;
  ao5: number | undefined;
  ao12: number | undefined;
  ao100: number | undefined;
}

/** Only the averages shown are worked out: over thousands of times they take longer than the rest of the page. */
function buildChartData(values: number[], ao5: boolean, ao12: boolean, ao100: boolean): ChartPoint[] {
  const five = ao5 ? averagesOf(values, 5) : [];
  const twelve = ao12 ? averagesOf(values, 12) : [];
  const hundred = ao100 ? averagesOf(values, 100) : [];
  return values.map((t, i) => ({ index: i + 1, single: t, ao5: five[i], ao12: twelve[i], ao100: hundred[i] }));
}

/**
 * The numbers under the chart, at most nine round ones. Left to itself the
 * chart library measures the text of every single number to see which fit: half
 * a second with 5,000 solves, at the moment the next scramble is due.
 */
export function chartTicks(count: number): number[] {
  const steps = [1, 2, 5].flatMap((n) => [n, n * 10, n * 100, n * 1000, n * 10000]).sort((a, b) => a - b);
  const step = steps.find((n) => count / n < 9) ?? count;
  const ticks = step > 1 && count > 0 ? [1] : [];
  for (let at = step; at <= count; at += step) ticks.push(at);
  return ticks;
}

/** Round numbers up the side, four to eight of them, around everything there is. */
export function valueTicks(lowest: number, highest: number): number[] {
  const span = Math.max(highest - lowest, 1);
  const tens = 10 ** Math.floor(Math.log10(span));
  const step = [0.1, 0.2, 0.5, 1, 2, 5].map((n) => n * tens).find((s) => span / s <= 6)!;
  const from = Math.floor(lowest / step);
  const to = Math.max(from + 1, Math.ceil(highest / step));
  return Array.from({ length: to - from + 1 }, (_, i) => Math.round((from + i) * step * 1000) / 1000);
}
/** "15.000" beside a line is 15. */
const short = (text: string) => text.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");

/** With more times than this their dots only cover each other, and each is a drawing of its own. */
const MAX_DOTS = 300;

function StatCard({ label, value, accent }: { label: string; value: string | null; accent?: string }) {
  return (
    <div className="flex flex-col border-l-2 pl-2.5" style={{ borderColor: accent ?? "var(--color-gray-800)" }}>
      <span className="text-[10px] text-gray-500 uppercase tracking-widest">{label}</span>
      <span className="font-mono text-base font-semibold text-white tabular-nums">
        {value ?? <span className="text-gray-700">—</span>}
      </span>
    </div>
  );
}

function MetricChip({ metric, active, onClick }: { metric: Metric; active: boolean; onClick: () => void }) {
  const color = METRIC_COLOR[metric];
  return (
    <button
      onClick={onClick}
      className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider transition-colors border border-transparent"
      style={active ? { color, borderColor: color, background: `color-mix(in srgb, ${color} 14%, transparent)` } : { color: "var(--color-gray-600)" }}
    >
      {METRIC_LABEL[metric]}
    </button>
  );
}

function CustomTooltip({
  active,
  payload,
  formatValue = formatTimeMs,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  formatValue?: (value: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-gray-900/95 backdrop-blur border border-white/10 rounded-lg px-3 py-2 text-xs shadow-xl">
      {payload.map((p) => (
        <div key={p.name} style={{ color: p.color }}>
          {p.name}: {formatValue(p.value)}
        </div>
      ))}
    </div>
  );
}

interface ChartBodyProps {
  data: ChartPoint[];
  visible: Record<Metric, boolean>;
  height: number | "fill";
  /** Up the side (valueTicks). */
  ticks: number[];
  currentAo5: number | null;
  currentAo12: number | null;
  currentAo100: number | null;
  pb: number | null;
  avg: number | null;
  formatValue: (value: number) => string;
  /** The graph itself (the stat cards always show). */
  showGraph?: boolean;
}

/** `memo`: thousands of points, and the list below is sorted, a row pressed, a turn made without any of them changing. */
const ChartBody = memo(function ChartBody({ data, visible, height, ticks, currentAo5, currentAo12, currentAo100, pb, avg, formatValue, showGraph = true }: ChartBodyProps) {
  const fill = height === "fill" && showGraph;
  const average = (v: number | null) => (v === Infinity ? "DNF" : v ? formatValue(v) : null);
  return (
    <div className={`flex flex-col gap-4 ${fill ? "h-full" : ""}`}>
      {showGraph && (
      <div className={fill ? "flex-1 min-h-0" : "shrink-0"}>
        <ResponsiveContainer width="100%" height={height === "fill" ? "100%" : height}>
          <ComposedChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--color-gray-700)" strokeDasharray="3 3" />
            <XAxis dataKey="index" type="number" domain={data.length > 1 ? [1, data.length] : [0, 2]} ticks={chartTicks(data.length)} tick={{ fill: "var(--color-gray-500)", fontSize: 10 }} tickLine={false} axisLine={false} />
            <YAxis
              domain={[ticks[0], ticks[ticks.length - 1]]}
              ticks={ticks}
              interval={0}
              tickFormatter={(v: number) => short(formatValue(v))}
              tick={{ fill: "var(--color-gray-500)", fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <Tooltip content={<CustomTooltip formatValue={formatValue} />} />
            {visible.single && (
              <Line
                type="monotone"
                dataKey="single"
                stroke={METRIC_COLOR.single}
                strokeWidth={1}
                dot={data.length <= MAX_DOTS && { r: 2, fill: METRIC_COLOR.single }}
                name="Single"
                isAnimationActive={false}
              />
            )}
            {visible.ao5 && (
              <Line
                type="monotone"
                dataKey="ao5"
                stroke={METRIC_COLOR.ao5}
                strokeWidth={2}
                dot={false}
                name="Ao5"
                connectNulls
                isAnimationActive={false}
              />
            )}
            {visible.ao12 && (
              <Line
                type="monotone"
                dataKey="ao12"
                stroke={METRIC_COLOR.ao12}
                strokeWidth={2}
                dot={false}
                name="Ao12"
                connectNulls
                isAnimationActive={false}
              />
            )}
            {visible.ao100 && (
              <Line
                type="monotone"
                dataKey="ao100"
                stroke={METRIC_COLOR.ao100}
                strokeWidth={2}
                dot={false}
                name="Ao100"
                connectNulls
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      )}

      <div className={showGraph ? "flex flex-row flex-wrap justify-center sm:justify-start gap-x-8 gap-y-3 shrink-0" : "flex flex-col gap-3 shrink-0"}>
        <StatCard label="Ao5" value={average(currentAo5)} accent={METRIC_COLOR.ao5} />
        <StatCard label="Ao12" value={average(currentAo12)} accent={METRIC_COLOR.ao12} />
        <StatCard label="Ao100" value={average(currentAo100)} accent={METRIC_COLOR.ao100} />
        <StatCard label="Mean" value={avg ? formatValue(avg) : null} />
        <StatCard label="PB" value={pb ? formatValue(pb) : null} accent="#34d399" />
      </div>
    </div>
  );
});

export function StatsChart({ values: latest, withDnf, formatValue = formatTimeMs, showAo5 = true, showAo12 = true, showAo100 = false, height = 200 }: StatsChartProps) {
  // A step behind the page: after a solve the next scramble comes first, then the chart.
  const values = useDeferredValue(latest);
  const counted = useDeferredValue(withDnf ?? latest);
  const [visible, setVisible] = useState<Record<Metric, boolean>>({
    single: true,
    ao5: showAo5,
    ao12: showAo12,
    ao100: showAo100,
  });
  const [fullscreen, setFullscreen] = useState(false);
  // Show / hide the graph (the numbers stay, in one column) — shared with the layout around it.
  const [graphShown, toggleGraph] = useChartShown();
  // The fullscreen chart fills nearly the whole viewport — ResponsiveContainer
  // needs a concrete pixel height (percentage heights need a height-bounded
  // flex ancestor, which fights with the modal's own padding/header math more
  // than it's worth), so track viewport height directly and recompute on resize.
  const [viewportHeight, setViewportHeight] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 900));

  useEffect(() => {
    if (!fullscreen) return;
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener("resize", onResize);
    onResize();
    return () => window.removeEventListener("resize", onResize);
  }, [fullscreen]);

  const toggle = (metric: Metric) => setVisible((v) => ({ ...v, [metric]: !v[metric] }));

  // With no data the chart still renders its frame (grid, axes, empty stat
  // cards) with a "No data yet" overlay — so the page shows WHERE the times
  // will land instead of a blank gap that looks like a missing feature.
  const empty = values.length === 0;
  const data = useMemo(() => buildChartData(values, visible.ao5, visible.ao12, visible.ao100), [values, visible.ao5, visible.ao12, visible.ao100]);
  const currentAo5 = ao5(counted);
  const currentAo12 = ao12(counted);
  const currentAo100 = ao100(counted);
  const pb = best(values);
  const avg = mean(values);

  const worst = useMemo(() => values.reduce((a, b) => Math.max(a, b), 0), [values]);
  const ticks = useMemo(() => valueTicks(pb ?? 0, empty ? 1 : worst), [pb, worst, empty]);

  const bodyProps = { data, visible, ticks, currentAo5, currentAo12, currentAo100, pb, avg, formatValue };
  const fill = height === "fill" && graphShown;

  return (
    <div className={fill ? "h-full flex flex-col" : ""}>
      <div className="flex items-center gap-1 mb-2 shrink-0">
        {graphShown && (["single", "ao5", "ao12", "ao100"] as const).map((m) => (
          <MetricChip key={m} metric={m} active={visible[m]} onClick={() => toggle(m)} />
        ))}
        <button
          onClick={toggleGraph}
          title={graphShown ? "Hide the chart" : "Show the chart"}
          aria-pressed={graphShown}
          className={`ml-auto p-1 rounded-md transition-colors hover:bg-white/[0.06] ${graphShown ? "text-gray-400 hover:text-gray-200" : "text-gray-600 hover:text-gray-200"}`}
        >
          <LineChart size={14} />
        </button>
        {graphShown && (
          <button
            onClick={() => setFullscreen(true)}
            title="Open fullscreen"
            className="p-1 rounded-md text-gray-600 hover:text-gray-200 hover:bg-white/[0.06] transition-colors"
          >
            <Maximize2 size={13} />
          </button>
        )}
      </div>

      <div className={`relative ${fill ? "flex-1 min-h-0" : ""}`}>
        <ChartBody {...bodyProps} height={height} showGraph={graphShown} />
        {empty && graphShown && (
          <div
            className="absolute inset-x-0 top-0 flex items-center justify-center text-gray-600 text-sm pointer-events-none"
            style={fill ? { height: "100%" } : { height }}
          >
            No data yet
          </div>
        )}
      </div>

      {fullscreen && (
        <OverlayModal
          onClose={() => setFullscreen(false)}
          className="w-[94vw] h-full"
          header={(["single", "ao5", "ao12", "ao100"] as const).map((m) => (
            <MetricChip key={m} metric={m} active={visible[m]} onClick={() => toggle(m)} />
          ))}
        >
          {/* Chart height = card height minus header (≈64px), body padding
              (40px) and the Ao5/Ao12/... stat row under the chart (≈80px
              incl. gap) — so the whole thing fits without scrolling. */}
          <ChartBody {...bodyProps} height={Math.max(240, viewportHeight * 0.9 - 64 - 40 - 80)} />
        </OverlayModal>
      )}
    </div>
  );
}
