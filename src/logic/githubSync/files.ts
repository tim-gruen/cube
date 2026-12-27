/**
 * What lies in the user's private repository (docs/coach/16-data.md):
 *
 *   devices/<folder>/state.json          who it is, how much there is, every setting and the coach's plans
 *   devices/<folder>/algorithms.json     the algorithm sets with their times
 *   devices/<folder>/deleted.jsonl       what was deleted there
 *   devices/<folder>/solves/<day>.jsonl  the solves that ended on that day (UTC), a line each
 *   devices/<folder>/tries/<day>.jsonl   the same for the tries of the exercises
 *   devices/<folder>/tracks/<day>.jsonl  how the cube was held in those solves
 *
 * A computer writes only in its own folder, so two can never overwrite each
 * other. A day that is over does not change any more: a save sends today's
 * files and state.json, however long the history is.
 *
 * Pure.
 */

import type { Gone, RecordName, Row } from "../../services/dbRecords";

export const FORMAT = 1;
export const ROOT = "devices/";
const FIRST_DATE = 1e12;
/** So many deleted at once is a session or a history cleared, or a backup restored: that stays with the computer it was done on. */
export const MANY = 20;

export const FOLDER_OF: Record<RecordName, string> = { solves: "solves", attempts: "tries" };
export interface Device {
  /** The name of its folder; never changes. */
  id: string;
  /** For people: "Mac, Chrome". */
  name: string;
}
export interface StateFile {
  v: number;
  device: Device;
  savedAt: string;
  /** The build of the site that wrote it. */
  app: string;
  solves: number;
  tries: number;
  /** When the newest solve or try ended. */
  newest: string | null;
  data: Record<string, unknown>;
}
export interface Deletion extends Gone {
  store: RecordName;
  id: string;
}

// ─── names ───

/** "2026-12-27", in UTC: the same file whatever time zone the computer is in. */
export function dayFile(endedAt: unknown): string {
  // beyond what a date can be: a damaged record is kept all the same
  if (typeof endedAt !== "number" || !(endedAt >= FIRST_DATE) || endedAt > 8e15) return "undated";
  return new Date(endedAt).toISOString().split("T")[0];
}
export function deviceName(userAgent: string): string {
  const os = /iPhone|iPad/.test(userAgent) ? "iPhone or iPad" : /Android/.test(userAgent) ? "Android" : /Mac/.test(userAgent) ? "Mac" : /Windows/.test(userAgent) ? "Windows PC" : /CrOS/.test(userAgent) ? "Chromebook" : /Linux/.test(userAgent) ? "Linux PC" : "Computer";
  const browser = /Edg\//.test(userAgent) ? "Edge" : /OPR\//.test(userAgent) ? "Opera" : /Firefox\//.test(userAgent) ? "Firefox" : /Chrome\//.test(userAgent) ? "Chrome" : /Safari\//.test(userAgent) ? "Safari" : "browser";
  return `${os}, ${browser}`;
}
export const folderName = (name: string, random: string): string => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "computer"}-${random}`;

/** The folder a path lies in; null: not one of ours. */
export const folderOf = (path: string): string | null => (path.startsWith(ROOT) ? (path.slice(ROOT.length).split("/")[0] || null) : null);

/** "owner/name" out of what was typed or pasted; null: it is none. */
export function repoOf(typed: string): string | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(typed.trim());
  return m && !/^\.+$/.test(m[2]) ? `${m[1]}/${m[2]}` : null;
}
/** GitHub's page for a new token, filled in as far as it allows (which repository has to be chosen there). */
export function tokenPage(repo: string | null): string {
  const q = new URLSearchParams({ name: "Cube trainer", description: "Saves my practice data", ...(repo && { target_name: repo.split("/")[0] }), expires_in: "366", contents: "write" });
  return `https://github.com/settings/personal-access-tokens/new?${q}`;
}

// ─── lines ───

