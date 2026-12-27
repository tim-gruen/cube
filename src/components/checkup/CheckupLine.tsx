/** The check-up on the Coach page: one line. Offered when there is none or the last is old, else what it found. */

import { useSyncExternalStore } from "react";
import { minutesLeft } from "../../logic/checkup/tasks";
import { headline } from "../../logic/checkup/words";
import { checkupDue, checkupVersion, latestCheckup, onCheckup, runningCheckup } from "../../services/checkup";
import { openTab } from "../../services/tabNav";
import { QUIET } from "../coach/parts";

export function CheckupLine() {
  useSyncExternalStore(onCheckup, checkupVersion);
  const run = runningCheckup();
  const last = latestCheckup();
  const [text, button] = run?.trials.length
    ? [`Your check-up is begun, about ${minutesLeft(run)} minutes are left.`, "Go on with it"]
    : last && !checkupDue()
      ? [`Your last check-up: ${headline(last)}.`, "See it"]
      : [last ? "Your last check-up is over two weeks old. Has practice changed anything?" : "Is it your hands or your eyes that hold you back?", `Do the check-up, ${minutesLeft(null)} min`];
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-[15px] text-gray-300" data-testid="checkup-line">
      {text}
      <button className={`${QUIET} max-sm:-ml-3`} onClick={() => openTab("checkup")}>
        {button}
      </button>
    </p>
  );
}
