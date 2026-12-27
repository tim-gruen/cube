/**
 * The clocks of an attempt. The running ones keep their own ticking, so the
 * page around them does not render again on every frame.
 */

import { HERO } from "../practice/layout";
import { useEffect, useState } from "react";
import { useAnimationTimer } from "../../hooks/useAnimationTimer";
import { useInspectionBeeps } from "../../hooks/useInspectionBeeps";
import { formatTimeMs } from "../../logic/statistics";
import { planClock } from "../../logic/crossTraining/planning";


export function SolveClock({ startTime, endTime, running }: { startTime: number | null; endTime: number | null; running: boolean }) {
  const seconds = useAnimationTimer(startTime, endTime, running);
  return <StillClock ms={seconds * 1000} />;
}

export function StillClock({ ms }: { ms: number }) {
  return (
    <p className={`${HERO} text-white`} data-testid="time" data-now="time">
      {formatTimeMs(ms)}
    </p>
  );
}

/** Time left to plan (or passed, without a limit); past zero it says by how much. Beeps like the solve timer's inspection. */
export function PlanClock({ startedAt, limit, beeps }: { startedAt: number; limit: number; beeps: boolean }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    setNow(performance.now());
    const id = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(id);
  }, [startedAt]);
  const elapsed = now - startedAt;
  // With 8 s, a beep at 7 left would come right at the start.
  useInspectionBeeps(beeps && limit > 0, limit - elapsed / 1000, limit <= 8 ? Math.min(limit, 7) : limit);
  const c = planClock(elapsed, limit);
  return (
    <p role="timer" data-testid="plan-clock" data-now="clock" data-state={c.state} className="time-hero text-[40px] text-gray-300" style={c.state === "over" ? { color: "var(--insight-slow)" } : undefined}>
      {c.state === "over" ? `+${c.seconds}` : c.seconds}
    </p>
  );
}
