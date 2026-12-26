/**
 * A made-up solving history, for the coach's tests and for looking at the
 * page (scripts/coach-seed.ts). DEV ONLY: nothing in the app imports it.
 *
 * Every solve is a real CFOP solve: built backwards from the solved cube
 * (inverse PLL, OLL, four F2L cases, a cross of random turns), so stage
 * detection, case recognition and the facts run on it exactly as on a
 * recorded one. Its timing follows a solver of a given average whose parts
 * are what levels.ts calls typical (the NEUTRAL solver: no weakness), with
 * the noise of real solving: form of the day, of the solve, of every turn,
 * some cases a little nicer than others, undone moves. `plants` add known
 * weaknesses on top. Same seed, same history.
 */

import { type Frame, applyMoves, formatAlg, invert, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { F2L_CASES, OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";
import type { SolveRecord, StoredSession } from "../types/solve";
import type { Slot } from "../logic/insights/types";
import { typicalAt } from "../logic/insights/levels";
import { casesOf } from "../logic/coach/cases";
import { frameForBottom } from "../logic/trainerCatalog";
import { computeStageBoundaries } from "../logic/stageDetection/methodTracker";
import { cfopStageDetector } from "../logic/stageDetection/cfopStages";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";
import type { RotationSpan } from "../logic/insights/rotations";

export interface Plants {
  /** Extra ms by case: "oll:OLL 33", "pll:Ga", "f2l:F2L 25"; `see`: on recognition, else on turning. */
  cases?: Record<string, { ms: number; see?: boolean }>;
  /** Waiting more after the cross, before the first pair. */
  firstPairMs?: number;
  /** Waiting more before every pair. */
  pairWaitMs?: number;
  /** Pairs into these slots take this much longer. */
  slots?: Partial<Record<Slot, number>>;
  /** Extra stop inside the cross. */
  crossPauseMs?: number;
  /** Each pair begins with four moves that only make another case of it (in and out of its own free slot). */
  detours?: boolean;
  /** The first three solves of a sitting slower by this. */
  warmupMs?: number;
  /** Share of solves with an undone sequence, and its length. */
  mistakeShare?: number;
  mistakeMs?: number;
  /** Where it happens: at turn `at` of the cross, a pair, the OLL or the PLL (only of `case`). Default: right after a pair's first turn. */
  mistakeIn?: { step: "cross" | "pair" | "oll" | "pll"; at: number; case?: string };
  /** Regrips per solve (gyroscope), and what each costs. */
  rotations?: { perSolve: number; ms: number };
  /** Cross faster by this for each second of planning (planMs recorded). */
  planning?: number;
}
export interface HistoryOptions {
  solves?: number;
  seed?: number;
  /** Average at the start and the end, ms. */
  fromMs?: number;
  toMs?: number;
  /** When the last solve ended (epoch ms). */
  endAt?: number;
  /** Solving days up to it. */
  days?: number;
  plants?: Plants;
  /** From this share of the history on, these plants instead (a weakness trained away). */
  later?: { from: number; plants: Plants };
}
export interface History {
  solves: (SolveRecord & { planMs?: number })[];
  /** By solve id: what the orientation track would have given (plants.rotations). */
  spans: Map<string, RotationSpan[]>;
  session: StoredSession;
}

const SLOTS: Slot[] = ["FR", "FL", "BR", "BL"];
const AUFS = ["", "U", "U2", "U'"];
/** Into the slot and out again: breaks nothing that is solved. */
const DETOUR: Record<Slot, string[]> = { FR: ["R", "U", "R'", "U"], FL: ["L'", "U'", "L", "U'"], BR: ["R'", "U'", "R", "U'"], BL: ["L", "U", "L'", "U"] };
const CROSS_FACES = ["R", "L", "F", "B", "D", "U"];

export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return {
    next,
    normal,
    pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
    /** Lognormal with this mean and this relative spread. */
    spread: (m: number, cv: number) => {
      const s2 = Math.log(1 + cv * cv);
      return m * Math.exp(normal() * Math.sqrt(s2) - s2 / 2);
    },
  };
}
type Rng = ReturnType<typeof rng>;

/** Face turns of an algorithm, centres where they are; neighbours on one face joined. */
const turnsCache = new Map<string, string[]>();
function turns(alg: string): string[] {
  let t = turnsCache.get(alg);
  if (!t) turnsCache.set(alg, (t = joined(formatAlg(toFaceTurns(alg).moves).split(" ").filter(Boolean))));
  return t;
}
const quarter = (m: string) => (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1);
function joined(moves: readonly string[]): string[] {
  const out: string[] = [];
  for (const m of moves) {
    const last = out.at(-1);
    if (last?.[0] !== m[0]) out.push(m);
    else {
      const q = (quarter(last) + quarter(m)) % 4;
      out.pop();
      if (q) out.push(m[0] + ["", "", "2", "'"][q]);
    }
  }
  return out;
}
/** A canonical turn (cross on D) as the physical face it is, held in `frame`. */
const physical = (frame: Frame, m: string) => frame.face[m[0] as keyof typeof frame.face] + m.slice(1);

const weighted = (r: Rng, kind: "oll" | "pll") => {
  const cs = casesOf(kind);
  let x = r.next() * cs.reduce((a, c) => a + c.chance!, 0);
  for (const c of cs) if ((x -= c.chance!) <= 0) return c.name;
  return cs[cs.length - 1].name;
};

interface Step {
  moves: string[];
  /** Waiting before its first move, over the 300 ms a turn may take. */
  waitMs: number;
  /** Time of a move. */
  perMove: number;
  /** A stop before move k. */
  stop?: { at: number; ms: number };
  /** Undone moves put in before move k. */
  slip?: { at: number; ms: number };
  case?: string;
}

export function syntheticHistory(options: HistoryOptions = {}): History {
  const { solves: count = 400, seed = 1, fromMs = 15600, toMs = 14900, endAt = Date.UTC(2026, 11, 26, 11), days = 40, later } = options;
  const r = rng(seed);
  const session: StoredSession = { id: "synthetic-session", name: "Main", inspectionMode: "wca", customInspectionSeconds: 15, inputMethod: "cube", startingStage: "scratch", solveMethod: "CFOP", moveCountOnly: false };
  const frame = frameForBottom("U");
  const nice = new Map<string, number>();
  const nicety = (k: string) => {
    if (!nice.has(k)) nice.set(k, r.normal() * 80);
    return nice.get(k)!;
  };
  const spans = new Map<string, RotationSpan[]>();
  const out: History["solves"] = [];
  const perDay = Math.max(1, Math.round(count / days));
  let dayForm = 1;

  for (let n = 0; n < count; n++) {
    const inDay = n % perDay;
    if (inDay === 0) dayForm = 1 + r.normal() * 0.02;
    const day = Math.floor(n / perDay);
    const lastDay = Math.floor((count - 1) / perDay);
    // one sitting a day, a solve about every 50 s, the last one ending at endAt
    const endedAt = Math.round(endAt - (lastDay - day) * (days / (lastDay + 1)) * 86_400_000 - (Math.min(perDay, count - day * perDay) - 1 - inDay) * 50_000);
    const plants = later && n / count >= later.from ? later.plants : (options.plants ?? {});
    const avg = fromMs + ((toMs - fromMs) * n) / Math.max(1, count - 1);
    const t = typicalAt(avg);
    const form = dayForm * (1 + r.normal() * 0.045);
    const wait = (m: number, cv = 0.7) => (m <= 0 ? 0 : r.spread(m * form, cv));

    // the cross: turns that leave no face twice in a row
    const planMs = plants.planning ? Math.round(4000 + r.next() * 10_000) : undefined;
    const cross: string[] = [];
    const crossLen = Math.max(5, Math.round(t.crossMoves + r.normal() * 1));
    while (cross.length < crossLen) {
      const f = r.pick(cross.length === crossLen - 1 ? ["R", "L", "F", "B"] : CROSS_FACES);
      if (f === cross.at(-1)?.[0]) continue;
      cross.push(f + r.pick(["", "'", "2"]));
    }
    const steps: Step[] = [];
    const crossStop = wait(t.parts.cross * 0.15) + (plants.crossPauseMs ? r.spread(plants.crossPauseMs, 0.4) : 0) + (planMs && plants.planning ? (14_000 - planMs) * 0.001 * plants.planning : 0);
    steps.push({ moves: cross, waitMs: 0, perMove: (t.parts.cross * 0.75 * form) / (crossLen - 1), stop: { at: Math.ceil(crossLen / 2), ms: crossStop } });

    // four pairs, in any order
    const order = [...SLOTS].sort(() => r.next() - 0.5);
    const perF2l = (t.parts.f2lTurn - 1200) / (t.f2lMoves - 4);
    order.forEach((slot, k) => {
      const c = r.pick(F2L_CASES);
      const alg = turns(`${r.pick(AUFS)} ${(c.algs as Record<Slot, string>)[slot]}`.trim());
      const moves = plants.detours ? joined([...DETOUR[slot], ...alg]) : alg;
      const plant = plants.cases?.[`f2l:${c.id}`]?.ms ?? 0;
      const slow = plants.slots?.[slot] ?? 0;
      steps.push({
        moves,
        waitMs: wait(t.parts.f2lBetween / 4) + (k === 0 && plants.firstPairMs ? r.spread(plants.firstPairMs, 0.4) : 0) + (slow ? r.spread(slow / 2, 0.4) : 0) + (plants.pairWaitMs ? r.spread(plants.pairWaitMs, 0.4) : 0),
        perMove: perF2l * form * (1 + nicety(`f2l:${c.id}`) / 2400) + (slow / 2 + plant) / Math.max(1, moves.length - 1),
        stop: { at: 1, ms: r.next() < 0.4 ? wait(t.parts.f2lInside / 4 / 0.4, 0.5) : 0 },
      });
    });

    // the last layer: 45 % of its time is the same for every case, the rest goes with the algorithm's length
    const layer = (kind: "oll" | "pll", see: number, exec: number, meanLen: number) => {
      const name = weighted(r, kind);
      const alg = (kind === "oll" ? OLL_CASES : PLL_CASES).find((c) => c.id === name)!.alg;
      const plant = plants.cases?.[`${kind}:${name}`];
      const auf = r.pick(AUFS);
      const body = turns(alg);
      const moves = joined([...(auf ? [auf] : []), ...body]);
      const total = (exec - 300) * (0.25 + (0.75 * body.length) / meanLen) * form + nicety(`${kind}:${name}`) + (plant && !plant.see ? r.spread(plant.ms, 0.3) : 0);
      steps.push({ case: name, moves, waitMs: wait(see, 0.5) + (plant?.see ? r.spread(plant.ms, 0.3) : 0), perMove: Math.max(60, total / Math.max(1, moves.length - 1)), stop: auf ? { at: 1, ms: wait(t.parts.auf / 1.5) } : undefined });
    };
    layer("oll", t.parts.ollRecog, t.parts.ollExec - 120, 10.5);
    layer("pll", t.parts.pllRecog, t.parts.pllExec - 420, 13.5);
    const last = r.pick(AUFS);
    if (last) steps.push({ moves: [last], waitMs: 0, perMove: 230 });

    const share = plants.mistakeShare ?? 0.35;
    if (r.next() < share) {
      const slip = { at: 1, ms: 0 };
      const pair = 1 + Math.floor(r.next() * 4);
      slip.ms = r.spread(plants.mistakeMs ?? t.parts.mistakes / 0.35, 0.6);
      const m = plants.mistakeIn;
      const step = steps[!m || m.step === "pair" ? pair : { cross: 0, oll: 5, pll: 6 }[m.step]];
      if (!m?.case || step.case === m.case) step.slip = { ...slip, at: m ? Math.min(m.at, step.moves.length - 1) : 1 };
    }
    const warm = plants.warmupMs && inDay < 3 ? r.spread(plants.warmupMs, 0.3) : 0;
    const whole = steps.reduce((a, s) => a + s.moves.length, 0);

    // one after the other, with times
    const timed: { move: string; relativeMs: number }[] = [];
    let at = 0;
    const turn = (m: string, gap: number) => {
      at += timed.length === 0 ? 0 : Math.max(35, gap);
      const f = physical(frame, m);
      if (m.endsWith("2")) {
        timed.push({ move: f[0], relativeMs: Math.round(at) });
        at += 60;
        timed.push({ move: f[0], relativeMs: Math.round(at) });
      } else timed.push({ move: f, relativeMs: Math.round(at) });
    };
    steps.forEach((s) =>
      s.moves.forEach((m, i) => {
        const stop = s.stop && s.stop.at === i ? s.stop.ms : 0;
        if (s.slip && s.slip.at === i) {
          // a wrong turn, a look, and back; a second one when it is long
          const f = m[0] === "R" ? "L" : "R";
          turn(f, r.spread(s.perMove, 0.25));
          turn(`${f}'`, Math.max(80, s.slip.ms - s.perMove));
        }
        const usual = r.spread(s.perMove - (m.endsWith("2") ? 0 : 0), 0.22);
        turn(m, i === 0 && s.waitMs > 0 ? 300 + s.waitMs + warm / whole : usual + stop + (stop ? 300 - Math.min(300, usual) : 0) + warm / whole);
      })
    );

    const scramble = formatAlg(invert(parseAlg(timed.map((x) => x.move).join(" "))));
    const id = `synthetic-${seed}-${n}`;
    const start = applyMoves(solvedState(), scramble);
    const timeMs = timed[timed.length - 1].relativeMs;
    if (plants.rotations) {
      const list: RotationSpan[] = [];
      for (let k = 0; k < plants.rotations.perSolve; k++) {
        const j = 10 + Math.floor(r.next() * 25);
        // the regrip opens a gap of its own: everything after it moves back
        const ms = Math.round(r.spread(plants.rotations.ms, 0.25)) + 300;
        for (let x = j; x < timed.length; x++) timed[x].relativeMs += ms;
        for (const s of list) if (s.after >= j) (s.fromMs += ms), (s.toMs += ms);
        list.push({ move: r.pick(["y", "y'"]), fromMs: timed[j - 1].relativeMs + 20, toMs: timed[j].relativeMs - 150, after: j });
      }
      spans.set(id, list);
    }
    const endMs = Math.max(timeMs, timed[timed.length - 1].relativeMs);
    const startedAt = endedAt - endMs;
    out.push({
      id,
      sessionId: session.id,
      method: "CFOP",
      startMethod: "cube-move",
      stopMethod: "cube-solved",
      timerStartedAt: startedAt,
      firstMoveAt: startedAt,
      timeToFirstMoveMs: 0,
      endedAt,
      timeMs: endMs,
      scramble,
      scrambleMoves: scramble.split(" "),
      moves: timed.map((x) => ({ ...x, timestamp: startedAt + x.relativeMs, phase: "active" as const })),
      reducedMoves: [],
      moveCount: whole,
      tps: whole / (endMs / 1000),
      cfop: computeStageBoundaries(cfopStageDetector, timed, start),
      roux: [],
      lbl: [],
      stagesVersion: STAGES_VERSION,
      isDNF: false,
      ...(planMs ? { planMs } : {}),
    });
  }
  return { solves: out, spans, session };
}
