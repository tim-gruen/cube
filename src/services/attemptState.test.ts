import { describe, expect, it } from "bun:test";
import { REST_MS, attemptRunning, betweenAttempts, noteTurn, setAttemptRunning } from "./attemptState";

describe("attemptState", () => {
  it("between attempts: no clock runs and the cube is at rest", () => {
    const page = {}, dialog = {};
    noteTurn(1000);
    expect(betweenAttempts(1000 + REST_MS - 1)).toBe(false);
    expect(betweenAttempts(1000 + REST_MS)).toBe(true);
    setAttemptRunning(page, true);
    setAttemptRunning(page, true);
    setAttemptRunning(dialog, true);
    setAttemptRunning(dialog, false);
    expect(attemptRunning()).toBe(true);
    expect(betweenAttempts(1e9)).toBe(false);
    setAttemptRunning(page, false);
    expect(attemptRunning()).toBe(false);
    expect(betweenAttempts(1e9)).toBe(true);
  });
});