const lines = (list: readonly string[]) => list.map((l) => `${l}\n`).join("");
/** The records of a file; a line that can't be read is left out. */
export function parseLines(text: string): Record<string, unknown>[] {
  return text.split("\n").flatMap((l) => {
    if (!l.trim()) return [];
    try {
      const v = JSON.parse(l) as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? [v as Record<string, unknown>] : [];
    } catch {
      return [];
    }
  });
}
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** A file can be damaged or written by hand: what a page could not show does not come in. A field that is missing is an older record. */
export function isSound(r: Record<string, unknown>, store: RecordName): boolean {
  if (typeof r.id !== "string" || !r.id || !isNumber(r.timeMs) || r.timeMs < 0 || !Array.isArray(r.moves)) return false;
  if (r.endedAt !== undefined && !isNumber(r.endedAt)) return false;
  if (r.sessionId !== undefined && typeof r.sessionId !== "string") return false;
  if (["cfop", "roux", "lbl"].some((k) => r[k] !== undefined && !Array.isArray(r[k]))) return false;
  return (r.moves as ({ move?: unknown; relativeMs?: unknown } | null)[]).every((m) => typeof m?.move === "string" && /^[23]?[A-Za-z][w2']{0,3}$/.test(m.move) && (store === "attempts" && m.relativeMs === undefined ? true : isNumber(m.relativeMs)));
}
/** A value a line for each key: readable, and git stores only the lines that change. */
const byKey = (data: Record<string, unknown>, indent = "") => {
  const keys = Object.keys(data).sort();
  return keys.length ? `{\n${keys.map((k) => `${indent}  ${JSON.stringify(k)}: ${JSON.stringify(data[k])}`).join(",\n")}\n${indent}}` : "{}";
};
const isAlgorithms = (key: string) => key.startsWith("alg_") || key === "nact_alg_groups" || key === "nact_logos" || key.startsWith("attack_sessions_");

export interface Local {
  device: Device;
  rows: Record<RecordName, readonly Row[]>;
  deletions: readonly Deletion[];
  /** By solve id. */
  tracks: Readonly<Record<string, string>>;
  /** The settings, taken apart (logic/backupKeys readSettings). */
  data: Record<string, unknown>;
  app: string;
  /** Folders in the repository besides this computer's: what came from one of them is kept there. */
  others: ReadonlySet<string>;
  /** When the last deletion from before this computer was ever connected was; see ownDeletions. */
  unshared?: number;
}
export interface Made {
  /** By path, without state.json: that one goes last. */
  files: Map<string, { text: string; n: number }>;
  state: (savedAt: number) => string;
  solves: number;
  tries: number;
}

/** Whether this computer keeps a record. */
export const isOwn = (r: Pick<Row, "from" | "mine">, others: ReadonlySet<string>): boolean => !r.from || !!r.mine || !others.has(r.from);

/** This computer's folder, as it should be. The same data always gives the same files. */
export function makeFiles({ device, rows, deletions, tracks, data, app, others, unshared }: Local): Made {
  const root = `${ROOT}${device.id}/`;
  const files: Made["files"] = new Map();
  const count = { solves: 0, attempts: 0 };
  let newest = 0;
  for (const store of ["solves", "attempts"] as const) {
    const days = new Map<string, string[]>();
    const held = new Map<string, string[]>();
    const push = (m: Map<string, string[]>, day: string, line: string) => {
      const l = m.get(day);
      if (l) l.push(line);
      else m.set(day, [line]);
    };
    for (const r of [...rows[store]].sort((a, b) => a.seq - b.seq || (a.id < b.id ? -1 : 1))) {
      if (!isOwn(r, others)) continue;
      let endedAt: unknown;
      try {
        endedAt = (JSON.parse(r.json) as { endedAt?: unknown }).endedAt;
      } catch {
        continue; // it can't be shown here either
      }
      const day = dayFile(endedAt);
      if (day !== "undated") newest = Math.max(newest, endedAt as number);
      push(days, day, r.json);
      count[store]++;
      if (store === "solves" && Object.hasOwn(tracks, r.id)) push(held, day, JSON.stringify({ id: r.id, track: tracks[r.id] }));
    }
    for (const [day, list] of days) files.set(`${root}${FOLDER_OF[store]}/${day}.jsonl`, { text: lines(list), n: list.length });
    for (const [day, list] of held) files.set(`${root}tracks/${day}.jsonl`, { text: lines(list), n: list.length });
  }
  const gone = ownDeletions(deletions, unshared);
  if (gone.length) files.set(`${root}deleted.jsonl`, { text: lines(gone.map((d) => JSON.stringify({ store: d.store, id: d.id, at: d.at, ...(d.here && { here: true }) }))), n: gone.length });
  const split = (algs: boolean) => Object.fromEntries(Object.entries(data).filter(([k]) => isAlgorithms(k) === algs));
  const algorithms = split(true);
  if (Object.keys(algorithms).length) files.set(`${root}algorithms.json`, { text: `${byKey(algorithms)}\n`, n: 1 });
  const rest = byKey(split(false), "  ");
  const state = (savedAt: number) => {
    const head: Omit<StateFile, "data"> = { v: FORMAT, device, savedAt: new Date(savedAt).toISOString(), app, solves: count.solves, tries: count.attempts, newest: newest ? new Date(newest).toISOString() : null };
    return `{\n${Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")},\n  "data": ${rest}\n}\n`;
  };
  return { files, state, solves: count.solves, tries: count.attempts };
}

/**
 * What was deleted on this computer (not by another one), in the order it was.
 * Many at once are marked as its own affair. So are several at once from
 * before it was connected (up to `unshared`): older builds did not note that a
 * backup had been restored, and the other computer may have the only copy.
 */
export function ownDeletions(all: readonly Deletion[], unshared = 0): Deletion[] {
  const own = all.filter((d) => !d.from).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const together = new Map<number, number>();
  for (const d of own) together.set(d.at, (together.get(d.at) ?? 0) + 1);
  return own.map((d) => (d.here || together.get(d.at)! > (d.at <= unshared ? 1 : MANY) ? { ...d, here: true } : d));
}
export function readDeletions(text: string): Deletion[] {
  return parseLines(text).flatMap((d): Deletion[] =>
    (d.store === "solves" || d.store === "attempts") && typeof d.id === "string" && typeof d.at === "number" ? [{ store: d.store, id: d.id, at: d.at, ...(d.here === true && { here: true as const }) }] : []
  );
}
export function readState(text: string): StateFile | null {
  try {
    const s = JSON.parse(text) as Partial<StateFile> | null;
    if (!s || typeof s.v !== "number" || typeof s.device?.name !== "string") return null;
    return { ...(s as StateFile), data: s.data && typeof s.data === "object" ? s.data : {} };
  } catch {
    return null;
  }
}

/** The name git gives a file with this text. */
export async function gitSha(text: string): Promise<string> {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
