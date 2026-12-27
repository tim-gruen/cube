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

import { applyMoves, checks, invert, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { F2L_CASES, OLL_CASES, PLL_CASES, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import type { SolveRecord, StoredSession } from "../types/solve";
import type { Slot } from "../logic/insights/types";
import { typicalAt } from "../logic/insights/levels";
import { frameForBottom } from "../logic/trainerCatalog";
import type { RotationSpan } from "../logic/insights/rotations";
import { AUFS, CROSS_FACES, DETOUR, SLOTS, joined, physical, recordOf, rng, turns, weighted } from "./madeSolve";

export { rng };

export interface Plants {
  /** Extra ms by case: "oll:OLL 33", "pll:Ga", "f2l:F2L 25"; `see`: on recognition, else on turning. */
  cases?: Record<string, { ms: number; see?: boolean }>;
  /** These are done with two algorithms, the second after a look of this long: "oll:OLL 44". */
  twoSteps?: { cases: string[]; ms: number };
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

const twoCache = new Map<string, [string[], string[]] | null>();
/** A case as a two-look solver does it: the edges (OLL) or the corners (PLL) first, then the rest. Null: it cannot be done so. */
function inTwo(kind: "oll" | "pll", name: string): [string[], string[]] | null {
  const key = `${kind}:${name}`;
  if (twoCache.has(key)) return twoCache.get(key)!;
  const cases = kind === "oll" ? OLL_CASES : PLL_CASES;
  const algOf = (id: string) => turns(cases.find((c) => c.id === id)!.alg);
  const start = applyMoves(solvedState(), invert(parseAlg(algOf(name).join(" "))));
  const first = kind === "oll" ? ["OLL 45", "OLL 44"] : ["T", "Y"];
  const last = kind === "oll" ? ["OLL 21", "OLL 22", "OLL 23", "OLL 24", "OLL 25", "OLL 26", "OLL 27"] : ["Ua", "Ub", "H", "Z"];
  let found: [string[], string[]] | null = null;
  for (const f of first.filter((x) => x !== name))
    for (const auf of AUFS) {
      const a = [...(auf ? [auf] : []), ...algOf(f)];
      const mid = applyMoves(start, a.join(" "));
      const m = kind === "oll" ? recognizeOll(mid) : checks.topOriented(mid) ? recognizePll(mid) : null;
      if (found || !m || !last.includes(m.id)) continue;
      for (const pre of AUFS) {
        const b = [...(pre ? [pre] : []), ...algOf(m.id)];
        const end = applyMoves(mid, b.join(" "));
        if (!found && (kind === "oll" ? checks.topOriented(end) : recognizePll(end) === null)) found = [a, b];
      }
    }
  twoCache.set(key, found);
  return found;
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
      const two = plants.twoSteps?.cases.includes(`${kind}:${name}`) ? inTwo(kind, name) : null;
      if (two) {
        const [a, b] = two;
        const moves = [...a, ...b];
        // each as long as a whole one of its length
        const each = ((exec - 300) * (0.5 + (0.75 * moves.length) / meanLen) * form) / moves.length;
        steps.push({ case: name, moves, waitMs: wait(see, 0.5), perMove: Math.max(60, each), stop: { at: a.length, ms: r.spread(plants.twoSteps!.ms, 0.3) } });
        return;
      }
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

    const id = `synthetic-${seed}-${n}`;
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
    out.push({ ...recordOf({ id, sessionId: session.id, timed, endedAt, moveCount: whole }), ...(planMs ? { planMs } : {}) });
  }
  return { solves: out, spans, session };
}
