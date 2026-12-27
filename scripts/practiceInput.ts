/** What the scripts read: a backup of the app's settings, as one object (services/dbBackup). DEV ONLY. */
import { existsSync, readFileSync, statSync } from "node:fs";

export interface Input {
  /** The complete backup format: `{ [key]: value }`. */
  backup: Record<string, unknown>;
  /** Which computer it is from; null: the file does not say. */
  device: string | null;
  from: string;
}

export function readInput(path: string): Input {
  if (!existsSync(path)) throw new Error(`There is no file ${path}.`);
  if (statSync(path).isDirectory()) throw new Error(`${path} is a folder; a backup file is wanted.`);
  const backup = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")) as Record<string, unknown>;
  if (!backup || typeof backup !== "object" || Array.isArray(backup)) throw new Error(`${path} is not a backup.`);
  return { backup, device: null, from: path };
}
