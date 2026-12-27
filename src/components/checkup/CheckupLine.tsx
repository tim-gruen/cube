/**
 * The check-up on the Coach page: one line, and only when it would answer
 * something. That is when one was begun, when two weeks of practice did not
 * move the day's subject, or when there never was one and no solve proves a
 * weakness. Else it waits under "More about your solves".
 */

import { useSyncExternalStore } from "react";
import { leftText, minutesLeft } from "../../logic/checkup/tasks";
import type { Practised } from "../../logic/coach/review";
import { checkupDue, checkupVersion, latestCheckup, onCheckup, runningCheckup } from "../../services/checkup";
import { openTab } from "../../services/tabNav";
import { QUIET } from "../coach/parts";

const TWO_WEEKS = 14 * 86_400_000;

/** `subject`: what was practised of the day's exercise so far; `proven`: the solves show a weakness. */
export function CheckupLine({ subject, proven }: { subject: Practised | null; proven: boolean }) {
  useSyncExternalStore(onCheckup, checkupVersion);
  const run = runningCheckup();
  const begun = !!run?.trials.length;
  const minutes = `${minutesLeft(null)} minutes`;
  const line = begun
    ? `Your check-up is begun, about ${leftText(run)}.`
    : subject?.stuck && Date.now() - subject.since >= TWO_WEEKS && checkupDue()
      ? `Two weeks of this exercise, and no clear change. A check-up shows whether it is your hands or your eyes, in ${minutes}.`
      : !proven && !latestCheckup()
        ? `Is it your hands or your eyes that hold you back? A check-up shows it, in ${minutes}.`
        : "";
  if (!line) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <p className="max-w-prose text-[15px] leading-snug text-pretty text-gray-300">{line}</p>
      <button className={`${QUIET} max-sm:-ml-3`} onClick={() => openTab("checkup")}>
        {begun ? "Go on with the check-up" : "Open the check-up"}
      </button>
    </div>
  );
}
