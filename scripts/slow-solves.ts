/**
 * What made the slow solves slow, for a coach's review:
 *
 *   bun scripts/slow-solves.ts [seconds over the usual, 2.3] [--moves] [--data=<folder or backup.json>]
 *
 * First which part of the solves went wrong how often and what it cost: a part
 * (the cross, a pair, OLL, PLL) is "lost" when it took PART_OVER_MS more than
 * its median, whatever the app calls it. That way it can be compared with what
 * the app detects. With `--moves` every slow solve turn by turn: stops, pairs
 * won and lost, where the pieces of the open pairs were, the case after every
 * whole algorithm, and the labels of the app at the turns they are about.
 *
 * "The usual" is the running median of the solves around it, so a better or a
 * worse day does not decide what is slow. A solve with a single stop over
 * INTERRUPTED_MS is left out: that was no solving.
 *
 * Without rotations recorded the turns are written with the cross down and an
 * unknown side in front. Nothing is written anywhere. DEV ONLY.
 */
import "../src/testSetup";
import "fake-indexeddb/auto";
import { type Face, type Frame, type State, applyMove, applyMoves, checks, parseAlg, solvedState, view } from "@wodzik/cubecore/core";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { currentBoundaries } from "../src/hooks/useSolveInsights";
import { heldAt } from "../src/logic/insights/f2lFlow";
import { computeFacts } from "../src/logic/insights/facts";
import { crossDownFrame, crossFaceOf, heldLetter } from "../src/logic/insights/held";
import { SLOTS, slotContents } from "../src/logic/insights/pairMistakes";
import type { Slot, SolveFacts, UnitFacts } from "../src/logic/insights/types";
import { displayItems, hasRotations, solveTokens } from "../src/logic/solveRotations";
import { storageReady } from "../src/services/db";
import { importBackup } from "../src/services/dbBackup";
import { getSolves } from "../src/services/solveStore";
import { heldSolve, loadSolveTracks, rotationSpansOf } from "../src/services/solveTracks";
import type { SolveRecord } from "../src/types/solve";
import { DATA_DIR, readInput } from "./practiceInput";

const PART_OVER_MS = 1000;
const INTERRUPTED_MS = 8000;
/** Solves the running median is taken over. */
const WINDOW = 41;
/** Stops from here on are written in front of the turn that ended them. */
const SHOWN_STOP_MS = 280;
const PARTS = ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4", "oll", "pll"] as const;

const args = process.argv.slice(2);
const MOVES = args.includes("--moves");
const slowBy = Number(args.find((a) => !a.startsWith("--")) ?? 2.3) * 1000;
const file = args.find((a) => a.startsWith("--data="))?.slice(7) ?? DATA_DIR;

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: readonly number[]) => sum(xs) / (xs.length || 1);
const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0;
};
const s2 = (ms: number) => (ms / 1000).toFixed(2);
const stamp = (at: number) => new Date(at).toLocaleString("sv");

// ─── the solves ───

interface Solve {
  rec: SolveRecord;
  facts: SolveFacts;
  cross: Frame;
  /** Over the running median. */
  over: number;
}

await storageReady();
await importBackup(JSON.stringify(readInput(file).backup));
await loadSolveTracks();

const interrupted: SolveRecord[] = [];
const solves: Solve[] = [];
for (const recorded of getSolves().filter((s) => s.method === "CFOP" && !s.isDNF && !s.excluded).sort((a, b) => a.endedAt - b.endedAt)) {
  const rec = heldSolve(recorded);
  const boundaries = currentBoundaries(rec);
  const face = crossFaceOf(boundaries);
  const facts = computeFacts(rec, boundaries, rotationSpansOf(rec) ?? null);
  if (!face || !facts || !PARTS.every((id) => facts.units.some((u) => u.id === id && u.reached))) continue;
  if (rec.moves.some((m, i) => i > 0 && m.relativeMs - rec.moves[i - 1].relativeMs > INTERRUPTED_MS)) interrupted.push(rec);
  else solves.push({ rec, facts, cross: crossDownFrame(face), over: 0 });
}
solves.forEach((s, i) => {
  const from = Math.max(0, Math.min(solves.length - WINDOW, i - (WINDOW >> 1)));
  s.over = s.rec.timeMs - median(solves.slice(from, from + WINDOW).filter((x) => x !== s).map((x) => x.rec.timeMs));
});
if (!solves.length) {
  console.error("There are no whole CFOP solves in it.");
  process.exit(1);
}

// ─── turn by turn ───

/** A slot by its colours, named as the cube is held before raw move `i`. */
function heldName(slot: Slot, { rec, cross }: Solve, i: number): string {
  const grip = heldAt(rec, i);
  if (!grip) return slot;
  const sides = [...slot].map((c) => (Object.keys(grip.face) as Face[]).find((f) => grip.face[f] === cross.face[c as Face]) ?? "?");
  return sides.sort((a, b) => "FBLR".indexOf(a) - "FBLR".indexOf(b)).join("");
}

const caseOf = (v: State): string => {
  try {
    return checks.topOriented(v) ? `PLL ${recognizePll(v)?.id ?? "done"}` : (recognizeOll(v)?.id ?? "?");
  } catch {
    return "?";
  }
};

function openPairs(s: Solve, u: UnitFacts, at: State): string {
  const held = (slot: Slot | undefined, own: Slot) => (slot ? (slot === own ? "own" : heldName(slot, s, u.startMove!)) : "top");
  const in_ = slotContents(at);
  const solved = checks.solvedPairs(at) as Slot[];
  return SLOTS.filter((p) => !solved.includes(p))
    .map((p) => `${p}${p === u.case?.slot ? "*" : ""} corner ${held(SLOTS.find((q) => in_[q].corner === p), p)}, edge ${held(SLOTS.find((q) => in_[q].edge === p), p)}`)
    .join("; ");
}

