/**
 * The check-up: what it is, the attempts, what they say. Opened from one line
 * on the Coach page (components/checkup/CheckupLine). One click starts it, the
 * cube does the rest. Why these attempts: docs/coach/08-check-up.md.
 */

import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { Attempts } from "../components/checkup/Attempts";
import { Outcome } from "../components/checkup/Outcome";
import { PRIMARY, QUIET } from "../components/coach/parts";
import { useSmartCube } from "../hooks/useSmartCube";
import { MIN_SOLVES } from "../logic/checkup/measure";
import { leftText, minutesLeft, nextOf, resumed } from "../logic/checkup/tasks";
import { mean } from "../logic/coach/stats";
import { beginCheckup, checkupDue, checkupVersion, checkups, enoughSolves, finishCheckup, onCheckup, runningCheckup, saveRun, withTrials } from "../services/checkup";
import { coachDataVersion, coachSnapshot, onCoachData, openCoachData } from "../services/coachData";
import { goalChoice, levelFor } from "../services/coachPlan";
import { openTab } from "../services/tabNav";

export default function CheckupPage() {
  useSyncExternalStore(onCheckup, checkupVersion);
  useSyncExternalStore(onCoachData, coachDataVersion);
  const [view, setView] = useState<"intro" | "going" | "result">(() => (runningCheckup() || checkupDue() ? "intro" : "result"));
  const run = runningCheckup();
  const finished = run !== null && nextOf(run) === null;
  const going = view === "going" && run !== null && !finished;
  // the solves are read in the background, but not while the cube is turned
  useEffect(() => (going ? undefined : openCoachData()), [going]);
  const data = coachSnapshot();
  const { rows } = data;
  const read = data.ready && data.done >= data.total;
  const cube = useSmartCube();

  const level = () => levelFor(goalChoice(), mean(rows.slice(0, 50).map((r) => r.ms)));
  // the last attempt is done: what it says needs the solves
  useEffect(() => {
    if (!finished || !read || !run || !enoughSolves(rows)) return;
    finishCheckup(run, rows, level());
    setView("result");
  }, [finished, read, run, rows]);

  if (going) return <Attempts run={run} onTrial={(...t) => saveRun(withTrials(runningCheckup() ?? run, ...t))} onStop={() => setView("intro")} />;
  const done = checkups();
  const last = done.at(-1);
  if (view === "result" && last && !run) return <Outcome c={last} before={done.at(-2) ?? null} onAgain={() => setView("intro")} />;
  if (read && !enoughSolves(rows))
    return (
      <Page title={`Solve ${MIN_SOLVES - rows.length} more first`}>
        <p className="max-w-prose text-[22px] leading-snug text-gray-200">
          The check-up compares what your hands can do with what they do in solves. It needs {MIN_SOLVES} of them, timed with the cube connected.
        </p>
        <button className={`${PRIMARY} self-start`} onClick={() => openTab("solve")}>
          Solve
        </button>
      </Page>
    );
  if (finished) return <Page title="Comparing with your solves" />;

  const start = (go: () => void) => {
    go();
    setView("going");
    if (!cube.connected) void cube.connect();
  };
  const half = run !== null && run.trials.length > 0;
  return (
    <Page title={half ? "Go on with your check-up" : "Is it your hands or your eyes?"}>
      <p className="max-w-prose text-[22px] leading-snug text-gray-200">
        {half
          ? `About ${leftText(run)}. What you have done is kept.`
          : `The check-up takes about ${minutesLeft(null)} minutes. It measures how fast you are when nothing is left to find, and compares that with your solves.`}
      </p>
      {!half && (
        <ol className="flex list-decimal flex-col gap-1 pl-6 text-[18px] text-gray-300 marker:text-gray-500">
          <li>Crosses with closed eyes, planned as long as you like</li>
          <li>Three F2Ls, each again and again until you know it by heart</li>
          <li>Only if your solves call for it: OLLs and PLLs on the screen, each twice</li>
        </ol>
      )}
      <p className="max-w-prose text-[18px] text-gray-300">Best after three easy solves and before today's drills. Once it runs you only need the cube. You can stop at any time and go on later.</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button className={PRIMARY} onClick={() => start(() => (half ? saveRun(resumed(run, Date.now())) : beginCheckup(rows, level())))} disabled={!read && !half}>
          {!read && !half ? "Reading your solves" : `${half ? "Go on" : "Start the check-up"}${cube.connected ? "" : " and connect the cube"}`}
        </button>
        {half && (
          <button className={QUIET} onClick={() => start(() => beginCheckup(rows, level()))} disabled={!read}>
            Start over
          </button>
        )}
        {last && !run && (
          <button className={QUIET} onClick={() => setView("result")}>
            See the one before
          </button>
        )}
      </div>
    </Page>
  );
}

function Page({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 pt-4 pb-10 sm:px-8">
      <h1 className="text-[28px] font-semibold leading-tight text-white">{title}</h1>
      {children}
    </main>
  );
}
