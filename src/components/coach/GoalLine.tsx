/**
 * Your average as a solve line against the goal, and under each stage what
 * it takes and how far over its share it is: the whole gap in one drawing.
 * The table of every part opens on request.
 */

import { type Gap, type StageGap, shown } from "../../logic/coach/goal";
import { PART_LABEL } from "../../logic/coach/types";
import { TURN_ALLOWANCE_MS } from "../../logic/insights/types";
import { SolveLine, type SolveLinePart } from "../SolveLine";
import { stageGroupShades } from "../stageGroups";
import { More } from "./parts";

const LABEL: Record<StageGap["id"] | "auf", string> = { cross: "Cross", f2l: "F2L", oll: "OLL", pll: "PLL", auf: "AUF" };
/** Share of the line the two numbers above it need between them, on a phone. */
const ROOM = 0.18;
const s1 = (ms: number) => (ms / 1000).toFixed(1);
const s2 = (ms: number) => (ms / 1000).toFixed(2);

function overText(ms: number): string {
  if (ms === 0) return "at goal";
  return `${s1(Math.abs(ms))} s ${ms > 0 ? "over" : "under"}`;
}

export function GoalLine({ gap }: { gap: Gap }) {
  const goalMs = gap.level * 1000;
  const scale = Math.max(gap.averageMs, goalMs) * 1.04;
  const parts: SolveLinePart[] = [];
  let at = 0;
  let longest = -1;
  for (const s of gap.strip) {
    if (s.waitMs > 0) {
      parts.push({ from: at, to: at + s.waitMs });
      // the one gap that carries its length, counted from turn to turn as everywhere
      if (s.stage === "f2l" && (longest < 0 || s.waitMs > parts[longest].to - parts[longest].from)) longest = parts.length - 1;
      at += s.waitMs;
    }
    if (s.turnMs > 0) {
      const shades = stageGroupShades(LABEL[s.stage]);
      parts.push({ from: at, to: at + s.turnMs, colour: shades[s.pair && s.pair % 2 === 0 ? 1 : 0] });
      at += s.turnMs;
    }
  }
  if (longest >= 0) {
    const { from, to } = parts[longest];
    // it says what it is, and gives way to the goal's own number
    if (Math.abs((from + to) / 2 - goalMs) > scale * ROOM) parts[longest].label = `${s1(to - from + TURN_ALLOWANCE_MS)} s wait`;
  }

  // as shown: the stages add up to the average, what is over adds up to the distance in the heading
  const now = shown(gap.stages.map((s) => s.nowMs), 100);
  const goal = shown(gap.stages.map((s) => s.goalMs), 100);
  let start = 0;
  const stages = gap.stages.map((s, i) => {
    const from = start;
    start += s.nowMs;
    return { id: s.id, from, nowMs: now[i], overMs: now[i] - goal[i] };
  });
  const worst = [...stages].sort((a, b) => b.overMs - a.overMs)[0];
  return (
    <div>
      <SolveLine
        parts={parts}
        goalMs={goalMs}
        scaleMs={scale}
        height={44}
        description={`Your average solve, ${s2(gap.averageMs)} s, against ${gap.level}.00 s. ${stages.map((s) => `${LABEL[s.id]} ${s1(s.nowMs)} s, ${overText(s.overMs)}`).join(". ")}.`}
      />
      <div className="relative mt-3 h-11 text-[15px] leading-snug tabular-nums" aria-hidden>
        {stages.map((s, i) => (
          // a short cross on a narrow screen: its label still ends before the next one
          <div key={s.id} className="absolute top-0 whitespace-nowrap" style={{ left: i === 1 ? `max(${(s.from / scale) * 100}%, 3.25rem)` : `${(s.from / scale) * 100}%` }}>
            <div className="text-gray-300">
              {LABEL[s.id]} <span className="hidden sm:inline">{s1(s.nowMs)} s</span>
            </div>
            <div className={s.id === worst.id && s.overMs > 0 ? "font-semibold text-gray-100" : "text-gray-400"}>
              <span className="sm:hidden">{s.overMs === 0 ? "0.0" : `${s.overMs > 0 ? "+" : "−"}${s1(Math.abs(s.overMs))}`}</span>
              <span className="hidden sm:inline">{overText(s.overMs)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EveryPart({ gap }: { gap: Gap }) {
  // as shown, so that every column adds up
  const [now, goal, best] = (["nowMs", "goalMs", "bestMs"] as const).map((k) => shown(gap.parts.map((p) => p[k]), 10));
  const parts = gap.parts.map((p, i) => ({ id: p.id, nowMs: now[i], goalMs: goal[i], overMs: now[i] - goal[i], bestMs: best[i] }));
  const sum = (k: "nowMs" | "goalMs" | "overMs" | "bestMs") => parts.reduce((a, p) => a + p[k], 0);
  const row = (label: string, p: { nowMs: number; goalMs: number; overMs: number; bestMs: number }, last = false) => (
    <tr key={label} className={last ? "font-semibold text-gray-100" : "text-gray-300"}>
      <td className="py-1 pr-3">{label}</td>
      <td className="py-1 px-2 text-right">{s2(p.nowMs)}</td>
      <td className="py-1 px-2 text-right">{s2(p.goalMs)}</td>
      <td className="py-1 px-2 text-right">{`${p.overMs < 0 ? "−" : "+"}${s2(Math.abs(p.overMs))}`}</td>
      <td className="py-1 pl-2 text-right">{s2(p.bestMs)}</td>
    </tr>
  );
  return (
    <More label="Every part of the solve">
      <table className="w-full max-w-xl text-[13px] tabular-nums">
        <thead>
          <tr className="text-right text-gray-400">
            <th className="py-1 pr-3 text-left font-normal">Seconds</th>
            <th className="py-1 px-2 font-normal">You</th>
            <th className="py-1 px-2 font-normal">Sub-{gap.level}</th>
            <th className="py-1 px-2 font-normal">Over</th>
            <th className="py-1 pl-2 font-normal">Your best quarter</th>
          </tr>
        </thead>
        <tbody>
          {parts.filter((p) => p.nowMs > 0 || p.goalMs > 0 || p.bestMs > 0).map((p) => row(PART_LABEL[p.id], p))}
          {row("Whole solve", { nowMs: sum("nowMs"), goalMs: sum("goalMs"), overMs: sum("overMs"), bestMs: sum("bestMs") }, true)}
        </tbody>
      </table>
      <p className="max-w-prose text-[15px] text-gray-400">
        Your last solves without the fastest and slowest, {gap.n} in all. How long each stage takes a sub-{gap.level} solver comes from a survey of cubers. How it splits into seeing and turning is a rule of thumb. Within 20 % is normal.
      </p>
    </More>
  );
}
