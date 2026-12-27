import { expect, test } from "bun:test";
import "../testSetup";
import { mayAsk } from "./useRotationCounting";

test("rotations are asked about once, and only with a cube that can count them", () => {
  expect(mayAsk(null, null, true)).toBe(true);
  expect(mayAsk(null, null, false)).toBe(false);
  expect(mayAsk(false, null, true)).toBe(false);
  expect(mayAsk(true, null, true)).toBe(false);
  expect(mayAsk(null, false, true)).toBe(false);
});