function turnByTurn(s: Solve): string[] {
  const { rec, facts, cross } = s;
  const states: State[] = [];
  let cube = applyMoves(solvedState(), rec.scramble);
  states.push(view(cube, cross));
  for (const m of rec.moves) states.push(view((cube = applyMove(cube, parseAlg(m.move)[0])), cross));
  const solved = states.map((v) => new Set(checks.solvedPairs(v) as Slot[]));
  const tokens = hasRotations(rec) ? solveTokens(rec) : solveTokens(rec).map((t) => (t.kind === "move" ? { ...t, move: heldLetter(cross, t.move) } : t));
  const gap = (i: number) => (i ? rec.moves[i].relativeMs - rec.moves[i - 1].relativeMs : 0);

  /** What raw move `i` did, as far as it is worth a word. */
  const after = (i: number, u: UnitFacts): string => {
    let out = "";
    if (u.group === "f2l") {
      // a slot opened for another pair's insert is no news
      for (const p of solved[i + 1]) if (!solved.slice(Math.max(0, i - 12), i + 1).some((x) => x.has(p))) out += `{+${p}}`;
      for (const p of solved[i]) if (!solved.slice(i + 1, i + 9).some((x) => x.has(p))) out += `{-${p}}`;
    } else if (u.group !== "cross" && i < u.endMove! && checks.f2lSolved(states[i + 1]) && rec.moves[i].move[0] !== cross.face.U) out += `<${caseOf(states[i + 1])}>`;
    for (const m of facts.mistakes) out += (m.fromMove === i ? `«${m.kind}` : "") + (m.toMove === i ? "»" : "");
    return out;
  };

  const lines = [`${stamp(rec.endedAt)}  ${s2(rec.timeMs)}  (${s2(s.over)} over the usual)${rec.planMs ? `, planned ${s2(rec.planMs)}` : ""}`];
  for (const u of facts.units) {
    if (u.startMove === null) continue;
    const label = u.case ? `, ${u.case.name}${u.case.done ? "" : " (own way)"}${u.alg ? ` [${u.alg.kind}]` : ""}` : "";
    lines.push(`  ${u.id} ${s2(u.totalMs)}, first turn after ${s2(u.gapMs)}${label}${u.group === "f2l" ? `: ${openPairs(s, u, states[u.startMove])}` : ""}`);
    const turns = displayItems(tokens, u.startMove, u.endMove!).map((d) => {
      if (d.rotation) return `[${d.move}]`;
      const wait = gap(d.first);
      let marks = "";
      for (let i = d.first; i <= d.last; i++) marks += after(i, u);
      return `${wait >= SHOWN_STOP_MS ? `(${s2(wait)}) ` : ""}${d.move}${marks}`;
    });
    lines.push(`      ${turns.join(" ")}`);
  }
  return lines;
}

// ─── the page ───

const slow = solves.filter((s) => s.over > slowBy);
const times = solves.map((s) => s.rec.timeMs);
const out: string[] = [
  `${solves.length} solves, mean ${s2(mean(times))}, median ${s2(median(times))}. ${slow.length} are more than ${s2(slowBy)} s over the running median: mean ${s2(mean(slow.map((s) => s.rec.timeMs)))}.`,
  ...(interrupted.length ? [`Left out, interrupted: ${interrupted.map((r) => `${stamp(r.endedAt)} (${s2(r.timeMs)})`).join(", ")}.`] : []),
  "",
  `Parts that took ${s2(PART_OVER_MS)} s more than their median ("lost"), against the mean of that part when it went well:`,
  "",
  "| Part | Median | Lost | Cost each | A solve | Share of slow solves | of the others |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
];
const totalOf = (s: Solve, id: string) => s.facts.units.find((u) => u.id === id)!.totalMs;
const lostParts = new Map<Solve, number>(solves.map((s) => [s, 0]));
let lostMs = 0;
for (const id of PARTS) {
  const usual = median(solves.map((s) => totalOf(s, id)));
  const isLost = (s: Solve) => totalOf(s, id) >= usual + PART_OVER_MS;
  const well = mean(solves.filter((s) => !isLost(s)).map((s) => totalOf(s, id)));
  const lost = solves.filter(isLost);
  const cost = sum(lost.map((s) => totalOf(s, id) - well));
  lostMs += cost;
  for (const s of lost) lostParts.set(s, lostParts.get(s)! + 1);
  const share = (of: readonly Solve[]) => `${Math.round((100 * of.filter(isLost).length) / (of.length || 1))} %`;
  out.push(`| ${id} | ${s2(usual)} | ${lost.length} | ${s2(cost / (lost.length || 1))} | ${s2(cost / solves.length)} | ${share(slow)} | ${share(solves.filter((s) => s.over <= slowBy))} |`);
}
out.push("", `With none lost the mean would be ${s2(mean(times) - lostMs / solves.length)}.`, "", "| Parts lost | Solves | Mean | Slow |", "| ---: | ---: | ---: | ---: |");
for (const n of [...new Set(lostParts.values())].sort((a, b) => a - b)) {
  const those = solves.filter((s) => lostParts.get(s) === n);
  out.push(`| ${n} | ${those.length} | ${s2(mean(those.map((s) => s.rec.timeMs)))} | ${those.filter((s) => s.over > slowBy).length} |`);
}
if (MOVES) for (const s of slow) out.push("", ...turnByTurn(s));
else out.push("", ...slow.map((s) => `${stamp(s.rec.endedAt)}  ${s2(s.rec.timeMs)}  +${s2(s.over)}`));

await Bun.write(Bun.stdout, `${out.join("\n")}\n`);
process.exit(0);
