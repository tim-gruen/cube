/**
 * A long history as rows of the app's database (services/dbRecords), made up by
 * src/testing: solves, crosses with and without pairs, lookahead F2Ls. Kept in
 * the temporary folder, as 5,000 solves take a while to make.
 */
import "../../src/testSetup";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyMoves, encodeState, formatAlg, invert, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { frameForBottom } from "../../src/logic/trainerCatalog";
import { ATTEMPT_KIND, SOLVE_KIND } from "../../src/services/dbKinds";
import { rng, syntheticHistory } from "../../src/testing/syntheticHistory";
import { syntheticF2ls } from "../../src/testing/syntheticF2l";
import type { TrainerAttempt, TrainerType } from "../../src/types/trainer";

const VERSION = 1;

export interface Row {
  id: string;
  seq: number;
  at: number;
  json: string;
}
export interface Rows {
  solves: Row[];
  attempts: Row[];
  session: unknown;
}

/** Crosses turned back from random cubes; their numbers are made up, only their amount matters here. */
function crosses(count: number, type: TrainerType, endAt: number): TrainerAttempt[] {
  const r = rng(count + type.length);
  const frame = frameForBottom("U");
  const pairs = type === "cross-pair" ? 1 : type === "cross-pairs" ? 2 : 0;
  return Array.from({ length: count }, (_, n) => {
    const way: string[] = [];
    while (way.length < 7 + pairs * 8) {
      const face = r.pick(["R", "L", "F", "B", "D", "U"]);
      if (face !== way.at(-1)?.[0]) way.push(face + r.pick(["", "'"]));
    }
    const mixed = applyMoves(solvedState(), Array.from({ length: 12 }, () => r.pick(["U", "U'", "R U R'", "F' U F"])).join(" "));
    const start = applyMoves(mixed, invert(parseAlg(way.join(" "))));
    let t = 0;
    const moves = way.map((move, i) => ({ move, relativeMs: (t += i ? Math.round(120 + r.next() * 160) : 0), timestamp: 0, phase: "active" as const }));
    const endedAt = endAt - (count - n) * 60_000;
    for (const m of moves) m.timestamp = endedAt - t + m.relativeMs;
    const planMs = Math.round(6000 + r.next() * 9000);
    const over = r.next() < 0.6 ? 0 : 2;
    return {
      id: `${type}-${n}`,
      endedAt,
      type,
      face: "U",
      targetLength: 7 - over,
      scramble: formatAlg(invert(parseAlg(way.join(" ")))),
      timeMs: t,
      moves,
      moveCount: way.length,
      optimalLength: 7 - over,
      overhead: over,
      caseState: encodeState(start) ?? undefined,
      frameId: frame.id,
      recognitionMs: planMs,
      planMs,
      execMs: t,
      longestPauseMs: 150 + Math.round(r.next() * 500),
      trainMode: "plan",
      passed: over === 0,
      difficulty: "auto",
      isDNF: false,
      ...(pairs ? { firstPair: { crossTurns: 7, crossMoves: 7, crossMs: moves[6].relativeMs, slots: ["FR"], startTurn: 7, waitMs: 400 + Math.round(r.next() * 900), maxWaitMs: 900 } } : {}),
      ...(pairs === 2 ? { secondPair: { firstTurns: 15, slots: ["FL"], startTurn: 15, waitMs: 400 + Math.round(r.next() * 900), maxWaitMs: 900 } } : {}),
    } as TrainerAttempt;
  });
}

export function history(solves: number): Rows {
  // today, so that a page asking for this day or week has something
  const day = new Date().toISOString().slice(0, 10);
  const file = join(tmpdir(), `cube-speed-history-${VERSION}-${solves}-${day}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Rows;
  const now = Date.now();
  const made = syntheticHistory({ solves, seed: 3, days: Math.max(1, Math.round(solves / 25)), endAt: now - 3 * 3_600_000, plants: { firstPairMs: 900, cases: { "oll:OLL 33": { ms: 1300 }, "pll:Ga": { ms: 1400, see: true } }, slots: { BL: 500 } } });
  const attempts = [
    ...(["cross", "cross-pair", "cross-pairs"] as const).flatMap((t, i) => crosses(Math.round(solves / 5), t, now - (5 + i) * 3_600_000)),
    ...syntheticF2ls({ tries: Math.min(400, Math.round(solves / 5)), endAt: now - 26 * 3_600_000, plants: { slots: { BL: 0.4 }, cases: { "F2L 4": { more: 0.6, way: "stop" } } } }).map((m) => m.attempt),
  ].sort((a, b) => a.endedAt - b.endedAt);
  const row = (id: string, endedAt: number, raw: Record<string, unknown>): Row => ({ id, seq: endedAt, at: endedAt, json: JSON.stringify(raw) });
  const rows: Rows = {
    session: made.session,
    solves: made.solves.map((s) => row(s.id, s.endedAt, SOLVE_KIND.encode(s as never))),
    attempts: attempts.map((a) => row(a.id, a.endedAt, ATTEMPT_KIND.encode(a as never))),
  };
  writeFileSync(file, JSON.stringify(rows));
  return rows;
}
