/**
 * A made-up solver measured against real solves, for asking whether the coach
 * is right (docs/coach/07-simulated-learners.md). The plain one next door
 * (syntheticHistory) is kept as it is, because the tests' numbers belong to
 * it; next to real solves it is far too smooth: turns all equally long, 5 %
 * between solves instead of 18 %, a mistake in every third solve instead of
 * five in six. DEV ONLY: nothing in the app imports it.
 *
 * `HumanSkills` are the HIDDEN skills: mean values, in the units a coach would
 * use. The coach under test never sees them, only the turns they lead to.
 * `HUMAN_19` was fitted to published summaries of 1,000 smart-cube solves of
 * one solver of 19.3 s; `humanAt` moves it to another average with the ratios
 * of our own level table, for want of data (a rule of thumb).
 */

import { F2L_CASES, OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";
import type { SolveRecord, StoredSession } from "../types/solve";
import type { Slot } from "../logic/insights/types";
import { typicalAt } from "../logic/insights/levels";
import { frameForBottom } from "../logic/trainerCatalog";
import { casesOf } from "../logic/coach/cases";
import { AUFS, CROSS_FACES, DETOUR, SLOTS, type Rng, joined, physical, recordOf, rng, turns, weighted } from "./madeSolve";

/**
 * Waits are ms over the 300 a turn may take, a solve (or a pair, an
 * algorithm) on average. By name:
 *   cross-stop, cross-moves; first-pair (the wait after the cross); look:FR …
 *   (the wait before a pair into that slot, not the first); inside (waits in a
 *   pair); choice (turns too many in a pair); f2l:F2L 5 … (extra ms a time);
 *   turn:cross, turn:f2l, turn:ll (ms a move); see:oll, see:pll, and with
 *   :CASE extra; oll:OLL 33, pll:T (extra ms turning); ll-stop; auf; last-u;
 *   slips (turns taken back, a solve); slip-ms; big (share of solves with a
 *   real mishap); wrong:pll:T (chance it goes wrong when it comes up);
 *   tired (share slower by the 50th solve in a row).
 * Stops in a pair of one kind, ms a pair over the 300, none by itself:
 *   inside:early (after its first two or three turns), inside:late (before its
 *   last two or three), stop:F2L 5 … (somewhere, whenever that case comes up).
 * Nobody's by themselves either: late:2 … (extra wait before the second pair
 *   solved …), slow:BL … (extra ms turning a pair into that slot).
 */
export type HumanSkills = Record<string, number>;

export const HUMAN_19: HumanSkills = {
  "cross-stop": 850,
  "cross-moves": 8.1,
  "turn:cross": 190,
  "first-pair": 430,
  "look:FR": 300,
  "look:FL": 360,
  "look:BR": 400,
  "look:BL": 470,
  inside: 210,
  choice: 0.5,
  "turn:f2l": 148,
  "see:oll": 380,
  "see:pll": 440,
  "turn:ll": 124,
  "ll-stop": 110,
  auf: 60,
  "last-u": 90,
  slips: 1.9,
  "slip-ms": 530,
  big: 0.05,
  tired: 0,
};

/**
 * What the skills do not say: how waits and stops are spread. There are two of
 * them, so that the coach is not tuned to one made-up solver: PLAIN is the one
 * its rules were looked at with, the other (otherHuman.ts) is held back.
 */
export interface Nature {
  /** A whole gap whose part over 300 ms is `over` on average. */
  gap: (r: Rng, over: number) => number;
  turnCv: number;
  /** How much a whole solve's turning and waiting differ from the usual. */
  form: { turn: number; wait: number };
  /** Share of steps with a stop, and where it is (1 … moves − 1). */
  stopShare: number;
  stopAt: (r: Rng, moves: number) => number;
  /** Pairs to choose from: the one with the fewest turns is taken. */
  choice: number;
}

/** Mean ms a mishap costs (several turns, a look, all of them back). */
const BIG_MS = 3000;
/** Turning by the pair's place in the order: the last has the fewest cases left and the most room. */
const PLACE = [1.13, 1.08, 0.99, 0.8];
/** Where turns are taken back: cross, four pairs, OLL, PLL (counts of the same source). */
const SLIP_IN = [172, 292, 294, 301, 323, 311, 329];
/** One relative spread of waits and of turns, as measured. */
const WAIT_CV = 0.65;
const TURN_CV = 0.62;

const chanceOf = new Map<string, number>();
const caseChance = (kind: "oll" | "pll", name: string) => {
  if (!chanceOf.size) for (const k of ["oll", "pll"] as const) for (const c of casesOf(k)) chanceOf.set(`${k}:${c.name}`, c.chance!);
  return chanceOf.get(`${kind}:${name}`) ?? 0;
};

/**
 * Mean ms a solve gets longer with one unit more of a skill. This is what
 * makes a weakness's true size known without asking the coach.
 */
export function weightOf(skill: string, s: HumanSkills): number {
  const [a, b, ...c] = skill.split(":");
  if (skill === "cross-stop" || skill === "first-pair" || skill === "see:oll" || skill === "see:pll") return 1;
  if (skill === "cross-moves") return s["turn:cross"] * 1.25;
  if (a === "look") return 0.75;
  if (a === "late" || a === "slow") return 1;
  if (skill === "inside" || a === "inside") return 4;
  if (a === "stop") return 4 / F2L_CASES.length;
  if (skill === "choice") return 4 * s["turn:f2l"] * 1.1;
  if (skill === "turn:cross") return s["cross-moves"] * 1.25;
  if (skill === "turn:f2l") return 35;
  if (skill === "turn:ll") return 27;
  if (skill === "ll-stop") return 2;
  if (skill === "auf") return 1.5;
  if (skill === "last-u") return 0.75;
  if (skill === "slips") return s["slip-ms"];
  if (skill === "slip-ms") return s.slips;
  if (skill === "big") return BIG_MS;
  if (a === "f2l") return 4 / F2L_CASES.length;
  if (a === "oll" || a === "pll") return caseChance(a, b);
  if (a === "see") return caseChance(b as "oll" | "pll", c.join(":"));
  if (a === "wrong") return caseChance(b as "oll" | "pll", c.join(":")) * BIG_MS;
  return 0;
}

const FROM = typicalAt(19_270);
/** A solver of this average with no weakness: every skill as large as the average leads to expect. */
export function humanAt(averageMs: number): HumanSkills {
  const t = typicalAt(averageMs);
  const by = (k: keyof typeof t.parts) => t.parts[k] / FROM.parts[k];
  const inF2l = t.parts.f2lTurn / t.f2lMoves / (FROM.parts.f2lTurn / FROM.f2lMoves);
  const H = HUMAN_19;
  const s: HumanSkills = {
    ...H,
    "cross-stop": H["cross-stop"] * by("f2lBetween"),
    "cross-moves": H["cross-moves"] * (t.crossMoves / FROM.crossMoves),
    "turn:cross": H["turn:cross"] * by("cross"),
    "first-pair": H["first-pair"] * by("f2lBetween"),
    inside: H.inside * by("f2lInside"),
    choice: H.choice * (t.f2lMoves / FROM.f2lMoves) ** 4,
    "turn:f2l": H["turn:f2l"] * inF2l,
    "see:oll": H["see:oll"] * by("ollRecog"),
    "see:pll": H["see:pll"] * by("pllRecog"),
    "turn:ll": H["turn:ll"] * by("pllExec"),
    "ll-stop": H["ll-stop"] * by("pllRecog"),
    auf: H.auf * by("auf"),
    "last-u": H["last-u"] * by("auf"),
    slips: H.slips * by("mistakes") ** 0.6,
    "slip-ms": H["slip-ms"] * by("mistakes") ** 0.4,
    big: H.big * by("mistakes") ** 0.6,
  };
  for (const x of SLOTS) s[`look:${x}`] = H[`look:${x}`] * by("f2lBetween");
  return s;
}

/** Nobody is equally good at everything: some cases nicer than others, and `cv` on every skill. */
export function person(base: HumanSkills, r: Rng, cv: number): HumanSkills {
  const s: HumanSkills = {};
  for (const [k, v] of Object.entries(base)) s[k] = k === "tired" || k === "slip-ms" ? v : v * (k.startsWith("turn:") || k === "cross-moves" ? r.spread(1, cv / 4) : r.spread(1, cv));
  const size = base["turn:ll"] / HUMAN_19["turn:ll"];
  // a case is never quicker than knowing it well: its extra is measured from there
  for (const c of F2L_CASES) s[`f2l:${c.id}`] = Math.abs(r.normal()) * 230 * size;
  for (const kind of ["oll", "pll"] as const)
    for (const c of casesOf(kind)) {
      s[`${kind}:${c.name}`] = Math.abs(r.normal()) * 260 * size;
      s[`see:${kind}:${c.name}`] = Math.abs(r.normal()) * 190 * size;
    }
  return s;
}

/** Upper half of the normal curve. */
const phi = (x: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
};
const gapCache = new Map<number, number>();
/** The mean of a whole gap whose part over 300 ms is `wait` on average: short ones hide in the turning. */
export function gapFor(wait: number): number {
  const key = Math.round(wait);
  const known = gapCache.get(key);
  if (known) return known;
  const sd = Math.sqrt(Math.log(1 + WAIT_CV ** 2));
  const over = (m: number) => {
    const d = (Math.log(m / 300) + (sd * sd) / 2) / sd;
    return m * phi(d) - 300 * phi(d - sd);
  };
  let lo = 20;
  let hi = 300 + key * 2 + 200;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (over(m) < key) lo = m;
    else hi = m;
  }
  gapCache.set(key, lo);
  return lo;
}

