/**
 * Today's plan, made when the site opens and not only when somebody looks at
 * the Coach page: until then the Solve page had an opinion of its own, and two
 * coaches with two opinions are worse than none (docs/coach/11-critique.md 7).
 *
 * It reads what the Coach page reads (services/coachData, services/f2lPatterns,
 * services/turning: all kept, so on most days that is a handful of solves), in the same slices
 * of 12 ms, and only between attempts: with the clock running or the cube
 * being turned it stops at once. When the plan is there it lets go. A tab left
 * open over night makes the next day's plan when it is looked at again.
 */

import { progressOf } from "../logic/coach/goal";
import { practised } from "../logic/coach/review";
import { watchBetweenAttempts } from "./attemptState";
import { coachSnapshot, onCoachData, openCoachData, pauseCoachData } from "./coachData";
import { ensurePlan, setPlanPending, storedPlans, todaysPlan } from "./coachPlan";
import { f2lPatternsRead, onF2lPatterns, openF2lPatterns } from "./f2lPatterns";
import { onTurning, openTurning, turningSnapshot } from "./turning";

/** The first page comes first. */
const WAIT_MS = 1500;

/** One plan: null once it is made. */
let going: (() => void) | null = null;

function prepare(): void {
  if (going || (todaysPlan() && !todaysPlan()!.own)) return;
  setPlanPending(true);
  let between = false;
  let made = false;
  // closed and opened again they go on with what they have read; a page that has them open itself is not held up
  let closeTurning: (() => void) | null = null;
  let closeF2l: (() => void) | null = null;
  const look = () => {
    if (made || !between) return;
    if (!f2lPatternsRead() || !turningSnapshot().ready) return;
    const data = coachSnapshot();
    if (!data.ready || data.done < data.total) return;
    made = true;
    // The averages of thousands of solves and the plan, each in a turn of its own: together they hold the page up.
    setTimeout(() => {
      const { averageMs } = progressOf(data.times);
      setTimeout(() => {
        // somebody has begun to solve, or it was called off: the next time it is quiet
        if (!between || !going) return void (made = false);
        ensurePlan(data.rows, averageMs);
        // it is told to everyone in a microtask, and only then is nothing pending any more
        setTimeout(finish, 0);
      }, 0);
    }, 0);
  };
  const close = [
    openCoachData(() => practised(storedPlans(), []).map((p) => p.since)),
    onCoachData(look),
    onF2lPatterns(look),
    onTurning(look),
    watchBetweenAttempts((b) => {
      between = b;
      pauseCoachData(!b);
      if (b) {
        closeTurning ??= openTurning();
        closeF2l ??= openF2lPatterns();
      } else {
        closeTurning?.();
        closeF2l?.();
        closeTurning = closeF2l = null;
      }
      look();
    }),
  ];
  const finish = () => {
    if (!going) return;
    going = null;
    for (const c of close) c();
    closeTurning?.();
    closeF2l?.();
    closeTurning = closeF2l = null;
    pauseCoachData(false);
    setPlanPending(false);
  };
  going = finish;
}

/** From the start of the app on. Returns the end of it. */
export function planAhead(): () => void {
  const missing = !todaysPlan();
  // said at once, so that nothing else is recommended for the first second
  if (missing) setPlanPending(true);
  const timer = setTimeout(prepare, WAIT_MS);
  const again = () => {
    if (document.visibilityState === "visible") prepare();
  };
  document.addEventListener("visibilitychange", again);
  window.addEventListener("focus", again);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", again);
    window.removeEventListener("focus", again);
    going?.();
    setPlanPending(false);
  };
}
