/**
 * Cache of every solve's insight facts (logic/insights/facts.ts) — so the
 * per-solve verdict can compare with earlier solves without recomputing
 * their facts (solveCases replays each one).
 *
 * localStorage key `nact_solve_insights`: { v, stages, algs, facts: { [solveId]: SolveFacts } }.
 * Only facts are stored (with the solver's F2L pair efficiency once it was
 * worked out, `SolveFacts.pairs` — optional, so no version bump: the pair
 * format's own version is in its key); baselines and verdicts are recomputed
 * from them whenever shown. A cache, nothing more: not in the backups, safe to delete
 * at any time (the facts are recomputed in the background).
 *
 * - Dropped whole when INSIGHTS_VERSION, STAGES_VERSION or the user's
 *   algorithm sets (`algs`, a fingerprint of the OLL / PLL / F2L / AF2L
 *   algorithm lists the facts compare with) change.
 * - Capped by size (MAX_CHARS of JSON, the newest solves kept): it shares
 *   localStorage's quota with the solve history. If saving a solve still hits
 *   the quota, solveStore clears this key first (`clearStoredFacts`) before
 *   it drops any solve.
 * - The cap applies to what is written, not to memory: facts computed this
 *   sitting stay in memory.
 * - Written debounced; every storage failure is swallowed here (memory keeps
 *   working). After a write fails twice, storage is left alone for the rest
 *   of the sitting.
 *
 * PURE FUNCTIONS — no React hooks.
 */

import { INSIGHTS_VERSION, type SolveFacts } from "../logic/insights/types";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";
import { getSubgroupCases } from "./algGroupRegistry";
import { loadAlgGroup } from "./algorithmStore";

export const INSIGHTS_KEY = "nact_solve_insights";
/** About 140 solves' facts (≈ 2.1 K characters each): a small share of the ~5 M origin quota. */
export const MAX_CHARS = 300_000;
const WRITE_DELAY_MS = 1000;

interface Stored {
  v: number;
  stages: number;
  algs: string;
  facts: Record<string, SolveFacts>;
}

let memory: Map<string, SolveFacts> | null = null;
let algsOfMemory = "";
let timer: ReturnType<typeof setTimeout> | null = null;
let storageDisabled = false;

/** FNV-1a over the algorithm lists the facts compare with (case.done, the algorithm comparison). */
export function algsFingerprint(): string {
  let h = 0x811c9dc5;
  const add = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  const lists = [
    () => loadAlgGroup("oll"),
    () => loadAlgGroup("pll"),
    () => getSubgroupCases("f2l", "front-right"),
    () => getSubgroupCases("advanced-f2l", "front-right"),
  ];
  for (const load of lists) {
    try {
      for (const c of load()) add(`${c.name}:${c.algList.map((a) => a.alg).join("|")};`);
    } catch {
      add("?");
    }
    add("/");
  }
  return (h >>> 0).toString(36);
}

/** The minimal shape the engine reads; anything else is dropped (N9). */
function wellFormed(f: unknown): f is SolveFacts {
  const x = f as SolveFacts;
  return (
    !!x &&
    x.v === INSIGHTS_VERSION &&
    typeof x.id === "string" &&
    typeof x.timeMs === "number" &&
    typeof x.endedAt === "number" &&
    typeof x.population === "string" &&
    Array.isArray(x.units) &&
    Array.isArray(x.mistakes) &&
    !!x.budget &&
    !!x.budget.idle
  );
}

function load(): Map<string, SolveFacts> {
  if (memory) return memory;
  memory = new Map();
  algsOfMemory = algsFingerprint();
  try {
    const raw = localStorage.getItem(INSIGHTS_KEY);
    if (raw) {
      const stored = JSON.parse(raw) as Stored;
      if (stored && stored.v === INSIGHTS_VERSION && stored.stages === STAGES_VERSION && stored.algs === algsOfMemory && stored.facts) {
        for (const [id, f] of Object.entries(stored.facts))
          if (wellFormed(f) && f.id === id) {
            // a malformed pair entry: dropped, worked out again when shown
            if (f.pairs !== undefined && !(typeof f.pairs?.key === "string" && Array.isArray(f.pairs.list))) delete f.pairs;
            memory.set(id, f);
          }
      } else localStorage.removeItem(INSIGHTS_KEY);
    }
  } catch {
    // unreadable / unavailable: start empty
  }
  return memory;
}

