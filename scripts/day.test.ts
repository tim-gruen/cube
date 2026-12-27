import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { StoredBlock } from "../src/logic/coach/types";
import { makeFiles } from "../src/logic/githubSync/files";
import { ATTEMPT_KIND, SOLVE_KIND } from "../src/services/dbKinds";
import type { Raw } from "../src/services/dbRecords";
import { syntheticF2ls } from "../src/testing/syntheticF2l";
import { syntheticHistory } from "../src/testing/syntheticHistory";

/** The script runs in UTC here, as bun test does. */
const NOON = Date.UTC(2026, 11, 26, 12);
const MIN = 60_000;
const block = (x: Partial<StoredBlock>): StoredBlock => ({ id: "", skill: "lookahead", part: "f2l_wait", title: "", why: "", goal: "", target: 8, need: 5, minutes: 8, spec: { type: "lookahead" }, startedAt: null, done: 0, passed: 0, ...x });

/** A day with a warm-up, a drill whose mark was changed, timed solves, a drill by date-less tries, and two solves of the user's own after it. */
export function madeDay(): Record<string, unknown> {
  const h = syntheticHistory({ solves: 120, seed: 3, days: 10, endAt: NOON });
  const f2ls = syntheticF2ls({ tries: 6, seed: 8, endAt: NOON - 20 * MIN }).map((m, i) => ({ ...m.attempt, endedAt: NOON - (26 - i) * MIN, passed: i % 2 === 0, ...(i % 2 && { missedFor: "stop" }) }));
  const cross = [0, 1, 2].map((i) => ({ id: `cross${i}`, endedAt: NOON - (40 - i) * MIN, type: "cross", face: "U", targetLength: i ? 6 : 5, optimalLength: i ? 6 : 5, overhead: 1, scramble: "R U", timeMs: 1800, moveCount: 7, moves: [{ move: "R", relativeMs: 0 }, { move: "U", relativeMs: 700 }], longestPauseMs: 700, passed: false, trainMode: "plan", isDNF: false }));
  const solves = h.solves.map(({ reducedMoves: _r, scrambleMoves: _s, ...s }) => s);
  const blocks = [
    block({ id: "w", skill: "solves:warm-up", title: "3 solves to warm up", goal: "Nothing to pass", target: 3, need: 3, spec: { type: "solves", mark: "any", maxMs: 0 }, startedAt: solves.at(-12)!.endedAt - 20_000, lastAt: solves.at(-10)!.endedAt, done: 3, passed: 3 }),
    block({ id: "x", skill: "cross", title: "10 crosses", goal: "No stop over 0.5 s", target: 10, spec: { type: "cross", level: 6, bottom: "U", maxPauseMs: 500, maxMoves: 8 }, startedAt: NOON - 41 * MIN, lastAt: NOON - 38 * MIN, done: 3, passed: 0, changed: { at: NOON - 39.5 * MIN, done: 1, passed: 0, harder: false, said: "None of 1 passed. From now on 6-turn crosses." } }),
    block({ id: "l", title: "6 F2Ls to the beat", target: 6, startedAt: NOON - 27 * MIN, lastAt: NOON - 21 * MIN, done: 6, passed: 3 }),
    block({ id: "y", skill: "solves:clean", title: "4 timed solves", target: 4, need: 2, spec: { type: "solves", mark: "clean", maxMs: 0 }, startedAt: solves.at(-7)!.endedAt - 20_000, lastAt: solves.at(-4)!.endedAt, done: 4, passed: 2 }),
    block({ id: "n", skill: "drill:pll:T", title: "T perm", spec: { type: "drill", kind: "pll", name: "T", maxMs: 1500 } }),
  ];
  return {
    nact_solves: solves,
    nact_sessions: [h.session],
    nact_trainer_attempts: [...cross, ...f2ls],
    nact_coach: { v: 1, goal: 12, minutes: 30, plans: [{ day: "2026-12-26", minutes: 30, level: 12, session: { startedAt: NOON - 41 * MIN, endedAt: NOON - 2 * MIN }, blocks }] },
  };
}

