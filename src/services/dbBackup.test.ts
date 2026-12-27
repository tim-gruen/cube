import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import "../testSetup";
import { attemptRecords, recordDb, solveRecords } from "./db";
import { backupContents, buildBackup, clearSolveHistory, clearTrainerHistory, importBackup, mergeBackupFile, settingsAsStored } from "./dbBackup";
import { checkups } from "./checkup";
import { LINK_KEY, readLink, writeLink } from "./githubLink";
import { f2lSchedule } from "./f2lCases";
import { goalChoice, setGoal } from "./coachPlan";
import { getSessions, getSolves, saveSession, saveSolve } from "./solveStore";
import { getTrainerAttempts, saveTrainerAttempt } from "./trainerStore";
import type { SolveRecord, StoredSession } from "../types/solve";
import type { TrainerAttempt } from "../types/trainer";

// The app's own database, here without IndexedDB (dbRecords.test.ts has the same calls with it).

const T = 1_796_000_000_000;
const moves = [{ move: "R", timestamp: 1100, relativeMs: 100, phase: "active" as const }];
const solve = (id: string, over: Partial<SolveRecord> = {}) =>
  ({ id, sessionId: "main", endedAt: T, timerStartedAt: 1000, timeMs: 9000, scramble: "R U", scrambleMoves: ["R", "U"], moves, reducedMoves: ["R"], cfop: [], roux: [], lbl: [], isDNF: false, ...over }) as unknown as SolveRecord;
const attempt = (id: string) => ({ id, type: "cross", endedAt: T, timeMs: 900, scramble: "", moves, targetLength: 3 }) as unknown as TrainerAttempt;
const session = (id: string, name: string) =>
  ({ id, name, inspectionMode: "wca", inputMethod: "cube", startingStage: "scratch", solveMethod: "CFOP", customInspectionSeconds: 15, moveCountOnly: false }) as StoredSession;

