/**
 * SolveStage — the screen from the finished scramble to the solved cube:
 * how long there is left to plan, then the running time, and nothing else.
 * It covers the whole page (navigation too); everything the page shows
 * otherwise is a distraction while turning.
 *
 * The running time writes itself into the page, one text node a frame,
 * without React: the Solve page used to render completely on every frame of
 * a solve. The countdown only renders when its number changes.
 */

import { useEffect, useRef, useState } from "react";
import { useInspectionBeeps } from "../../hooks/useInspectionBeeps";
import { formatTime } from "../../logic/statistics";

const HERO = "time-hero select-none text-[clamp(5.5rem,24vw,17rem)]";

const CALM = "max-w-3xl text-[40px] font-semibold leading-tight text-balance text-white sm:text-[56px]";

/** The time since `startTime` (performance.now()), written once a frame. */
function RunningTime({ startTime }: { startTime: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const text = document.createTextNode("0.00");
    el.replaceChildren(text);
    let raf = 0;
    const tick = () => {
      text.data = formatTime(Math.max(0, performance.now() - startTime) / 1000);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [startTime]);
  return <div ref={ref} role="timer" data-now="clock" className={`${HERO} text-white`} />;
}

/** Whole seconds left, counted down; 0 and then negative once it is over. */
function useSecondsLeft(startTime: number, seconds: number): number {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const ms = seconds * 1000 - (performance.now() - startTime);
      setLeft(Math.ceil(ms / 1000));
      timer = setTimeout(tick, (((ms % 1000) + 1000) % 1000) + 5);
    };
    tick();
    return () => clearTimeout(timer);
  }, [startTime, seconds]);
  return left;
}

function Countdown({ startTime, seconds, wca }: { startTime: number; seconds: number; wca: boolean }) {
  const left = useSecondsLeft(startTime, seconds);
  useInspectionBeeps(true, left, seconds);
  // the app gives no penalties; it says what a judge would
  const over = left > 0 ? null : !wca ? "Time is up. Start when you are ready." : left > -2 ? "Over 15 s. A judge would add 2 s." : "Over 17 s. In a competition this is a DNF.";
  return (
    <>
      <div role="timer" aria-label={`${Math.max(0, left)} seconds to plan`} className={`${HERO} ${left <= 3 ? "text-red-400" : left <= 7 ? "text-amber-400" : "text-white"}`}>
        {Math.max(0, left)}
      </div>
      {over && <p className="text-[22px] text-gray-300">{over}</p>}
    </>
  );
}

export interface SolveStageProps {
  phase: "ready" | "inspecting" | "active";
  startTime: number | null;
  inspection: { startTime: number; seconds: number; wca: boolean } | null;
  /** Spacebar or timer held: "holding" too short yet, "armed" release starts. */
  press: "idle" | "holding" | "armed";
  /** How the solve starts, in words. */
  startHint: string;
  /** Solving for something else than time: what, said the whole time. */
  mode: string | null;
  /** The focus set's goal and the one thing to think of. */
  focus: { title: string | null; cue: string } | null;
  /** Instead of a clock: the solve is to get warm, or slow on purpose. */
  calm: string | null;
  /** A session that hides times: the turns so far. */
  moveCount: number | null;
  onCancel: () => void;
}

export function SolveStage({ phase, startTime, inspection, press, startHint, mode, focus, calm, moveCount, onCancel }: SolveStageProps) {
  const solving = phase === "active" && startTime !== null;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-gray-950">
      {mode && <p className="absolute inset-x-0 top-5 text-center text-[18px] text-gray-400">{solving ? mode : `${mode}. Take as long as you like to plan.`}</p>}
      <div data-now="ready" className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
        {solving ? (
          calm !== null ? (
            <p className={CALM}>{calm}</p>
          ) : moveCount !== null ? (
            <div className={`${HERO} text-white`}>{moveCount}</div>
          ) : (
            <RunningTime startTime={startTime} />
          )
        ) : press !== "idle" ? (
          <>
            <div className={`${HERO} ${press === "armed" ? "text-emerald-400" : "text-red-400"}`}>0.00</div>
            <p className="text-[22px] text-gray-300">{press === "armed" ? "Let go to start" : "Keep holding"}</p>
          </>
        ) : (
          <>
            {inspection ? <Countdown startTime={inspection.startTime} seconds={inspection.seconds} wca={inspection.wca} /> : calm !== null ? <p className={CALM}>{calm}</p> : <div className={`${HERO} text-white`}>0.00</div>}
            {startHint && <p className="text-[22px] text-gray-300">{startHint}</p>}
          </>
        )}
        {!solving && focus && (
          <div className="mt-6 max-w-3xl">
            {focus.title && <p className="text-[28px] font-semibold text-balance text-white">{focus.title}</p>}
            <p className={`mt-2 text-[22px] text-balance ${focus.title ? "text-gray-300" : "text-gray-100"}`}>{focus.cue}</p>
          </div>
        )}
      </div>
      <button onClick={onCancel} className="mx-auto mb-6 min-h-11 px-6 text-[15px] text-gray-500 hover:text-white">
        Skip
      </button>
    </div>
  );
}
