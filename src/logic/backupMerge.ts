/**
 * Merging a backup into the data already here (Settings → Backup → Merge),
 * instead of the import's overwrite: the backup's solves are ADDED.
 *
 * - Sessions: a backup session with the same name as one here ("Main") is
 *   that session — its solves move into it; one with a new name is added.
 * - Solves: one already here (same id) is kept as it is; the rest are added,
 *   their session id mapped as above. The result is in time order (endedAt;
 *   solves saved without a date first, as before).
 * - Everything else (settings, cubes, algorithm progress, trainer history)
 *   stays as it is here — SettingsPage only writes solves and sessions, and
 *   adds the backup's gyro tracks.
 *
 * Works on the records as stored (the backup is a dump of localStorage), so
 * nothing about a solve's shape is assumed but `id`, `sessionId`, `endedAt`.
 *
 * PURE FUNCTIONS.
 */

interface StoredLike {
  id: string;
  sessionId?: string;
  endedAt?: number;
}
interface SessionLike {
  id: string;
  name: string;
}

export interface MergeResult<S extends StoredLike, T extends SessionLike> {
  solves: S[];
  sessions: T[];
  /** Solves added (not here before). */
  added: number;
  /** Solves skipped: already here. */
  skipped: number;
  /** Solves skipped: not a solve record (no moves / scramble / time) — they would break loading. */
  invalid: number;
  /** Sessions added (no session here had their name). */
  sessionsAdded: number;
}

/** What loading a stored solve needs (solveStore hydrateSolve): an id, its moves, its scramble, its time. */
const isSolveRecord = (v: unknown): boolean => {
  const r = v as { id?: unknown; moves?: unknown; scramble?: unknown; timeMs?: unknown; timerStartedAt?: unknown } | null;
  return !!r && typeof r === "object" && typeof r.id === "string" && Array.isArray(r.moves) && typeof r.scramble === "string" && typeof r.timeMs === "number";
};

const isArray = <X>(v: unknown): v is X[] => Array.isArray(v);
const dated = (s: StoredLike) => (typeof s.endedAt === "number" && s.endedAt >= 1e12 ? s.endedAt : -Infinity);

export function mergeBackup<S extends StoredLike, T extends SessionLike>(
  current: { solves: S[]; sessions: T[] },
  backup: { solves: unknown; sessions: unknown }
): MergeResult<S, T> {
  const solves = [...current.solves];
  const sessions = [...current.sessions];
  const all = isArray<unknown>(backup.solves) ? backup.solves : [];
  const inSolves = all.filter(isSolveRecord) as S[];
  const invalid = all.length - inSolves.length;
  const inSessions = isArray<T>(backup.sessions) ? backup.sessions.filter((s) => s && typeof s.id === "string") : [];

  const sessionMap = new Map<string, string>();
  let sessionsAdded = 0;
  for (const s of inSessions) {
    const same = sessions.find((x) => x.id === s.id) ?? sessions.find((x) => x.name === s.name);
    if (same) sessionMap.set(s.id, same.id);
    else {
      sessions.push(s);
      sessionMap.set(s.id, s.id);
      sessionsAdded++;
    }
  }

  const have = new Set(solves.map((s) => s.id));
  let added = 0;
  let skipped = 0;
  for (const s of inSolves) {
    if (have.has(s.id)) {
      skipped++;
      continue;
    }
    have.add(s.id);
    solves.push(s.sessionId && sessionMap.has(s.sessionId) ? { ...s, sessionId: sessionMap.get(s.sessionId) } : s);
    added++;
  }
  // Stable: equal keys keep their order.
  solves.sort((a, b) => {
    const da = dated(a);
    const db = dated(b);
    return da === db ? 0 : da < db ? -1 : 1;
  });
  return { solves, sessions, added, skipped, invalid, sessionsAdded };
}
