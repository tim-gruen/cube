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
import { CHECKUP_KEY, mergedCheckups } from "./checkup";
import { clearStoredFacts } from "./insightStore";
import { ORIENTATION_BACKUP_KEY, allOrientationTracks, clearOrientationTracks, importOrientationTracks, pruneOrientationTracks } from "./orientationTracks";
import { getSessions } from "./solveStore";
import { resetSolveTracks } from "./solveTracks";
import type { StoredSession } from "../types/solve";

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
  "nact_voice",
  "nact_lookahead",
  // the check-ups (services/checkup)
  "nact_checkup",
  // the trainers' settings and levels, the focus set and its marks, what was said about the solves, the other blindfold times
  "nact_trainers",
  "nact_focus_set",
  "nact_focus_marks",
  "nact_solve_feedback",
  "nact_bld_letter_times",
  "nact_bld_setup_times",
  // the blindfold letter schemes and buffers, a lesson's chosen algorithms, the order of a time attack, which sets follow the centres, the versus names
  "nact_bld_letters",
  "nact_bld_setups",
  "nact_bld_mode",
  "nact_academy_selected",
  "nact_attack_order_",
  "nact_centers_tracking_",
  "nact_versus_",
];
/** Its name starts others too. */
const BLD = "nact_bld";
/** Kept as a bare word, not as JSON. */
const WORD_KEYS = ["nact_trainers_step", "nact_turn_arrows_shape", "nact_bld_mode", "nact_versus_mode"];
const isBackupKey = (key: string) => key === BLD || KEY_PREFIXES.some((p) => key.startsWith(p));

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
    if (WORD_KEYS.includes(key)) {
      data[key] = localStorage.getItem(key);
      continue;
    }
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
  // Any other file of ours or of another program: nothing would come of it, and it would be called restored.
  if (!Object.keys(data).some((key) => key === SOLVES || key === ATTEMPTS || isBackupKey(key))) throw new SyntaxError("nothing of a backup in it");
  return data as Backup;
}

/** How many solves and trainer attempts a backup holds; null: none are in it, so restoring it leaves those here alone. */
export function backupContents(text: string): { solves: number | null; attempts: number | null } {
  const data = parseBackup(text);
  const many = (key: string) => (key in data ? (data[key] as unknown[]).length : null);
  return { solves: many(SOLVES), attempts: many(ATTEMPTS) };
}

const isSession = (v: unknown): v is StoredSession => {
  const s = v as Partial<StoredSession> | null;
  return !!s && typeof s === "object" && typeof s.id === "string" && typeof s.name === "string";
};

/**
 * The sessions to put in place of those here: the backup's. If it brings no
 * solves, those here stay, and with them their sessions: without one a solve
 * is on no page.
 */
function sessionsFor(data: Backup): StoredSession[] {
  const list = data[SESSIONS] as unknown[];
  const good = list.filter(isSession);
  if (list.length && !good.length) throw new SyntaxError(`${SESSIONS}: no readable session`);
  if (SOLVES in data) return good;
  const used = new Set(solveRecords.all().map((s) => s.sessionId));
  return [...good, ...getSessions().filter((s) => used.has(s.id) && !good.some((g) => g.id === s.id))];
}

/** Full: the insight cache (it rebuilds itself) makes way, once. */
function write(key: string, value: unknown): void {
  const json = WORD_KEYS.includes(key) ? String(value) : JSON.stringify(value);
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
  if (SESSIONS in data) data[SESSIONS] = sessionsFor(data);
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
 * The backup's solves, trainer attempts, check-ups and gyro tracks are added to the ones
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
  const checked = mergedCheckups(data[CHECKUP_KEY]);
  if (checked) write(CHECKUP_KEY, checked);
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