export const PLAIN: Nature = {
  gap: (r, over) => r.spread(gapFor(over), WAIT_CV),
  turnCv: TURN_CV,
  form: { turn: 0.06, wait: 0.2 },
  stopShare: 0.55,
  stopAt: (r, n) => 1 + Math.floor(r.next() * (n - 1)),
  choice: 1,
};

export interface HumanSolve {
  id: string;
  sessionId: string;
  endedAt: number;
  /** Solves since the last long break. */
  inSitting: number;
  dayForm: number;
}

const OPPOSITE: Record<string, string> = { R: "L", L: "R", U: "D", D: "U", F: "B", B: "F" };
const FRAME = frameForBottom("U");

/** One solve by these skills. */
export function humanSolve(s: HumanSkills, r: Rng, at: HumanSolve, nature: Nature = PLAIN): SolveRecord {
  const form = at.dayForm * (1 + s.tired * Math.min(1, at.inSitting / 50));
  const turning = form * r.spread(1, nature.form.turn);
  const waiting = form * r.spread(1, nature.form.wait);
  const timed: { move: string; relativeMs: number }[] = [];
  let now = 0;
  let count = 0;
  let lastFace = "";
  const push = (m: string, gap: number, per: number) => {
    now += timed.length ? Math.max(22, gap) : 0;
    const f = physical(FRAME, m);
    if (m.endsWith("2")) {
      timed.push({ move: f[0], relativeMs: Math.round(now) });
      now += Math.max(25, r.spread(per * 0.8, nature.turnCv));
      timed.push({ move: f[0], relativeMs: Math.round(now) });
    } else timed.push({ move: f, relativeMs: Math.round(now) });
    lastFace = m[0];
    count++;
  };
  /** Two turns of opposite faces go almost together. */
  const fast = (m: string, per: number) => r.spread(OPPOSITE[m[0]] === lastFace ? per * 0.45 : per, nature.turnCv);
  const wait = (ms: number) => nature.gap(r, Math.max(0, ms) * waiting);

  // what goes wrong: turns taken back anywhere, now and then a real mishap
  const slipAt = SLIP_IN.map(() => 0);
  let left = Math.exp(-s.slips);
  let x = r.next();
  while (x > left && slipAt.reduce((a, b) => a + b, 0) < 9) {
    let y = r.next() * SLIP_IN.reduce((a, b) => a + b, 0);
    slipAt[SLIP_IN.findIndex((w) => (y -= w) <= 0)]++;
    x *= r.next();
  }
  left = 0;
  const bigIn = r.next() < s.big ? Math.floor(r.next() * 7) : -1;

  const step = (n: number, moves: readonly string[], first: number, per: number, stops: { mean: number; at?: number }, wrong = false, more: readonly { mean: number; at: number }[] = []) => {
    const slips = Array.from({ length: slipAt[n] }, () => Math.floor(r.next() * moves.length));
    const bad = bigIn === n || wrong ? 1 + Math.floor(r.next() * (moves.length - 1)) : -1;
    // the stops of a step are one or two, not a little of each turn
    const stopAt = new Map<number, number>();
    const place = stops.at ?? nature.stopAt(r, moves.length);
    const share = stops.at === undefined ? nature.stopShare : 1;
    if (moves.length > 1 && stops.mean > 0 && r.next() < share) stopAt.set(place, stops.mean / share);
    for (const x of more) if (x.at > 0 && x.at < moves.length) stopAt.set(x.at, (stopAt.get(x.at) ?? 0) + x.mean);
    moves.forEach((m, i) => {
      let gap = i === 0 && first >= 0 ? wait(first) : fast(m, per);
      if (stopAt.has(i)) gap = Math.max(gap, wait(stopAt.get(i)!));
      for (const k of slips)
        if (k === i) {
          const options = CROSS_FACES.filter((f) => f !== m[0] && f !== lastFace && (n > 0 ? f !== "D" : true));
          const f = r.next() < 0.5 && options.includes("U") ? "U" : r.pick(options);
          const dir = r.next() < 0.5 ? "" : "'";
          push(f + dir, gap, per);
          push(f + (dir ? "" : "'"), r.spread(Math.max(60, s["slip-ms"] - per), 0.9), per);
          gap = fast(m, per);
        }
      if (i === bad) {
        // the wrong turns, a look, all of them back, a look
        const wrongTurns: string[] = [];
        for (let k = 0; k < 3; k++) wrongTurns.push(r.pick(["R", "L", "F", "B", "U"].filter((f) => f !== (wrongTurns.at(-1) ?? m)[0] && f !== (k ? "" : lastFace))));
        wrongTurns.forEach((w, k) => push(w, k ? fast(w, per) : gap, per));
        [...wrongTurns].reverse().forEach((w, k) => push(`${w}'`, k ? fast(w, per) : r.spread(BIG_MS * 0.45, 0.5), per));
        gap = r.spread(BIG_MS * 0.27, 0.5);
      }
      push(m, gap, per);
    });
  };

  const crossLen = Math.max(4, Math.round(s["cross-moves"] + r.normal() * 1.7));
  const cross: string[] = [];
  while (cross.length < crossLen) {
    const f = r.pick(cross.length === crossLen - 1 ? ["R", "L", "F", "B"] : CROSS_FACES);
    if (f !== cross.at(-1)?.[0]) cross.push(f + r.pick(["", "'", "2"]));
  }
  step(0, cross, -1, s["turn:cross"] * turning, { mean: s["cross-stop"] });

  const order = [...SLOTS];
  for (let i = 3; i > 0; i--) {
    const j = Math.floor(r.next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((slot: Slot, k) => {
    const way = (x: (typeof F2L_CASES)[number]) => turns(`${r.pick(AUFS)} ${(x.algs as Record<Slot, string>)[slot]}`.trim());
    let c = r.pick(F2L_CASES);
    let moves = way(c);
    // of the pairs still open, the shortest
    for (let i = 1; i < Math.min(nature.choice, 4 - k); i++) {
      const other = r.pick(F2L_CASES);
      const its = way(other);
      if (its.length < moves.length) [c, moves] = [other, its];
    }
    if (r.next() < s.choice / 4) moves = joined([...DETOUR[slot], ...moves]);
    const per = s["turn:f2l"] * PLACE[k] * turning + ((s[`f2l:${c.id}`] ?? 0) + (s[`slow:${slot}`] ?? 0)) / moves.length;
    const more: { mean: number; at: number }[] = [];
    // a stop in every other pair, twice as long
    const now = (key: string, at: () => number) => s[key] && r.next() < 0.5 && more.push({ mean: s[key] * 2, at: at() });
    now("inside:early", () => 2 + Math.floor(r.next() * 2));
    now("inside:late", () => moves.length - 2 - Math.floor(r.next() * 2));
    if (s[`stop:${c.id}`]) more.push({ mean: s[`stop:${c.id}`], at: nature.stopAt(r, moves.length) });
    step(k + 1, moves, k ? s[`look:${slot}`] + (s[`late:${k + 1}`] ?? 0) : s["first-pair"], per, { mean: s.inside }, false, more);
  });

  (["oll", "pll"] as const).forEach((kind, k) => {
    const name = weighted(r, kind);
    const auf = r.pick(AUFS);
    const body = turns((kind === "oll" ? OLL_CASES : PLL_CASES).find((c) => c.id === name)!.alg);
    const moves = joined([...(auf ? [auf] : []), ...body]);
    const per = s["turn:ll"] * turning + (s[`${kind}:${name}`] ?? 0) / moves.length;
    // a wait at the turned top, or somewhere in the algorithm
    const inside = auf && r.next() < 0.5 ? { mean: s.auf * 2, at: 1 } : { mean: s["ll-stop"] * (auf ? 2 : 1) };
    step(5 + k, moves, s[`see:${kind}`] + (s[`see:${kind}:${name}`] ?? 0), per, inside, r.next() < (s[`wrong:${kind}:${name}`] ?? 0));
  });
  const last = r.pick(AUFS);
  if (last && last[0] !== lastFace) push(last, wait(s["last-u"]), s["turn:ll"] * turning);

  return recordOf({ id: at.id, sessionId: at.sessionId, timed, endedAt: at.endedAt, moveCount: count });
}

export const humanSession = (id: string): StoredSession => ({ id, name: "Main", inspectionMode: "wca", customInspectionSeconds: 15, inputMethod: "cube", startingStage: "scratch", solveMethod: "CFOP", moveCountOnly: false });

/** A history without learning: `perDay` solves a day in one sitting, 50 s apart. */
export function humanHistory({ skills, nature = PLAIN, solves = 400, seed = 1, perDay = 15, endAt = Date.UTC(2026, 11, 26, 11), warmup = 400 }: { skills: HumanSkills; nature?: Nature; solves?: number; seed?: number; perDay?: number; endAt?: number; warmup?: number }): SolveRecord[] {
  const r = rng(seed);
  let dayForm = 1;
  const lastDay = Math.floor((solves - 1) / perDay);
  return Array.from({ length: solves }, (_, n) => {
    const inSitting = n % perDay;
    const day = Math.floor(n / perDay);
    if (!inSitting) dayForm = 1 + r.normal() * 0.02;
    const today = Math.min(perDay, solves - day * perDay);
    const cold = inSitting < 5 ? 1 + warmup / 19_000 : 1;
    return humanSolve(skills, r, { id: `human-${seed}-${n}`, sessionId: "human", endedAt: endAt - (lastDay - day) * 86_400_000 - (today - 1 - inSitting) * 50_000, inSitting, dayForm: dayForm * cold }, nature);
  });
}