/** Two computers as they lie in the repository. */
function madeFolder(dir: string): void {
  const all = madeDay() as { nact_solves: Raw[]; nact_sessions: Raw[]; nact_trainer_attempts: Raw[] };
  const [last] = all.nact_solves.slice(-1);
  const row = (r: Raw, i: number) => ({ id: r.id as string, seq: i + 1, at: 0, json: JSON.stringify(r) });
  const put = (id: string, name: string, solves: Raw[], attempts: Raw[], data: Record<string, unknown>, gone: string[]) => {
    const deletions = gone.map((x) => ({ store: "solves" as const, id: x, at: 1 }));
    const made = makeFiles({ device: { id, name }, rows: { solves: solves.map((r, i) => row(SOLVE_KIND.encode(r), i)), attempts: attempts.map((r, i) => row(ATTEMPT_KIND.encode(r), i)) }, deletions, tracks: {}, data, app: "t", others: new Set() });
    for (const [path, text] of [...[...made.files].map(([p, f]) => [p, f.text] as const), [`devices/${id}/state.json`, made.state(NOON)] as const]) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
  };
  const { nact_solves, nact_trainer_attempts, ...data } = all;
  put("mac-1", "Mac, Chrome", nact_solves.slice(0, -1), nact_trainer_attempts, data, []);
  // the newest solve was done here, under the same session with another id; one of the Mac's was deleted here
  put("win-2", "Windows PC, Edge", [{ ...last, sessionId: "other" }], [], { nact_sessions: [{ ...all.nact_sessions[0], id: "other" }] }, [nact_solves.at(-2)!.id as string]);
}

test("the folder from GitHub: both computers in one day, each marked", () => {
  const dir = mkdtempSync(join(tmpdir(), "cube-data-"));
  try {
    madeFolder(dir);
    const run = (...args: string[]) => {
      const p = Bun.spawnSync(["bun", join(import.meta.dir, "day.ts"), `--data=${dir}`, ...args], { env: { ...process.env, TZ: "UTC" } });
      return { text: p.stdout.toString(), err: p.stderr.toString() };
    };
    const { text, err } = run("2026-12-26");
    expect(err).toBe("");
    expect(text).toContain("# 2026-12-26, Mac, Chrome");
    expect(text).toContain("11 solves, 9 tries in the exercises");
    expect(text.match(/\[on Windows PC, Edge\]/g)).toHaveLength(1);
    expect(text).toContain("Block 3: 6 F2Ls to the beat");
    expect(text).not.toMatch(/undefined|NaN|\[object/);
    expect(run("windows").text).toContain("1 solves, 0 tries");
    expect(run("phone").err).toContain('No computer is called "phone"');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);

test("a day can be read: its blocks, every try and solve, what the coach would say now", () => {
  const dir = mkdtempSync(join(tmpdir(), "cube-day-"));
  try {
    const file = join(dir, "backup.json");
    writeFileSync(file, JSON.stringify(madeDay()));
    const run = (...args: string[]) => {
      const p = Bun.spawnSync(["bun", join(import.meta.dir, "day.ts"), file, ...args], { env: { ...process.env, TZ: "UTC" } });
      return { text: p.stdout.toString(), err: p.stderr.toString(), code: p.exitCode };
    };
    const { text, err } = run();
    expect(err).toBe("");
    if (process.env.SHOW_DAY) console.log(text);
    expect(text).toContain("# 2026-12-26");
    expect(text).toContain("12 solves, 9 tries in the exercises");
    // each in its block, the one before the change of the mark too
    expect(text.match(/### .*Block 2: 10 crosses\n\n(?: {4}.*\n){3}/)).not.toBeNull();
    expect(text).toContain("Block 3: 6 F2Ls to the beat");
    expect(text).toContain("not passed: stopped before a pair");
    expect(text).toContain("From now on 6-turn crosses.");
    expect(text.match(/\[goal (met|missed)\]/g)).toHaveLength(4);
    expect(text).toContain("### 11:58 Solves of their own");
    expect(text).toContain("not begun");
    expect(text).toContain("## The plan he would make now, for the day after");
    expect(text).not.toMatch(/undefined|NaN|\[object/);
    // an earlier day is told without what came after it
    expect(run("2026-12-25").text).toContain("# 2026-12-25");
    const none = run("2020-01-01");
    expect(none.code).toBe(1);
    expect(none.err).toContain("Nothing was practised on 2020-01-01");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);
