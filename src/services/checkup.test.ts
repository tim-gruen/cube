import { beforeEach, expect, test } from "bun:test";
import "../testSetup";
import { nextOf } from "../logic/checkup/tasks";
import { madeUpCheckup } from "../testing/checkupSolver";
import { CHECKUP_KEY, beginCheckup, checkupDue, checkups, finishCheckup, heldLimit, latestCheckup, runningCheckup, saveRun, withTrials } from "./checkup";

const DAY = 86_400_000;
const NOW = 1_796_000_000_000;
beforeEach(() => localStorage.clear());

test("begun, left in the middle, gone on with, finished: kept all the way", () => {
  const { run: made, rows } = madeUpCheckup({ over: { hands: 300, plan: 150, pairs: 3500, last: 150 } }, 3);
  expect([latestCheckup(), runningCheckup(NOW), checkupDue(NOW)]).toEqual([null, null, true]);
  let run = beginCheckup(rows, 12, NOW);
  for (const t of made.trials.slice(0, 10)) saveRun((run = withTrials(run, { ...t, at: NOW })));
  // what a page opened later reads
  const text = localStorage.getItem(CHECKUP_KEY)!;
  localStorage.clear();
  expect(runningCheckup(NOW)).toBeNull();
  localStorage.setItem(CHECKUP_KEY, text);
  expect(runningCheckup(NOW + DAY)?.trials.length).toBe(10);
  expect(runningCheckup(NOW + 6 * DAY)).toBeNull();

  run = withTrials(runningCheckup(NOW)!, ...made.trials.slice(10));
  expect(nextOf(run)).toBeNull();
  const done = finishCheckup(run, rows, 12, NOW);
  expect([runningCheckup(NOW), latestCheckup()?.id, done.limit, heldLimit(NOW + 20 * DAY), heldLimit(NOW + 40 * DAY)]).toEqual([null, done.id, "pairs", "pairs", null]);
  expect([checkupDue(NOW + 13 * DAY), checkupDue(NOW + 14 * DAY)]).toEqual([false, true]);
  const again = beginCheckup(rows, 12, NOW + 14 * DAY);
  // the last layer cannot be the limit here, so it is not asked; there it is, with other cases
  expect(again.ll).toEqual([]);
  const late = madeUpCheckup({ over: { hands: 300, plan: 150, pairs: 300, last: 2000 } }, 3).rows;
  const asked = beginCheckup(late, 12, NOW + 14 * DAY);
  expect(asked.ll.length).toBe(8);
  expect(asked.ll.some((c) => done.cases.includes(`${c.kind}:${c.name}`))).toBe(false);
}, 120_000);

test("what cannot be read is no check-up", () => {
  for (const bad of ["{", "null", "[]", '{"done":[1,null,{}],"run":{"id":"x"}}']) {
    localStorage.setItem(CHECKUP_KEY, bad);
    expect([checkups().length, runningCheckup()]).toEqual([0, null]);
  }
});
