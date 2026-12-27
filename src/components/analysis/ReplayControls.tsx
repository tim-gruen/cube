/**
 * ReplayControls — a solve's replay driven like every other replay
 * (player/StepPlayer): Back, Next, Play, the rest in Options. Play keeps the
 * times of the solve, so Options has a speed instead of a pace.
 */

import type { ReactNode, RefObject } from "react";
import { useState } from "react";
import { PLAYER_BUTTON } from "../player/StepPlayer";
import type { SolveReplayRef } from "../SolveReplay";

const SPEEDS: readonly [number, string][] = [
  [0.25, "Quarter speed"],
  [0.5, "Half speed"],
  [1, "As you solved it"],
  [2, "Twice as fast"],
];

export function Toggle({ on, onClick, disabled, children }: { on: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3">
      {children}
      <input type="checkbox" checked={on} onChange={onClick} disabled={disabled} className="size-5 accent-gray-100" />
    </label>
  );
}

export function ReplayControls({ replay, playing, atStart, options }: { replay: RefObject<SolveReplayRef | null>; playing: boolean; atStart: boolean; options?: ReactNode }) {
  const [speed, setSpeed] = useState(1);
  return (
    <div className="w-full">
      <div data-now="controls" className="grid grid-cols-[1fr_1.6fr_1fr] gap-2">
        <button type="button" className={PLAYER_BUTTON} onClick={() => replay.current?.step(-1)} disabled={atStart} title="Left arrow key">
          Back
        </button>
        <button type="button" className={PLAYER_BUTTON} onClick={() => replay.current?.step(1)} title="Right arrow key">
          Next
        </button>
        <button type="button" className={PLAYER_BUTTON} onClick={() => replay.current?.toggle()} title="Space bar">
          {playing ? "Stop" : "Play"}
        </button>
      </div>
      <details className="mt-1 text-[15px] text-gray-200">
        <summary className="inline-flex h-10 cursor-pointer items-center text-gray-400 hover:text-gray-100">Options</summary>
        <div className="flex flex-col gap-1 pt-1">
          <label className="flex min-h-10 items-center justify-between gap-3">
            Play
            <select
              value={speed}
              onChange={(e) => {
                const s = Number(e.target.value);
                setSpeed(s);
                replay.current?.setSpeed(s);
              }}
              className="h-10 rounded-lg bg-gray-800 px-3 text-gray-100"
            >
              {SPEEDS.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {options}
        </div>
      </details>
    </div>
  );
}
