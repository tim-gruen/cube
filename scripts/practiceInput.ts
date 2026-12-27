/**
 * What the scripts read, as one object in the app's backup format
 * (services/dbBackup): a backup saved in the settings, or the folder
 * scripts/pull-data.ts has fetched from GitHub (docs/coach/16-data.md), with
 * the solves of all computers in one. DEV ONLY.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { mergeSessions } from "../src/logic/backupMerge";
import { dayOf } from "../src/logic/coach/goal";
import { FOLDER_OF, FORMAT, type StateFile, parseLines, readDeletions, readState } from "../src/logic/githubSync/files";
import { ATTEMPT_KIND, SOLVE_KIND } from "../src/services/dbKinds";
import type { Raw, RecordName } from "../src/services/dbRecords";
import { ORIENTATION_BACKUP_KEY } from "../src/services/orientationTracks";

export const DATA_DIR = "C:/Projects/cube-data";

export interface Input {
  /** The complete backup format: `{ [key]: value }`. */
  backup: Record<string, unknown>;
  /** Which computer the plans and settings are from; null: the file does not say. */
  device: string | null;
  /** By solve and try: the computer it was done on. Empty: not known. */
  doneOn: Map<string, string>;
  /** Computers with a plan of their own that day. */
  otherPlans: string[];
}

export interface Computer {
  folder: string;
  name: string;
  state: StateFile;
  algorithms: Record<string, unknown>;
  records: Record<RecordName, Raw[]>;
  tracks: Raw[];
  /** `store:id` of what was deleted there and is meant for all. */
  deleted: Set<string>;
}

/** The computers in a pulled folder, the one used last first. */
export function readComputers(dir: string): Computer[] {
  const root = join(dir, "devices");
  if (!existsSync(root)) return [];
  const text = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
  return readdirSync(root)
    .flatMap((folder): Computer[] => {
      const at = join(root, folder);
      const state = readState(text(join(at, "state.json")));
      if (!state) return [];
      if (state.v > FORMAT) throw new Error(`${state.device.name} was saved by a newer version of the site: this checkout is too old.`);
      const all = (kind: string) => (existsSync(join(at, kind)) ? readdirSync(join(at, kind)).filter((f) => f.endsWith(".jsonl")).sort().flatMap((f) => parseLines(text(join(at, kind, f)))) : []);
      const algorithms = text(join(at, "algorithms.json"));
      return [
        {
          folder,
          name: state.device.name,
          state,
          algorithms: algorithms ? (JSON.parse(algorithms) as Record<string, unknown>) : {},
          records: { solves: all(FOLDER_OF.solves).filter(SOLVE_KIND.valid), attempts: all(FOLDER_OF.attempts).filter(ATTEMPT_KIND.valid) },
          tracks: all("tracks"),
          deleted: new Set(readDeletions(text(join(at, "deleted.jsonl"))).flatMap((d) => (d.here ? [] : [`${d.store}:${d.id}`]))),
        },
      ];
    })
    .sort((a, b) => (b.state.newest ?? "").localeCompare(a.state.newest ?? ""));
}

const dateOf = (r: Raw) => (typeof r.endedAt === "number" && r.endedAt >= 1e12 ? r.endedAt : 0);
type Plans = { plans?: { day: string; blocks?: { done?: number }[] }[] } | undefined;

/** `device`: only this one (a part of its name or folder). Otherwise all, with the plans and settings of the one that had the day's session. */
function readFolder(dir: string, day: string | undefined, device: string | undefined): Input {
  let all = readComputers(dir);
  if (!all.length) throw new Error(`There is no practice data in ${dir}. First: bun scripts/pull-data.ts <owner/name>`);
  if (device) {
    const found = all.filter((c) => `${c.name} ${c.folder}`.toLowerCase().includes(device.toLowerCase()));
    if (found.length !== 1) throw new Error(`${found.length ? "More than one" : "No"} computer is called "${device}". There is: ${all.map((c) => `${c.name} (${c.folder})`).join("; ")}.`);
    all = found;
  }
  const newest = Math.max(0, ...all.flatMap((c) => [...c.records.solves, ...c.records.attempts].map(dateOf)));
  const on = day ?? dayOf(newest);
  const planned = (c: Computer) => Math.max(0, ...((c.state.data.nact_coach as Plans)?.plans ?? []).filter((p) => p.day === on).map((p) => (p.blocks ?? []).reduce((n, b) => n + (b.done ?? 0), 0)));
  const practised = (c: Computer) => [...c.records.solves, ...c.records.attempts].filter((r) => dateOf(r) && dayOf(dateOf(r)) === on).length;
  // the plan of a day is with the computer it was done on; others have a copy of it at most
  const main = [...all].sort((a, b) => Number(planned(b) > 0) - Number(planned(a) > 0) || practised(b) - practised(a))[0];
  const order = [main, ...all.filter((c) => c !== main)];

  let sessions = (main.state.data.nact_sessions ?? []) as { id: string; name: string }[];
  const doneOn = new Map<string, string>();
  const out: Record<RecordName, Raw[]> = { solves: [], attempts: [] };
  const tracks: Record<string, string> = {};
  for (const c of order) {
    const merged = mergeSessions(sessions, c.state.data.nact_sessions);
    sessions = merged.sessions;
    for (const kind of [SOLVE_KIND, ATTEMPT_KIND]) {
      for (const r of c.records[kind.name]) {
        const id = r.id as string;
        // the two were not saved since: one has it still, the other has deleted it
        if (doneOn.has(id) || order.some((o) => o !== c && o.deleted.has(`${kind.name}:${id}`))) continue;
        doneOn.set(id, c.name);
        const session = merged.map.get(r.sessionId as string);
        out[kind.name].push(kind.portable(session ? { ...r, sessionId: session } : r));
      }
    }
    for (const t of c.tracks) if (typeof t.id === "string" && typeof t.track === "string") tracks[t.id] ??= t.track;
  }
  for (const list of Object.values(out)) list.sort((a, b) => dateOf(a) - dateOf(b));
  return {
    backup: { ...main.algorithms, ...main.state.data, nact_sessions: sessions, [SOLVE_KIND.legacyKey]: out.solves, [ATTEMPT_KIND.legacyKey]: out.attempts, ...(Object.keys(tracks).length && { [ORIENTATION_BACKUP_KEY]: tracks }) },
    device: main.name,
    doneOn,
    otherPlans: order.slice(1).filter((c) => planned(c) > 0 && practised(c) > 0).map((c) => c.name),
  };
}

export function readInput(path: string, day?: string, device?: string): Input {
  if (!existsSync(path)) throw new Error(path === DATA_DIR ? `There is no ${path} yet. First: bun scripts/pull-data.ts <owner/name>` : `There is no file ${path}.`);
  if (statSync(path).isDirectory()) return readFolder(path, day, device);
  if (device) throw new Error("A backup holds one computer: leave its name out.");
  const backup = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")) as Record<string, unknown>;
  if (!backup || typeof backup !== "object" || Array.isArray(backup)) throw new Error(`${path} is not a backup.`);
  return { backup, device: null, doneOn: new Map(), otherPlans: [] };
}