/** The previous build's import, export and read, as far as they touch the history. */
const previous = {
  import(text: string) {
    localStorage.clear();
    for (const [k, v] of Object.entries(JSON.parse(text))) if (["nact_solves", "nact_sessions", "nact_trainer_attempts"].some((p) => k.startsWith(p))) localStorage.setItem(k, JSON.stringify(v));
  },
  solves: (): SolveRecord[] =>
    (JSON.parse(localStorage.getItem("nact_solves") ?? "[]") as SolveRecord[]).map((s) => ({
      ...s,
      moves: s.moves.map(({ move, relativeMs }) => ({ move, relativeMs, timestamp: s.timerStartedAt + relativeMs, phase: "active" as const })),
      scrambleMoves: s.scramble.trim().split(/\s+/).filter(Boolean),
      reducedMoves: ["R"],
    })),
  attempts: () => JSON.parse(localStorage.getItem("nact_trainer_attempts") ?? "[]") as TrainerAttempt[],
};

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("backup", () => {
  it("the token for GitHub is in no backup and in no saved copy", async () => {
    writeLink({ repo: "me/data", token: "github_pat_secret", device: { id: "d", name: "D" }, bring: true, savedAt: null, trouble: null, since: null });
    localStorage.setItem("nact_gyro", "true");
    for (const all of [JSON.stringify(await buildBackup()), JSON.stringify(settingsAsStored())]) {
      expect(all).toContain("nact_gyro");
      expect(all).not.toContain("secret");
      expect(all).not.toContain(LINK_KEY);
    }
    // nor does a file bring one in
    await importBackup(JSON.stringify({ [LINK_KEY]: { token: "theirs" }, nact_gyro: false }));
    expect(readLink()?.token).toBe("github_pat_secret");
  });

  const fill = () => {
    saveSession(session("main", "Main"));
    saveSolve(solve("a"));
    saveSolve(solve("b", { endedAt: T + 1 }));
    saveTrainerAttempt(attempt("x"));
  };

  it("round trip", async () => {
    fill();
    const text = JSON.stringify(await buildBackup());
    localStorage.clear();
    saveSolve(solve("other"));
    expect(await importBackup(text)).toEqual({ invalid: 0 });
    expect(getSolves()).toEqual([solve("a"), solve("b", { endedAt: T + 1 })]);
    expect(getTrainerAttempts()).toEqual([attempt("x")]);
    expect(getSessions()).toHaveLength(1);
  });

  it("F2L cases come back on the same day after a restore, and after a merge done twice", async () => {
    await clearTrainerHistory();
    const DAY = 86_400_000;
    const tried = (id: string, day: number, over: Partial<TrainerAttempt>) => saveTrainerAttempt({ ...attempt(id), type: "f2l-case", slots: ["BR"], endedAt: T + day * DAY, passed: true, ...over } as TrainerAttempt);
    tried("1", 0, { caseName: "F2L 25", passed: false });
    tried("2", 1, { caseName: "F2L 25" });
    tried("3", 0, { caseName: "F2L 8", retry: true, moves: [] });
    tried("4", 1, { caseName: "F2L 8", retry: true, moves: [] });
    const was = f2lSchedule(T + 2 * DAY);
    expect(was.due.map((c) => c.caseId)).toEqual(["F2L 8"]);
    expect(was.coming).toMatchObject([{ caseId: "F2L 25", inDays: 2 }]);
    const text = JSON.stringify(await buildBackup());
    await clearTrainerHistory();
    expect(f2lSchedule(T + 2 * DAY).due).toEqual([]);
    await importBackup(text);
    expect(f2lSchedule(T + 2 * DAY)).toEqual(was);
    await mergeBackupFile(text);
    expect(f2lSchedule(T + 2 * DAY)).toEqual(was);
    // practised here since: the newer tries count, the backup's go in between
    await clearTrainerHistory();
    tried("5", 2, { caseName: "F2L 25", passed: false });
    await mergeBackupFile(text);
    expect(f2lSchedule(T + 2 * DAY).coming).toMatchObject([{ caseId: "F2L 25", inDays: 1, well: 0 }]);
    await clearTrainerHistory();
  });

  it("repetitions of the fingertrick drill go along, whole and merged", async () => {
    const rep = { ...attempt("t"), type: "turns", slot: "faster", caseName: "R U2 R'", passed: true } as TrainerAttempt;
    saveTrainerAttempt(rep);
    const text = JSON.stringify(await buildBackup());
    localStorage.clear();
    await importBackup(text);
    expect(getTrainerAttempts()).toEqual([rep]);
    await clearTrainerHistory();
    saveTrainerAttempt(attempt("x"));
    await mergeBackupFile(text);
    await mergeBackupFile(text);
    expect(getTrainerAttempts().filter((a) => a.id === "t")).toEqual([rep]);
  });

  it("the coach's goal and plans go along; an import is seen at once; merging keeps the ones here", async () => {
    setGoal(10);
    const text = JSON.stringify(await buildBackup());
    setGoal(15);
    await mergeBackupFile(text);
    expect(goalChoice()).toBe(15);
    await importBackup(text);
    expect(goalChoice()).toBe(10);
    previous.import(text);
    expect(localStorage.getItem("nact_coach")).toBeNull();
  });

  it("the trainers' levels, the focus set and the blindfold times go along; the look of this screen does not", async () => {
    const kept = { nact_trainers: { type: "xcross" }, nact_focus_set: { id: "f" }, nact_focus_marks: { flow: 1 }, nact_solve_feedback: { said: {} }, nact_bld_letter_times: [1], nact_bld_setup_times: [2] };
    for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, JSON.stringify(v));
    localStorage.setItem("nact_last_cube_device", "x");
    const text = JSON.stringify(await buildBackup());
    localStorage.clear();
    await importBackup(text);
    for (const [k, v] of Object.entries(kept)) expect(JSON.parse(localStorage.getItem(k)!)).toEqual(v);
    expect(localStorage.getItem("nact_last_cube_device")).toBeNull();
  });

  it("what was set up by hand goes along, also what is stored as a bare word", async () => {
    const kept = { nact_bld: '{"hold":"x"}', nact_bld_letters: "{}", nact_bld_mode: "letters", nact_turn_arrows: "true", nact_turn_arrows_shape: "box", nact_versus_mode: "cases", nact_versus_names: '["A"]', nact_attack_order_pll: "[1]", nact_academy_selected: "{}" };
    for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v);
    const text = JSON.stringify(await buildBackup());
    localStorage.clear();
    await importBackup(text);
    for (const [k, v] of Object.entries(kept)) expect([k, localStorage.getItem(k)]).toEqual([k, v]);
  });

  it("a backup without solves leaves those here in their session", async () => {
    fill();
    const text = JSON.stringify({ nact_sessions: [session("there", "There")], nact_trainer_attempts: [] });
    expect(backupContents(text)).toEqual({ solves: null, attempts: 0 });
    await importBackup(text);
    expect(getSolves()).toHaveLength(2);
    expect(getSessions().map((s) => s.id)).toEqual(["there", "main"]);
  });

  it("the previous build can import it", async () => {
    fill();
    previous.import(JSON.stringify(await buildBackup()));
    expect(previous.solves()).toEqual([solve("a"), solve("b", { endedAt: T + 1 })]);
    expect(previous.attempts()).toEqual([attempt("x")]);
  });

  it("an old backup (full records) imports; keys it lacks stay", async () => {
    saveTrainerAttempt(attempt("x"));
    await importBackup(JSON.stringify({ nact_solves: [solve("a"), { id: "bad" }], nact_sessions: [session("main", "Main")] }));
    expect(getSolves()).toEqual([solve("a")]);
    expect(getTrainerAttempts()).toHaveLength(1);
  });

  it("a file that is no backup changes nothing", async () => {
    fill();
    for (const text of ["nope", "[]", "{}", '{"name":"x","version":"1"}', '{"nact_sessions":[null]}', '{"nact_solves":{}}', '{"nact_solves":[{"id":1}]}']) expect(importBackup(text)).rejects.toThrow(SyntaxError);
    await Promise.resolve();
    expect(getSolves()).toHaveLength(2);
  });

  it("merge adds solves and attempts, into the session of the same name", async () => {
    fill();
    const r = await mergeBackupFile(
      JSON.stringify({ nact_solves: [solve("a"), solve("c", { sessionId: "there", endedAt: T - 1 })], nact_sessions: [session("there", "Main")], nact_trainer_attempts: [attempt("x"), attempt("y"), null] })
    );
    expect(r).toEqual({ added: 1, skipped: 1, invalid: 0, sessionsAdded: 0, attemptsAdded: 1 });
    expect(getSolves().map((s) => [s.id, s.sessionId])).toEqual([["c", "main"], ["a", "main"], ["b", "main"]]);
    expect(getTrainerAttempts().map((a) => a.id)).toEqual(["x", "y"]);
  });

  it("a merge that does not fit changes nothing", async () => {
    fill();
    const before = [localStorage.getItem("nact_solves"), localStorage.getItem("nact_sessions")];
    const real = localStorage.setItem;
    localStorage.setItem = (k: string, v: string) => {
      if (k === "nact_solves") throw new DOMException("full", "QuotaExceededError");
      real.call(localStorage, k, v);
    };
    try {
      const p = mergeBackupFile(JSON.stringify({ nact_solves: [solve("c", { sessionId: "new" })], nact_sessions: [session("new", "New")] }));
      await expect(p).rejects.toThrow();
    } finally {
      localStorage.setItem = real;
    }
    expect([localStorage.getItem("nact_solves"), localStorage.getItem("nact_sessions")]).toEqual(before);
  });

  it("an import whose settings do not fit changes nothing, the history neither", async () => {
    fill();
    localStorage.setItem("nact_cubes", '["mine"]');
    const all = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).sort().map((k) => [k, localStorage.getItem(k)]);
    const before = all();
    const real = localStorage.setItem;
    localStorage.setItem = (k: string, v: string) => {
      if (k === "alg_group_big") throw new DOMException("full", "QuotaExceededError");
      real.call(localStorage, k, v);
    };
    try {
      await expect(importBackup(JSON.stringify({ nact_solves: [solve("z")], nact_sessions: [], nact_cubes: [], alg_group_big: {} }))).rejects.toThrow();
    } finally {
      localStorage.setItem = real;
    }
    expect(getSolves().map((s) => s.id)).toEqual(["a", "b"]);
    expect(all()).toEqual(before);
  });

  it("clearing: solves and sessions, trainer attempts apart", async () => {
    fill();
    await clearSolveHistory();
    expect([getSolves().length, getSessions().length, getTrainerAttempts().length]).toEqual([0, 0, 1]);
    await clearTrainerHistory();
    expect(getTrainerAttempts()).toEqual([]);
    expect(recordDb.mode).toBe("local");
    expect(solveRecords.size + attemptRecords.size).toBe(0);
  });

  it("check-ups are in a backup, and an import adds those that are not here", async () => {
    const made = (id: string, at: number) => ({ id, at, level: 12, solves: 50, skills: {}, facts: {}, limit: null, how: null, trials: [], cases: [] });
    localStorage.setItem("nact_checkup", JSON.stringify({ v: 1, done: [made("here", 2)], run: null }));
    const text = JSON.stringify(await buildBackup());
    expect(text).toContain('"here"');
    localStorage.setItem("nact_checkup", JSON.stringify({ v: 1, done: [made("later", 3)], run: null }));
    await mergeBackupFile(text);
    expect(checkups().map((c) => c.id)).toEqual(["here", "later"]);
    await mergeBackupFile(text);
    expect(checkups().length).toBe(2);
  });
});
