/**
 * The history is in this browser only. Whoever has a history worth losing and
 * has never saved it as a file is told so once (components/HeaderOffer);
 * whatever they answer, that was it. Nobody who saves to GitHub is asked. Settings shows when the last backup was made.
 */

import { solveRecords } from "./db";
import { isLinked } from "./githubLink";

/** An afternoon's solves can be done again; this many can't. */
export const REMIND_AT = 100;
const LAST_KEY = "nact_last_backup";
const ASKED_KEY = "nact_backup_asked";

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Full or refused: at worst it is asked again.
  }
};

/** When a backup was last saved on this browser (epoch ms), or null. */
export const lastBackup = (): number | null => Number(read(LAST_KEY)) || null;
export const noteBackup = (at = Date.now()): void => write(LAST_KEY, String(at));

export const backupReminder = (): boolean => solveRecords.size > REMIND_AT && !isLinked() && !read(ASKED_KEY) && !lastBackup();
export const dismissBackupReminder = (): void => write(ASKED_KEY, "1");

/** The backup as a file in the browser's downloads. */
export async function downloadBackup(): Promise<void> {
  const { buildBackup } = await import("./dbBackup");
  const url = URL.createObjectURL(new Blob([JSON.stringify(await buildBackup())], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `cube-trainer-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  noteBackup();
}
