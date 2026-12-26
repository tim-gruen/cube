import { expect, test } from "bun:test";
import "../testSetup";
import { READ_LIMIT, olderToRead } from "./coachData";

const HOUR = 3_600_000;
const now = 1000 * 24 * HOUR;
/** Newest first, one every `hours`. */
const solves = (n: number, hours: number) => Array.from({ length: n }, (_, i) => ({ endedAt: now - i * hours * HOUR }));

test("a long history is read back over the review's five weeks", () => {
  expect(olderToRead(solves(READ_LIMIT, 0.5), now, [])).toEqual([]);
  // two an hour: 1680 in five weeks
  const older = olderToRead(solves(3000, 0.5), now, []);
  expect(older).toHaveLength(1680 - READ_LIMIT);
  expect(older[0].endedAt).toBe(now - READ_LIMIT * 0.5 * HOUR);
  // slow enough that the newest reach back far enough
  expect(olderToRead(solves(3000, 2), now, [])).toEqual([]);
});

test("and what was practised gets the solves before it, each once", () => {
  const start = now - 1500 * HOUR;
  const older = olderToRead(solves(3000, 2), now, [start, start]);
  expect(older).toHaveLength(200);
  expect(older.every((s) => s.endedAt < start)).toBe(true);
});
