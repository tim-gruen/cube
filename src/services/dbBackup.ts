/**
 * Backup (Settings → Backup): one JSON file, `{ [localStorage key]: value }`.
 *
 * Solves and trainer attempts live in the record database now (services/db),
 * but in the file they keep their old keys (`nact_solves`,
 * `nact_trainer_attempts`) and shapes. So an old backup imports here, and a
 * backup made here imports into older builds, as long as it fits in their
 * localStorage (about 5 M characters): a longer history does not, and their
 * import then fails. The solves' gyro tracks (services/orientationTracks)
 * travel under a key of their own, which builds that don't know it ignore.
 */

import { mergeBackup, newAttempts } from "../logic/backupMerge";
import { migrateAlgorithmStorage, resetAlgorithmStorageMigration } from "./algGroupRegistry";
import { attemptRecords, recordDb, solveRecords } from "./db";
import { type RecordName, isQuotaError } from "./dbRecords";
import { clearStoredFacts } from "./insightStore";
import { ORIENTATION_BACKUP_KEY, allOrientationTracks, clearOrientationTracks, importOrientationTracks, pruneOrientationTracks } from "./orientationTracks";
import { getSessions } from "./solveStore";
import { resetSolveTracks } from "./solveTracks";

const SOLVES = solveRecords.kind.legacyKey;
const ATTEMPTS = attemptRecords.kind.legacyKey;
const SESSIONS = "nact_sessions";

/** The localStorage keys a backup holds. */
const KEY_PREFIXES = [
  SESSIONS,
  "alg_group_",
  "alg_subgroup_",
  "attack_sessions_",
  "nact_alg_groups",
  "nact_cube_look",
  "nact_cubes",
  "nact_bld_times",
  "nact_turn_arrows",
  "nact_gyro",
  "nact_rotations",
  "nact_move_reading",
  "nact_logos",
  // the coach's goal and practised plans (services/coachPlan); older builds skip it
  "nact_coach",
  "nact_lookahead",
  // the trainers' settings and levels, the focus set and its marks, what was said about the solves, the other blindfold times
  "nact_trainers",
  "nact_focus_set",
  "nact_focus_marks",
  "nact_solve_feedback",
  "nact_bld_letter_times",
  "nact_bld_setup_times",
];
const isBackupKey = (key: string) => KEY_PREFIXES.some((p) => key.startsWith(p));

type Backup = Record<string, unknown>;

export async function buildBackup(): Promise<Backup> {
  const data: Backup = {};
  // The history from memory, so it is complete even if storage is failing (that is when a backup matters most).
  const solves = solveRecords.portable();
  const attempts = attemptRecords.portable();
  if (solves.length) data[SOLVES] = solves;
  if (attempts.length) data[ATTEMPTS] = attempts;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !isBackupKey(key)) continue;
    try {
      data[key] = JSON.parse(localStorage.getItem(key) ?? "null");
    } catch {
      // skip unparsable entries
    }
  }
  const tracks = await allOrientationTracks();
  if (Object.keys(tracks).length > 0) data[ORIENTATION_BACKUP_KEY] = tracks;
  return data;
}

function parseBackup(text: string): Backup {
  const data = JSON.parse(text) as unknown;
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new SyntaxError("not a backup");
  for (const key of [SOLVES, ATTEMPTS, SESSIONS]) if (key in data && !Array.isArray((data as Backup)[key])) throw new SyntaxError(`${key} is not a list`);
  return data as Backup;
}

/** Full: the insight cache (it rebuilds itself) makes way, once. */
function write(key: string, value: unknown): void {
  const json = JSON.stringify(value);
  try {
    localStorage.setItem(key, json);
  } catch (err) {
    if (!isQuotaError(err)) throw err;
    clearStoredFacts();
    localStorage.setItem(key, json);
  }
}

async function takeTracks(data: Backup): Promise<void> {
  await importOrientationTracks(data[ORIENTATION_BACKUP_KEY]);
  // Tracks of solves no longer there. Not while part of the history can't be seen: those would all go.
  if (recordDb.complete()) await pruneOrientationTracks(new Set(solveRecords.all().map((s) => s.id)));
  resetSolveTracks();
}

/** What the backup has replaces what is here, key by key, all or nothing: if something does not fit, nothing has changed. */
export async function importBackup(text: string): Promise<{ invalid: number }> {
  const data = parseBackup(text);
  const records: Partial<Record<RecordName, unknown[]>> = {};
  let invalid = 0;
  for (const { kind } of [solveRecords, attemptRecords]) {
    const list = data[kind.legacyKey] as unknown[] | undefined;
    if (!list) continue;
    const good = list.filter(kind.valid);
    // A file of something else must not empty the history.
    if (list.length && !good.length) throw new SyntaxError(`${kind.legacyKey}: no readable record`);
    invalid += list.length - good.length;
    records[kind.name] = good;
  }
  // The history last: it is one transaction, and these can be put back.
  const before = new Map<string, string | null>();
  try {
    for (const [key, value] of Object.entries(data)) {
      if (!isBackupKey(key)) continue;
      before.set(key, localStorage.getItem(key));
      write(key, value);
    }
    await recordDb.importRecords(records, "replace");
  } catch (err) {
    for (const key of before.keys()) localStorage.removeItem(key);
    for (const [key, value] of before) if (value !== null) localStorage.setItem(key, value);
    throw err;
  }
  await takeTracks(data);
  // A backup from before built-in sets became read-only: move it to the current storage.
  resetAlgorithmStorageMigration();
  migrateAlgorithmStorage();
  return { invalid };
}

export interface MergeCounts {
  added: number;
  skipped: number;
  invalid: number;
  sessionsAdded: number;
  attemptsAdded: number;
}

/**
 * The backup's solves, trainer attempts and gyro tracks are added to the ones
 * here (logic/backupMerge: a session of the same name is taken as this one);
 * every other key here stays.
 */
export async function mergeBackupFile(text: string): Promise<MergeCounts> {
  const data = parseBackup(text);
  const sessions = getSessions();
  const sessionsRaw = localStorage.getItem(SESSIONS);
  const r = mergeBackup({ solves: solveRecords.all() as { id: string }[], sessions }, { solves: data[SOLVES], sessions: data[SESSIONS] });
  const attempts = newAttempts(attemptRecords.all(), data[ATTEMPTS]);
  // Sessions first: no solve may ever point at one that is not there. Put back if the solves don't fit.
  if (r.sessionsAdded) write(SESSIONS, r.sessions);
  try {
    await recordDb.importRecords({ solves: r.newSolves, attempts }, "merge");
  } catch (err) {
    if (r.sessionsAdded) {
      if (sessionsRaw === null) localStorage.removeItem(SESSIONS);
      else localStorage.setItem(SESSIONS, sessionsRaw);
    }
    throw err;
  }
  await takeTracks(data);
  return { added: r.added, skipped: r.skipped, invalid: r.invalid, sessionsAdded: r.sessionsAdded, attemptsAdded: attempts.length };
}

/** Every solve and session, with their gyro tracks and the old localStorage copy. */
export async function clearSolveHistory(): Promise<void> {
  localStorage.removeItem(SESSIONS);
  await solveRecords.clear();
  if (recordDb.complete()) await clearOrientationTracks();
  resetSolveTracks();
}

/** Every trainer attempt, with the old localStorage copy. */
export const clearTrainerHistory = (): Promise<void> => attemptRecords.clear();
