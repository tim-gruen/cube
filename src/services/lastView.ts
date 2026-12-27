/**
 * Where you were on a tab — the practice/attack group (and folder), the
 * Academy lesson and step — so leaving the tab and coming back (or reloading)
 * puts you back there instead of on the default. Pages unmount when you
 * switch tabs, so this can't live in component state.
 *
 * Everything read back is validated against what exists NOW: a group or
 * subgroup that was deleted since (or an Attack subgroup that is no longer
 * Attack-enabled) is ignored and the page falls back to its default.
 */

import { ACADEMY_LESSONS } from "../data/academy";
import type { StoredSession } from "../types/solve";
import { getGroupMeta, isAttackAvailable } from "./algGroupRegistry";
import { CUSTOM_SCRAMBLES_SESSION_NAME } from "./solveStore";

export const PRACTICE_VIEW_KEY = "nact_last_view_practice";
export const ATTACK_VIEW_KEY = "nact_last_view_attack";
export const ACADEMY_VIEW_KEY = "nact_last_view_academy";

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable/full — the view just won't be remembered.
  }
}

// ─── group + subgroup (Drill Algorithms, Time Attack) ───

export interface GroupView {
  group: string;
  /** The open folder, if the group has subgroups and one was open. */
  subgroup: string | null;
}

export function loadGroupView(key: string, options: { attackOnly?: boolean } = {}): GroupView | null {
  const raw = readJson(key) as { group?: unknown; subgroup?: unknown } | null;
  if (!raw || typeof raw.group !== "string") return null;
  const meta = getGroupMeta(raw.group);
  if (!meta || (options.attackOnly && !isAttackAvailable(meta))) return null;
  let subgroup: string | null = null;
  if (typeof raw.subgroup === "string" && meta.hasSubgroups) {
    const found = meta.subgroups?.find((s) => s.id === raw.subgroup);
    if (found && (!options.attackOnly || found.availableInAttack === true)) subgroup = found.id;
  }
  return { group: meta.id, subgroup };
}

export function saveGroupView(key: string, group: string, subgroup: string | null): void {
  writeJson(key, { group, subgroup });
}

// ─── the session of the Solve page ───

export const SOLVE_VIEW_KEY = "nact_last_view_solve";
/** What the coach's timed solves can be counted from (services/coachData coachSolves). */
const isCounted = (s: StoredSession) => s.solveMethod === "CFOP" && !s.moveCountOnly;

/**
 * The session solves went to last. Forgotten, they would go to the first one
 * without a word after every look at another page. `counted`: solves of the
 * coach are under way, so one they count in, if there is any. Pasted scrambles
 * have a session of their own: nobody goes on in it by chance.
 */
export function loadSolveSession(sessions: readonly StoredSession[], counted: boolean): string {
  const own = sessions.filter((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME);
  const raw = readJson(SOLVE_VIEW_KEY);
  const last = own.find((s) => s.id === raw) ?? own[0] ?? sessions[0];
  return counted ? sessionForCoach(sessions, last.id) : last.id;
}

/** Where the coach's solves go when `current` is on show: there, unless none of them would count. */
export function sessionForCoach(sessions: readonly StoredSession[], current: string): string {
  const fits = sessions.filter((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME && isCounted(s));
  return fits.some((s) => s.id === current) ? current : (fits[0]?.id ?? current);
}

export function saveSolveSession(id: string): void {
  writeJson(SOLVE_VIEW_KEY, id);
}

// ─── Academy lesson + step ───

export interface AcademyView {
  lesson: string;
  step: string;
}

export function loadAcademyView(): AcademyView | null {
  const raw = readJson(ACADEMY_VIEW_KEY) as { lesson?: unknown; step?: unknown } | null;
  if (!raw || typeof raw.lesson !== "string" || typeof raw.step !== "string") return null;
  const lesson = ACADEMY_LESSONS.find((l) => l.id === raw.lesson);
  const step = lesson?.steps.find((s) => s.id === raw.step);
  return lesson && step ? { lesson: lesson.id, step: step.id } : null;
}

export function saveAcademyView(lesson: string, step: string): void {
  writeJson(ACADEMY_VIEW_KEY, { lesson, step });
}
