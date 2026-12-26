import { expect, test } from "bun:test";
import { syntheticF2ls } from "../testing/syntheticF2l";
import { exampleFor, f2lPatternsSnapshot, onF2lPatterns, openF2lPatterns, refreshF2lPatterns } from "./f2lPatterns";
import { getTrainerAttempts, saveTrainerAttempt } from "./trainerStore";

test("reads what is there in slices while open, and one more after a refresh; the records stay as they are", async () => {
  const made = syntheticF2ls({ tries: 12, seed: 6 }).map((m) => m.attempt);
  made.slice(1).forEach(saveTrainerAttempt);
  const before = JSON.stringify(getTrainerAttempts());
  const read = (n: number) =>
    new Promise<void>((ok) => {
      const look = () => {
        const s = f2lPatternsSnapshot();
        if (s.ready && s.total === n && s.done === n) (off(), ok());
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
  // A way is shown only where it is clearly better, so not for every pair.
  const shown = made.flatMap((m) => (["FR", "FL", "BR", "BL"] as const).map((slot) => exampleFor({ id: m.id, src: "drill", slot })));
  const better = shown.filter((e) => e !== null);
  expect(better.length).toBeGreaterThan(0);
  for (const e of better) expect(e.better.length).toBeLessThan(e.own.length);
  expect(exampleFor({ id: "gone", src: "drill", slot: "FR" })).toBeNull();
  close();
});
