/**
 * Merging a backup into the data already here (Settings → Backup → Merge),
 * instead of the import's overwrite: the backup's solves are ADDED.
 *
 * - Sessions: a backup session with the same name as one here ("Main") is
 *   that session — its solves move into it; one with a new name is added.
 * - Solves: one already here (same id) is kept as it is; the rest are added,
 *   their session id mapped as above. The result is in time order (endedAt;
 *   solves saved without a date first, as before).
 * - Trainer attempts: those not here yet (same id) are added
 *   (`newAttempts`).
 * - Check-ups: those not here yet (same id) are added (`mergeCheckups`).
 * - Everything else (settings, cubes, algorithm progress) stays as it is
 *   here — services/dbBackup only writes solves, sessions, attempts and
 *   check-ups, and adds the backup's gyro tracks.
 *
 * Works on the records as stored in the backup, so nothing about a solve's
 * shape is assumed but `id`, `sessionId`, `endedAt`.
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
  /** The added ones of `solves`, in the backup's order. */
  newSolves: S[];
  /** Solves added (not here before). */
  added: number;
  /** Solves skipped: already here. */
  skipped: number;
  /** Solves skipped: not a solve record (no moves / scramble / time) — they would break loading. */
  invalid: number;
  /** Sessions added (no session here had their name). */
  sessionsAdded: number;
}

const areMoves = (v: unknown): boolean => Array.isArray(v) && v.every((m) => !!m && typeof m === "object" && typeof (m as { move?: unknown }).move === "string");

/** What loading a stored solve needs (services/dbKinds): an id, its moves, its scramble, its time. */
export const isSolveRecord = (v: unknown): boolean => {
  const r = v as { id?: unknown; moves?: unknown; scramble?: unknown; timeMs?: unknown } | null;
  return !!r && typeof r === "object" && typeof r.id === "string" && areMoves(r.moves) && typeof r.scramble === "string" && typeof r.timeMs === "number";
};

/** What loading a stored trainer attempt needs. */
export const isAttemptRecord = (v: unknown): boolean => {
  const r = v as { id?: unknown; moves?: unknown; type?: unknown; timeMs?: unknown } | null;
  return !!r && typeof r === "object" && typeof r.id === "string" && areMoves(r.moves) && typeof r.type === "string" && typeof r.timeMs === "number";
};

/** The backup's trainer attempts that are not here yet. */
export function newAttempts<A extends { id: string }>(here: readonly { id: string }[], backup: unknown): A[] {
  const have = new Set(here.map((a) => a.id));
  return (Array.isArray(backup) ? (backup.filter(isAttemptRecord) as A[]) : []).filter((a) => !have.has(a.id) && !!have.add(a.id));
}

/** Those here and the backup's that are not, oldest first. */
export function mergeCheckups<C extends { id: string; at: number }>(here: readonly C[], backup: readonly C[]): C[] {
  const have = new Set(here.map((c) => c.id));
  return [...here, ...backup.filter((c) => !have.has(c.id) && !!have.add(c.id))].sort((a, b) => a.at - b.at);
}

const isArray = <X>(v: unknown): v is X[] => Array.isArray(v);
const dated = (s: StoredLike) => (typeof s.endedAt === "number" && s.endedAt >= 1e12 ? s.endedAt : -Infinity);

/** Which session here each of the others is: the same id, or the same name; a new one is added. */
export function mergeSessions<T extends SessionLike>(here: readonly T[], others: unknown): { sessions: T[]; map: Map<string, string>; added: number } {
  const sessions = [...here];
  const map = new Map<string, string>();
  for (const s of isArray<T>(others) ? others.filter((s) => s && typeof s.id === "string" && typeof s.name === "string") : []) {
    const same = sessions.find((x) => x.id === s.id) ?? sessions.find((x) => x.name === s.name);
    if (!same) sessions.push(s);
    map.set(s.id, same?.id ?? s.id);
  }
  return { sessions, map, added: sessions.length - here.length };
}

export function mergeBackup<S extends StoredLike, T extends SessionLike>(
  current: { solves: S[]; sessions: T[] },
  backup: { solves: unknown; sessions: unknown }
): MergeResult<S, T> {
  const newSolves: S[] = [];
  const all = isArray<unknown>(backup.solves) ? backup.solves : [];
  const inSolves = all.filter(isSolveRecord) as S[];
  const invalid = all.length - inSolves.length;
  const { sessions, map: sessionMap, added: sessionsAdded } = mergeSessions(current.sessions, backup.sessions);

  const have = new Set(current.solves.map((s) => s.id));
  let skipped = 0;
  for (const s of inSolves) {
    if (have.has(s.id)) {
      skipped++;
      continue;
    }
    have.add(s.id);
    newSolves.push(s.sessionId && sessionMap.has(s.sessionId) ? { ...s, sessionId: sessionMap.get(s.sessionId) } : s);
  }
  // Stable: equal keys keep their order.
  const solves = [...current.solves, ...newSolves].sort((a, b) => {
    const da = dated(a);
    const db = dated(b);
    return da === db ? 0 : da < db ? -1 : 1;
  });
  return { solves, sessions, newSolves, added: newSolves.length, skipped, invalid, sessionsAdded };
}
