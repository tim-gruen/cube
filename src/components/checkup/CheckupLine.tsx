/** The check-up on the Coach page: one line, and its page. Offered when there is none or the last is old, else what it found. */

import { useSyncExternalStore } from "react";
import { leftText, minutesLeft } from "../../logic/checkup/tasks";
import { headline } from "../../logic/checkup/words";
import { checkupDue, checkupVersion, latestCheckup, onCheckup, runningCheckup } from "../../services/checkup";
import { openTab } from "../../services/tabNav";
import { FoldLink } from "../coach/parts";

export function CheckupLine() {
  useSyncExternalStore(onCheckup, checkupVersion);
  const run = runningCheckup();
  const last = latestCheckup();
  const line = run?.trials.length
    ? `Begun, about ${leftText(run)}. Go on with it`
    : last && !checkupDue()
      ? headline(last)
      : last
        ? `The last one is over two weeks old. Has practice changed anything? ${minutesLeft(null)} minutes`
        : `Is it your hands or your eyes that hold you back? ${minutesLeft(null)} minutes`;
  return <FoldLink title="Your check-up" line={line} onOpen={() => openTab("checkup")} />;
}
