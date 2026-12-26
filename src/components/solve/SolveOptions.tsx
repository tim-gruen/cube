/**
 * SolveOptions — everything on the Solve page that is not needed every
 * solve: another scramble, how the cube is drawn, the cube itself, the goal.
 */

import { type ReactNode, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useGoalChoice } from "../../hooks/useGoalLevel";
import type { GoalChoice } from "../../logic/coach/goal";
import { type Level, LEVELS } from "../../logic/insights/levels";
import { setGoal } from "../../services/coachPlan";

export function OptionButton({ onClick, children, hint }: { onClick: () => void; children: ReactNode; hint?: string }) {
  return (
    <button onClick={onClick} className="block min-h-11 w-full rounded-lg px-3 py-2 text-left text-[15px] text-gray-100 hover:bg-white/[0.06]">
      {children}
      {hint && <span className="block text-[13px] text-gray-400">{hint}</span>}
    </button>
  );
}

interface SolveOptionsProps {
  /** The goal in force; null: a session that counts turns has none. */
  level: Level | null;
  /** The scramble's options. */
  children: (close: () => void) => ReactNode;
  /** How the cube is drawn. */
  view: ReactNode;
}

export function SolveOptions({ level, children, view }: SolveOptionsProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const choice = useGoalChoice();
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[15px] text-gray-300 hover:bg-white/[0.06] hover:text-white">
        Options <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-50 mt-1 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-white/15 bg-gray-800 p-2 shadow-2xl shadow-black/50 max-sm:fixed max-sm:inset-x-4 max-sm:top-28 max-sm:w-auto">
          {children(() => setOpen(false))}
          {level !== null && (
            <label className="flex min-h-11 items-center justify-between gap-3 px-3 text-[15px] text-gray-100">
              Goal
              <select
                value={choice ?? level}
                onChange={(e) => setGoal(e.target.value === "auto" ? "auto" : (Number(e.target.value) as GoalChoice))}
                className="min-h-10 rounded-lg border border-white/15 bg-gray-900 px-2 text-[15px] text-gray-100"
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    Sub-{l}
                  </option>
                ))}
                <option value="auto">Always the next step{choice === "auto" ? ` (sub-${level})` : ""}</option>
              </select>
            </label>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1 px-1 pt-2">{view}</div>
        </div>
      )}
    </div>
  );
}
