/**
 * What the app itself has to say, one thing at a time and never in the way:
 * a word in the header, only between attempts (services/attemptState). It
 * opens on a click; nothing happens by itself. In this order:
 *
 *  - a new version is there. It used to cover the whole page at once, in the
 *    middle of a solve. The running version keeps working (components/LazyPage).
 *  - the built-in algorithms changed.
 *  - saving to GitHub has stopped, and only the user can put it right.
 *  - the solves were never backed up: asked once, and never again.
 *
 * On a phone the header has no room for a word: the gear gets a mark, and
 * what there is to say stands on top of its menu (components/SettingsMenu).
 */

import { useEffect, useState } from "react";
import { REMIND_AT, backupReminder, dismissBackupReminder, downloadBackup } from "../services/backupReminder";
import { useAlgorithmDataVersionCheck, acknowledgeAlgorithmDataVersion } from "../hooks/useAlgorithmDataVersionCheck";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { useVersionCheck } from "../hooks/useVersionCheck";
import { watchBetweenAttempts } from "../services/attemptState";
import { linkBroken, readLink, troubleText } from "../services/githubLink";
import { openTab } from "../services/tabNav";
import { HeaderMenu } from "./HeaderMenu";

const DO = "min-h-11 rounded-lg bg-gray-100 px-4 text-[16px] font-semibold text-gray-950 hover:bg-white";
const LATER = "min-h-11 rounded-lg px-3 text-[16px] text-gray-300 hover:bg-white/5 hover:text-white";

export interface Offer {
  label: string;
  text: string;
  yes: string;
  onYes: () => void | Promise<void>;
  no: string;
  onNo?: () => void;
}

/** What there is to say now, and `answered` for when it was. */
export interface OpenOffer {
  offer: Offer;
  answered: () => void;
}

async function resetBuiltIns() {
  const { listGroups, resetBuiltInGroup } = await import("../services/algGroupRegistry");
  for (const g of listGroups()) if (g.isBuiltIn) resetBuiltInGroup(g.id);
  acknowledgeAlgorithmDataVersion();
  location.reload();
}

export function useOffer(): OpenOffer | null {
  const update = useVersionCheck();
  const newAlgorithms = useAlgorithmDataVersionCheck();
  const cube = useSmartCubeConnection();
  const [between, setBetween] = useState(false);
  const [backup, setBackup] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [answered, setAnswered] = useState<string[]>([]);
  useEffect(
    () =>
      watchBetweenAttempts((b) => {
        setBetween(b);
        if (!b) return;
        setBackup(backupReminder());
        setUnsaved(linkBroken());
      }),
    []
  );
  const answer = (label: string) => setAnswered((a) => [...a, label]);

  const offers: Offer[] = [];
  if (update)
    offers.push({
      label: "New version",
      text: `Loading it takes a moment.${cube?.connected ? " The cube has to be connected again after that." : ""} Your solves stay as they are.`,
      yes: "Load it now",
      onYes: () => location.reload(),
      no: "Later",
    });
  if (newAlgorithms)
    offers.push({
      label: "New algorithms",
      text: "Some of the built-in algorithm sets have changed. Your progress and times are kept. If you would rather learn the new sets from the start, the progress on all built-in sets is cleared.",
      yes: "Keep my progress",
      onYes: acknowledgeAlgorithmDataVersion,
      no: "Clear it and start again",
      onNo: () => void (confirm("Clear your progress on all built-in algorithm sets? This cannot be undone.") && resetBuiltIns()),
    });
  const trouble = unsaved ? readLink()?.trouble : null;
  if (trouble)
    offers.push({
      label: "Not saved to GitHub",
      text: `${troubleText(trouble)} Your solves are still in this browser.`,
      yes: "Open Settings",
      onYes: () => openTab("settings"),
      no: "Later",
    });
  if (backup)
    offers.push({
      label: "Back up your solves",
      text: `You have more than ${REMIND_AT} solves, and they are only in this browser. If its data is cleared, they are gone. Save them as a file. You can do that at any time in Settings.`,
      yes: "Save a backup",
      onYes: downloadBackup,
      no: "No, thanks",
      onNo: dismissBackupReminder,
    });

  const offer = offers.find((o) => !answered.includes(o.label));
  if (!between || !offer || cube?.link === "held") return null;
  return { offer, answered: () => answer(offer.label) };
}

/** The text and its two answers. */
export function OfferPanel({ open: { offer, answered }, close }: { open: OpenOffer; close: () => void }) {
  return (
    <>
      <p className="text-[16px] leading-snug text-gray-200">{offer.text}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          className={DO}
          onClick={async () => {
            close();
            try {
              await offer.onYes();
              answered();
            } catch {
              // Not for the console alone: whoever wanted a backup must not think there is one.
              alert("That did not work. Reload the page and try again.");
            }
          }}
        >
          {offer.yes}
        </button>
        <button
          className={LATER}
          onClick={() => {
            close();
            offer.onNo?.();
            // "Later" is for this visit: nobody is asked twice.
            answered();
          }}
        >
          {offer.no}
        </button>
      </div>
    </>
  );
}

export function HeaderOffer({ open }: { open: OpenOffer }) {
  return (
    <HeaderMenu
      key={open.offer.label}
      kind="dialog"
      label={open.offer.label}
      className="inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-[15px] font-medium text-gray-300 underline decoration-gray-600 underline-offset-4 hover:text-white"
      panelClassName="w-96 p-4"
    >
      {(close) => <OfferPanel open={open} close={close} />}
    </HeaderMenu>
  );
}
