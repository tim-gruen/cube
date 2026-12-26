import { describe, expect, it } from "bun:test";
import { applyMoves, isSolved } from "@wodzik/cubecore/core";
import { readFileSync } from "fs";
import { join } from "path";
import type { SolveRecord } from "../types/solve";
import { lostTurn } from "./lostTurn";
import { startStateOf } from "./stageDetection/methodTracker";

const solves = Object.values(JSON.parse(readFileSync(join(import.meta.dir, "insights/__fixtures__/solves.json"), "utf8")) as Record<string, SolveRecord>);
const solved = solves.filter((s) => isSolved(applyMoves(startStateOf(s.scramble), s.moves.map((m) => m.move).join(" "))));

describe("lostTurn", () => {
  it("finds any one turn left out of real solves, at its time or beside it", () => {
    expect(solved.length).toBeGreaterThan(3);
    for (const s of solved.slice(0, 6)) {
      const start = startStateOf(s.scramble);
      expect(lostTurn(start, s.moves, s.timeMs)).toBeNull();
      for (let k = 1; k < s.moves.length; k++) {
        const rest = s.moves.filter((_, i) => i !== k);
        const t = lostTurn(start, rest, s.timeMs)!;
        const whole = [...rest.slice(0, t.index), t, ...rest.slice(t.index)];
        expect(isSolved(applyMoves(start, whole.map((m) => m.move).join(" ")))).toBe(true);
        expect(whole.every((m, i) => i === 0 || m.relativeMs >= whole[i - 1].relativeMs)).toBe(true);
      }
    }
  });

  it("two lost turns are not guessed", () => {
    const s = solved[0];
    // two neighbours of different axes, so that no single turn makes up for them
    const k = s.moves.findIndex((m, i) => i > 10 && "UD".includes(m.move[0]) && "RL".includes(s.moves[i + 1]?.move[0]));
    expect(lostTurn(startStateOf(s.scramble), s.moves.filter((_, i) => i !== k && i !== k + 1), s.timeMs)).toBeNull();
  });
});
