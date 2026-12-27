/**
 * Solves (a synchronous view of the record database, services/db: IndexedDB
 * with a mirror in memory) and sessions (few and small: localStorage).
 * Saving never throws and never drops older solves: a failed write is tried
 * again and shown by StorageNotice.
 * PURE FUNCTIONS — no React hooks.
 */

import { keep } from "./keep";
import type { SolveRecord, StoredSession } from "../types/solve";
import { solveRecords } from "./db";
import { encodeSolve } from "./dbKinds";
import type { Raw } from "./dbRecords";
import { deleteOrientationTracks } from "./orientationTracks";

/**
 * When a solve ended, if that's a real date: solves saved by builds that took
 * endedAt from the page clock (performance.now(), ms since the tab opened —
 * shown as January 1970) have none; null for those.
 */
export function solveEndedAt(record: { endedAt: number }): number | null {
  return record.endedAt >= 1e12 ? record.endedAt : null;
}
const SESSIONS_KEY = "nact_sessions";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  keep(key, JSON.stringify(value));
}

// ─── Solves ───

/** Every solve, oldest first. The list is the caller's; the records in it are shared and frozen. */
export function getSolves(): SolveRecord[] {
  return solveRecords.all();
}

export function getSolvesForSession(sessionId: string): SolveRecord[] {
  return solveRecords.filter((s) => s.sessionId === sessionId);
}

export function saveSolve(solve: SolveRecord): void {
  solveRecords.add(solve);
}

/** Merge fields into an existing stored solve — used to self-heal legacy records (e.g. backfilling boundary lists added by newer builds, see SolveAnalysis). */
export function patchSolve(id: string, patch: Partial<Omit<SolveRecord, "id">>): void {
  patchSolves(new Map([[id, patch]]));
}

/** Merge fields into several stored solves at once — solves gone meanwhile are skipped. */
export function patchSolves(patches: ReadonlyMap<string, Partial<Omit<SolveRecord, "id">>>): void {
  solveRecords.patch([...patches].map(([id, patch]) => ({ id, set: encodeSolve(patch as Raw) })));
}

export function deleteSolve(id: string): void {
  deleteSolves([id]);
}

export function clearSolvesForSession(sessionId: string): void {
  deleteSolves(getSolvesForSession(sessionId).map((s) => s.id));
}

function deleteSolves(ids: string[]): void {
  const tracks = ids.filter((id) => solveRecords.get(id)?.hasOrientationTrack);
  solveRecords.delete(ids);
  void deleteOrientationTracks(tracks);
}

// ─── Sessions ───

/**
 * Backfills fields that didn't exist on StoredSession before per-session
 * settings were added — sessions created by an older build of this app are
 * still sitting in localStorage without `inputMethod`/`startingStage`.
 * Without this, a legacy session's `startingStage` reads as `undefined`,
 * which fails the `=== "scratch"` check wherever it's used and silently
 * routes every attempt into the manual-setup flow (no scramble ever
 * generated) instead of its original scratch behavior.
 */
function normalizeSession(session: StoredSession): StoredSession {
  return {
    ...session,
    inputMethod: session.inputMethod ?? "cube",
    startingStage: session.startingStage ?? "scratch",
    solveMethod: session.solveMethod ?? "CFOP",
    customInspectionSeconds: session.customInspectionSeconds ?? 15,
    moveCountOnly: session.moveCountOnly ?? false,
  };
}

export function getSessions(): StoredSession[] {
  const raw = readJson<StoredSession[]>(SESSIONS_KEY, []);
  const normalized = raw.map(normalizeSession);
  // Self-heal storage once so a direct localStorage export (SettingsPage's
  // backup) and future reads don't keep tripping over the same legacy gap.
  const changed = normalized.some(
    (s, i) =>
      s.inputMethod !== raw[i].inputMethod ||
      s.startingStage !== raw[i].startingStage ||
      s.solveMethod !== raw[i].solveMethod ||
      s.customInspectionSeconds !== raw[i].customInspectionSeconds ||
      s.moveCountOnly !== raw[i].moveCountOnly
  );
  if (changed) writeJson(SESSIONS_KEY, normalized);
  return normalized;
}

export function saveSession(session: StoredSession): void {
  const sessions = getSessions();
  const idx = sessions.findIndex((s) => s.id === session.id);
  if (idx >= 0) sessions[idx] = session;
  else sessions.push(session);
  writeJson(SESSIONS_KEY, sessions);
}

export function deleteSession(id: string): void {
  writeJson(
    SESSIONS_KEY,
    getSessions().filter((s) => s.id !== id)
  );
}

/** Delete a session and every solve recorded under it — the two are always removed together, there's no orphaned-solve state to preserve. */
export function deleteSessionAndSolves(id: string): void {
  deleteSession(id);
  clearSolvesForSession(id);
}

export function updateSession(id: string, patch: Partial<Omit<StoredSession, "id">>): void {
  const sessions = getSessions();
  const idx = sessions.findIndex((s) => s.id === id);
  if (idx >= 0) {
    sessions[idx] = { ...sessions[idx], ...patch };
    writeJson(SESSIONS_KEY, sessions);
  }
}

/** Create a default session if none exist, return its id. */
export function ensureDefaultSession(): string {
  const sessions = getSessions();
  const existing = sessions.find((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME);
  if (existing) return existing.id;
  const session: StoredSession = {
    id: crypto.randomUUID(),
    name: "Main",
    inspectionMode: "wca",
    customInspectionSeconds: 15,
    inputMethod: "cube",
    startingStage: "scratch",
    solveMethod: "CFOP",
    moveCountOnly: false,
  };
  saveSession(session);
  return session.id;
}

/**
 * Fixed-name session that pasted/reused scrambles are routed into, so they
 * never mix into whichever session is currently active — mirrors the old
 * app's ensureCustomScrambleSession(). Found by name (not a flag) so it
 * round-trips through the plain export/import JSON backup unchanged.
 */
export const CUSTOM_SCRAMBLES_SESSION_NAME = "Custom Scrambles";

export function ensureCustomScramblesSession(): string {
  const existing = getSessions().find((s) => s.name === CUSTOM_SCRAMBLES_SESSION_NAME);
  if (existing) return existing.id;
  const session: StoredSession = {
    id: crypto.randomUUID(),
    name: CUSTOM_SCRAMBLES_SESSION_NAME,
    inspectionMode: "wca",
    customInspectionSeconds: 15,
    inputMethod: "cube",
    startingStage: "scratch",
    solveMethod: "CFOP",
    moveCountOnly: false,
  };
  saveSession(session);
  return session.id;
}
