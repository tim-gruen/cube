import { expect, test } from "bun:test";
import type { TrainerAttempt, TrainerType } from "../../types/trainer";
import { climbNow } from "./climbNow";
import { DEFAULT_SETTINGS, type TrainerSettings } from "./settings";

const at = (type: TrainerType, over: Partial<TrainerSettings> = {}): TrainerSettings => ({ ...DEFAULT_SETTINGS, lastByFamily: { ...DEFAULT_SETTINGS.lastByFamily, cross: type }, ...over });
let t = Date.now() - 100_000;
const tries = (type: TrainerType, targetLength: number, passes: number, misses: number): TrainerAttempt[] =>
  Array.from({ length: passes + misses }, (_, i) => ({ type, targetLength, passed: i >= misses, trainMode: "plan", difficulty: targetLength, overhead: 0, endedAt: ++t }) as unknown as TrainerAttempt);

test("nothing tried yet: the whole first pair; else where the trainer was left", () => {
  expect(climbNow(DEFAULT_SETTINGS, []).type).toBe("cross-pair");
  expect(climbNow(at("cross-corner"), [])).toEqual({ type: "cross-corner", length: 3 });
  expect(climbNow(at("cross-pairs"), []).type).toBe("cross-pair");
  // something else was open last: the step it was at before
  expect(climbNow(at("cross", { autoSteps: { "cross-edge": { length: 5, limit: 0, since: 5 } } }), [])).toEqual({ type: "cross-edge", length: 5 });
});
test("the tries of the plan's blocks lead on by the trainer's own rule: 7 of 10 up, 6 misses down", () => {
  expect(climbNow(at("cross-corner"), tries("cross-corner", 3, 6, 3)).length).toBe(3);
  expect(climbNow(at("cross-corner"), tries("cross-corner", 3, 7, 3))).toEqual({ type: "cross-corner", length: 5 });
  const all = [...tries("cross-corner", 3, 7, 0), ...tries("cross-corner", 5, 7, 0), ...tries("cross-corner", 6, 7, 0)];
  expect(climbNow(at("cross-corner"), all)).toEqual({ type: "cross-edge", length: 3 });
  expect(climbNow(at("cross-edge"), tries("cross-edge", 3, 0, 6))).toEqual({ type: "cross-corner", length: 3 });
});
test("the first pair goes back only from its shortest crosses, and passing it does not lead to two pairs", () => {
  // only right after a miss
  expect(climbNow(at("cross-pair"), tries("cross-pair", 3, 0, 6)).type).toBe("cross-edge");
  expect(climbNow(at("cross-pair"), tries("cross-pair", 5, 2, 8)).type).toBe("cross-pair");
  // long ago
  expect(climbNow(at("cross-pair"), tries("cross-pair", 3, 2, 6), t + 30 * 86_400_000).type).toBe("cross-pair");
  expect(climbNow(at("cross-pair"), tries("cross-pair", 3, 10, 0)).type).toBe("cross-pair");
});
test("counted once: what was tried before the trainer's last change is over, and switched off nothing moves", () => {
  const old = tries("cross-corner", 3, 8, 0);
  expect(climbNow(at("cross-corner", { autoSteps: { "cross-corner": { length: 3, limit: 0, since: ++t } } }), old).length).toBe(3);
  expect(climbNow(at("cross-corner", { climbs: false }), old).length).toBe(3);
});
