import { expect, setDefaultTimeout, test } from "bun:test";
import { syntheticF2ls } from "../testing/syntheticF2l";
import { solves } from "../logic/f2lPatterns/good";
import { caseShown, exampleFor, f2lPatternsSnapshot, f2lReport, onF2lPatterns, openF2lPatterns, pauseF2lPatterns, refreshF2lPatterns } from "./f2lPatterns";
import { setAttemptRunning } from "./attemptState";
import { getTrainerAttempts, saveTrainerAttempt } from "./trainerStore";

setDefaultTimeout(60_000); // other work may share the machine

test("reads what is there in slices while open, and one more after a refresh; the records stay as they are", async () => {
  const made = syntheticF2ls({ tries: 12, seed: 6 }).map((m) => m.attempt);
  made.slice(1).forEach(saveTrainerAttempt);
  const before = JSON.stringify(getTrainerAttempts());
  const read = (n: number) =>
    new Promise<void>((ok) => {
      const look = () => {
        const s = f2lPatternsSnapshot();
        if (!s.reading && s.total === n && s.done === n) (off(), ok());
      };
      const off = onF2lPatterns(look);
    });
  const first = read(11);
  const close = openF2lPatterns();
  await first;
  expect(f2lPatternsSnapshot().report.f2ls).toEqual({ drill: 11, solve: 0 });
  expect(JSON.stringify(getTrainerAttempts())).toBe(before);
  const second = read(12);
  saveTrainerAttempt(made[0]);
  refreshF2lPatterns();
  await second;
  expect(f2lPatternsSnapshot().report.f2ls.drill).toBe(12);
  // A good way is shown for every pair, and the own one set against it only where another is clearly better.
  const shown = made.flatMap((m) => (["FR", "FL", "BR", "BL"] as const).map((slot) => exampleFor({ id: m.id, src: "drill", slot })));
  expect(shown.filter(Boolean).length).toBeGreaterThan(shown.length * 0.8);
  for (const e of shown) {
    if (!e) continue;
    expect(e.better.length).toBeGreaterThan(0);
    if (!e.ownFine) expect(e.better.length).toBeLessThan(e.own.length);
  }
  expect(shown.some((e) => e?.ownFine) && shown.some((e) => e && !e.ownFine)).toBe(true);
  expect(exampleFor({ id: "gone", src: "drill", slot: "FR" })).toBeNull();
  close();
});

test("every case in every slot has a picture and a way that solves it, also without a try of it", () => {
  for (const slot of ["FR", "FL", "BR", "BL"] as const)
    for (let i = 1; i <= 41; i++) {
      const e = caseShown(`F2L ${i}`, slot, null)!;
      expect([e.slot, e.own.length, solves(e.setup, slot, e.better)]).toEqual([slot, 0, true]);
    }
  expect(caseShown("F2L 99", "FR", null)).toBeNull();
});

test("nothing is read while somebody solves, and until all is read there is no report, only how far it is", async () => {
  const who = {};
  const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const whole = async () => {
    while (f2lPatternsSnapshot().reading) await rest(20);
    return f2lPatternsSnapshot();
  };
  const close = openF2lPatterns();
  await rest(50);
  const before = await whole();
  const seen: string[] = [];
  const off = onF2lPatterns(() => {
    const s = f2lPatternsSnapshot();
    if (s.reading) seen.push(`${s.report.f2ls.drill} ${s.report.statements.length} ${f2lReport()}`);
  });
  try {
    setAttemptRunning(who, true);
    syntheticF2ls({ tries: 25, seed: 8 }).forEach((m, i) => saveTrainerAttempt({ ...m.attempt, id: `later-${i}` }));
    refreshF2lPatterns();
    await rest(150);
    expect(f2lPatternsSnapshot()).toMatchObject({ ready: true, reading: true, done: before.total, total: before.total + 25 });
    pauseF2lPatterns(true);
    setAttemptRunning(who, false);
    await rest(700);
    expect(f2lPatternsSnapshot().done).toBe(before.total);
    pauseF2lPatterns(false);
    expect((await whole()).report.f2ls.drill).toBe(before.report.f2ls.drill + 25);
    expect(new Set(seen)).toEqual(new Set(["0 0 null"]));
  } finally {
    setAttemptRunning(who, false);
    pauseF2lPatterns(false);
    off();
    close();
  }
});
