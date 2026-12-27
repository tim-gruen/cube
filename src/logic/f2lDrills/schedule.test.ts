import { expect, test } from "bun:test";
import { A_DAY, type CaseTry, itemKey, nextCase, schedule } from "./schedule";

const DAY = 86_400_000;
const T = Date.UTC(2026, 11, 1, 11);
const at = (day: number, passed: boolean, retry?: true, caseName = "F2L 25"): CaseTry => ({ type: "f2l-case", endedAt: T + day * DAY, caseName, slots: ["BR"], passed, retry });
const weak = (caseId: string, why: "long" | "many" | "wasted" | "late" = "long") => ({ caseId, slot: "BR" as const, why });
const names = (xs: { caseId: string }[]) => xs.map((x) => x.caseId);

test("a weak case is asked today; one that only comes late is not a matter of its solution", () => {
  const s = schedule([], [weak("F2L 25"), weak("F2L 4", "late")], T);
  expect(names(s.due)).toEqual(["F2L 25"]);
});

test("well: after 3 days, after 7, then kept", () => {
  const w = [weak("F2L 25")];
  const day = (tries: CaseTry[], n: number) => schedule(tries, w, T + n * DAY);
  const one = [at(0, true)];
  expect(day(one, 0).coming[0].inDays).toBe(3);
  expect(day(one, 2).due).toEqual([]);
  expect(names(day(one, 3).due)).toEqual(["F2L 25"]);
  const two = [...one, at(3, true)];
  expect(day(two, 9).coming[0].inDays).toBe(1);
  expect(names(day(two, 10).due)).toEqual(["F2L 25"]);
  const three = [...two, at(10, true)];
  expect(names(day(three, 11).kept)).toEqual(["F2L 25"]);
  expect(day(three, 11).due).toEqual([]);
  // the patterns still show it a month on
  expect(names(day(three, 40).due)).toEqual(["F2L 25"]);
  expect(schedule(three, [], T + 40 * DAY).due).toEqual([]);
});

test("not well: the next day, and from the beginning", () => {
  const tries = [at(0, true), at(3, false)];
  expect(schedule(tries, [], T + 3 * DAY).coming).toMatchObject([{ inDays: 1, well: 0 }]);
  expect(names(schedule(tries, [], T + 4 * DAY).due)).toEqual(["F2L 25"]);
});

test("only the first time of a day counts, and never one that was shown", () => {
  expect(schedule([at(0, false), { ...at(0, true), endedAt: T + 60_000 }], [], T).coming[0].well).toBe(0);
  expect(schedule([at(0, false), { ...at(0, true, true), endedAt: T + 60_000 }], [], T).coming[0].well).toBe(0);
});

test("two lessons about one case bring it in, one does not; a case asked in between that went well is no matter", () => {
  expect(schedule([at(0, false, true)], [], T).due).toEqual([]);
  expect(names(schedule([at(0, false, true), at(1, false, true)], [], T + DAY).due)).toEqual(["F2L 25"]);
  expect(schedule([at(0, true)], [], T + 9 * DAY)).toEqual({ due: [], coming: [], kept: [] });
});

test("no more than a day can take: what was begun first, the rest tomorrow", () => {
  const many = Array.from({ length: 9 }, (_, i) => weak(`F2L ${i + 1}`));
  const s = schedule([at(-1, false, undefined, "F2L 30")], many, T);
  expect(s.due).toHaveLength(A_DAY);
  expect(s.due[0].caseId).toBe("F2L 30");
  expect(s.coming.every((c) => c.inDays === 1)).toBe(true);
  // done today: not replaced by new ones
  const done = Array.from({ length: A_DAY }, (_, i) => at(0, true, undefined, `F2L ${i + 1}`));
  expect(schedule(done, many, T).due).toEqual([]);
});

test("a session mixes: due, others in between, what went wrong once more after two others", () => {
  const due = ["F2L 1", "F2L 2", "F2L 3"].map((caseId) => ({ caseId, slot: "BR" as const }));
  const others = Array.from({ length: 20 }, (_, i) => ({ caseId: `F2L ${i + 10}`, slot: "FR" as const }));
  const session: { caseId: string; slot: "BR" | "FR"; ok: boolean }[] = [];
  for (let i = 0; i < 10; i++) {
    const n = nextCase(session, due, others, () => 0.5)!;
    if (session.length) expect(itemKey(n.item)).not.toBe(itemKey(session.at(-1)!));
    session.push({ caseId: n.item.caseId, slot: n.item.slot as "BR", ok: !(n.item.caseId === "F2L 1" && !n.again) });
  }
  expect(names(session).filter((c) => c === "F2L 1")).toHaveLength(2);
  expect(names(session)[0]).toBe("F2L 1");
  expect(names(session)[3]).toBe("F2L 1");
  expect(names(session)).toContain("F2L 3");
});

test("a try made while the clock was ahead does not put the case off, nor hide the tries since", () => {
  const ahead = at(400, true);
  expect(names(schedule([at(-2, false), ahead], [], T).due)).toEqual(["F2L 25"]);
  expect(schedule([ahead, at(0, true)], [weak("F2L 25")], T).coming).toMatchObject([{ well: 1, inDays: 3 }]);
});

test("the day ends at four in the morning, also when the clocks change", () => {
  const local = (month: number, day: number, h: number): CaseTry => ({ ...at(0, false), endedAt: new Date(2026, month, day, h, 30).getTime() });
  const on = (month: number, day: number, h: number) => new Date(2026, month, day, h, 30).getTime();
  // failed at half past midnight: that was still the day before
  expect(schedule([local(11, 2, 0)], [], on(11, 2, 1)).due).toEqual([]);
  expect(names(schedule([local(11, 2, 0)], [], on(11, 2, 5)).due)).toEqual(["F2L 25"]);
  for (const [m, d] of [[2, 28], [9, 24]]) {
    expect(schedule([local(m, d, 23)], [], on(m, d + 1, 3)).due).toEqual([]);
    expect(names(schedule([local(m, d, 23)], [], on(m, d + 1, 5)).due)).toEqual(["F2L 25"]);
  }
});

test("missed every time: each comes once more, and new ones go on coming", () => {
  const others = Array.from({ length: 30 }, (_, i) => ({ caseId: `F2L ${i + 1}`, slot: "FR" as const }));
  const session: { caseId: string; slot: "FR"; ok: boolean }[] = [];
  for (let i = 0; i < 24; i++) session.push({ ...(nextCase(session, [], others)!.item as { caseId: string; slot: "FR" }), ok: false });
  const times = new Map<string, number>();
  for (const a of session) times.set(a.caseId, (times.get(a.caseId) ?? 0) + 1);
  expect(Math.max(...times.values())).toBe(2);
  // half of them count: first goes
  expect(times.size).toBeGreaterThanOrEqual(12);
});