/** The newest facts whose JSON fits in `maxChars` (newest first). */
export function newestWithin(list: Iterable<SolveFacts>, maxChars: number): { facts: SolveFacts[]; json: string } {
  const all = [...list].sort((a, b) => b.endedAt - a.endedAt);
  const parts: string[] = [];
  const kept: SolveFacts[] = [];
  let size = 64; // the header
  for (const f of all) {
    const part = `${JSON.stringify(f.id)}:${JSON.stringify(f)}`;
    if (size + part.length + 1 > maxChars) break;
    size += part.length + 1;
    parts.push(part);
    kept.push(f);
  }
  const json = `{"v":${INSIGHTS_VERSION},"stages":${STAGES_VERSION},"algs":${JSON.stringify(algsOfMemory)},"facts":{${parts.join(",")}}}`;
  return { facts: kept, json };
}

/** Write now (normally debounced). */
export function flushFacts(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!memory || storageDisabled) return;
  const first = newestWithin(memory.values(), MAX_CHARS);
  try {
    localStorage.setItem(INSIGHTS_KEY, first.json);
  } catch {
    // quota: the newer half, once; then leave storage alone (memory keeps working)
    try {
      localStorage.setItem(INSIGHTS_KEY, newestWithin(first.facts, Math.floor(first.json.length / 2)).json);
    } catch {
      storageDisabled = true;
      try {
        localStorage.removeItem(INSIGHTS_KEY);
      } catch {
        // nothing more to do
      }
    }
  }
}

function scheduleWrite(): void {
  if (storageDisabled) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flushFacts, WRITE_DELAY_MS);
}

export function getFacts(id: string): SolveFacts | undefined {
  return load().get(id);
}

/** Memory now, storage debounced. */
export function putFacts(f: SolveFacts): void {
  load().set(f.id, f);
  scheduleWrite();
}

/** Keep the solver's pair efficiency with a solve's cached facts (only if they are cached: a shared or stale solve's are not). */
export function attachPairs(id: string, pairs: NonNullable<SolveFacts["pairs"]>): void {
  const m = load();
  const f = m.get(id);
  if (!f || f.pairs?.key === pairs.key) return;
  m.set(id, { ...f, pairs });
  scheduleWrite();
}

/** Remove the entries of solves that no longer exist. */
export function pruneFacts(keep: ReadonlySet<string>): void {
  const m = load();
  let changed = false;
  for (const id of [...m.keys()])
    if (!keep.has(id)) {
      m.delete(id);
      changed = true;
    }
  if (changed) scheduleWrite();
}

/** The user's algorithm sets changed since the facts were computed: forget them all (code review S3). True if dropped. */
export function revalidateFacts(): boolean {
  load();
  const now = algsFingerprint();
  if (now === algsOfMemory) return false;
  clearFacts();
  algsOfMemory = now;
  return true;
}

export function clearFacts(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  memory = new Map();
  algsOfMemory = algsFingerprint();
  try {
    localStorage.removeItem(INSIGHTS_KEY);
  } catch {
    // unavailable: memory is cleared anyway
  }
}

/**
 * The solve history needs the room (solveStore, on a quota error): remove the
 * stored copy and stop writing it this sitting. Memory keeps working.
 */
export function clearStoredFacts(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  storageDisabled = true;
  try {
    localStorage.removeItem(INSIGHTS_KEY);
  } catch {
    // nothing more to do
  }
}

/** Forget the memory copy; the next read loads storage again (tests, another tab's import). */
export function reloadFacts(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  memory = null;
  storageDisabled = false;
}
