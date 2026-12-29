/**
 * One practice day in readable form, for a coach's review:
 *
 *   bun scripts/day.ts [date] [device] [--moves] [--data=<folder>]
 *   bun scripts/day.ts backup.json [date] [--moves]
 *
 * The day (it ends at 4 in the morning, as in the app) with every block of the
 * plan, then everything in the order it was done: each exercise with its tries
 * and what was missed, each solve with its stages, waits and turns; then what
 * the coach said, and the plan he would make now, from the data up to the end
 * of that day and with the rules of this checkout. Without a date: the newest
 * day there is. `--moves`: the turns of every try and solve as well.
 *
 * Input: the folder scripts/pull-data.ts has fetched, with the solves of all
 * computers (`device`: a part of the name of the only one wanted), or a backup
 * saved in the settings of the app. It is loaded into a database in memory;
 * nothing is written anywhere.
 */
import "../src/testSetup";
import "fake-indexeddb/auto";
import { crossWords, readCrossSolve } from "../src/logic/crossTraining/crossSolves";
import { currentBoundaries } from "../src/hooks/useSolveInsights";
import { buildBaselines } from "../src/logic/insights/baselines";
import { computeFacts } from "../src/logic/insights/facts";
import { takeawayOf } from "../src/logic/insights/takeaway";
import type { SolveFacts } from "../src/logic/insights/types";
import { headline as checkupHeadline, because, reason } from "../src/logic/checkup/words";
import { findingsOf } from "../src/logic/coach/findings";
import { dayOf, gapOf, meanParts, progressOf } from "../src/logic/coach/goal";
import { exerciseName } from "../src/logic/coach/names";
import { type CoachAttempt, isPassed, shareAttempts, shareSolves, solveTry } from "../src/logic/coach/progress";
import { practised } from "../src/logic/coach/review";
import { endText, reachedText, thinkOf } from "../src/logic/coach/session";
import { type CoachRow, PARTS, PART_LABEL, type StoredBlock, type StoredPlan, isSlowSet } from "../src/logic/coach/types";
import { STEP_NAME, stepOf } from "../src/logic/lookahead/steps";
import { collapseIdenticalMoves } from "../src/logic/moveReduction";
import { checkups } from "../src/services/checkup";
import { coachSnapshot, coachSolves, onCoachData, openCoachData, rowOfSolve } from "../src/services/coachData";
import { blockTries, ensurePlan, goalChoice, levelFor, planAfterToday, stopsToday, planMinutes, reloadCoach, storedPlans, todaysPlan } from "../src/services/coachPlan";
import { storageReady } from "../src/services/db";
import { importBackup } from "../src/services/dbBackup";
import { f2lPatternsSnapshot, onF2lPatterns, openF2lPatterns } from "../src/services/f2lPatterns";
import { lookaheadSettings } from "../src/services/lookahead";
import { rotationSpansOf } from "../src/services/solveTracks";
import { getSessions, getSolves } from "../src/services/solveStore";
import { getTrainerAttempts } from "../src/services/trainerStore";
import { onTurning, openTurning, turningSnapshot } from "../src/services/turning";
import type { SolveRecord } from "../src/types/solve";
import type { TrainerAttempt } from "../src/types/trainer";
import { DATA_DIR, type Input, readInput } from "./practiceInput";

// ─── what was asked for ───

const args = process.argv.slice(2);
const MOVES = args.includes("--moves");
const words = args.filter((a) => !a.startsWith("--"));
const isFile = (a: string) => /\.json$/i.test(a);
const isDay = (a: string) => /^\d{4}-\d\d-\d\d$/.test(a);
const file = words.find(isFile) ?? args.find((a) => a.startsWith("--data="))?.slice(7) ?? DATA_DIR;
const asked = words.find(isDay);
const device = words.filter((a) => !isFile(a) && !isDay(a)).join(" ") || undefined;

// ─── words ───

const out: string[] = [];
const line = (s = "") => void out.push(s);
const title = (s: string) => out.push("", `## ${s}`, "");
const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const s2 = (ms: number) => (ms / 1000 || 0).toFixed(2).replace(/^-0.00$/, "0.00");
const pad = (n: number) => String(n).padStart(2, "0");
const clock = (at: number, seconds = true) => {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}${seconds ? `:${pad(d.getSeconds())}` : ""}`;
};
const minutes = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} min`;
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const turned = (moves: readonly { move: string }[]) => collapseIdenticalMoves(moves.map((m) => m.move)).join(" ");

// ─── the data, as it was at the end of that day ───

let input: Input;
try {
  input = readInput(file, asked, device);
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
/** Named only if it was not the computer with the plan. */
const elsewhere = (id: string) => {
  const on = input.doneOn.get(id);
  return on && on !== input.device ? on : null;
};
const onOther = (id: string) => (elsewhere(id) ? `  [on ${elsewhere(id)}]` : "");
await storageReady();
const { invalid } = await importBackup(JSON.stringify(input.backup));
const allSolves = getSolves().filter((s) => s.endedAt >= 1e12);
const allTries = getTrainerAttempts();
const days = [...new Set([...allSolves, ...allTries].map((x) => dayOf(x.endedAt)).concat(storedPlans().filter((p) => p.blocks.some((b) => b.startedAt !== null)).map((p) => p.day)))].sort();
const day = asked ?? days.at(-1);
if (!day || (asked && !days.includes(asked))) {
  console.error(asked ? `Nothing was practised on ${asked}. There is something on: ${days.slice(-15).join(", ") || "no day"}.` : "There is nothing in it.");
  process.exit(1);
}
const solves = allSolves.filter((s) => dayOf(s.endedAt) === day).sort((a, b) => a.endedAt - b.endedAt);
const tries = allTries.filter((a) => dayOf(a.endedAt) === day).sort((a, b) => a.endedAt - b.endedAt);
const planOfDay = storedPlans().find((p) => p.day === day);
const last = Math.max(0, ...solves.map((s) => s.endedAt), ...tries.map((a) => a.endedAt), ...(planOfDay?.blocks.map((b) => Math.max(b.startedAt ?? 0, b.lastAt ?? 0)) ?? []), planOfDay?.session?.endedAt ?? 0);
const newest = days.at(-1) === day;
const later = storedPlans().filter((p) => p.day > day);
if (!newest) {
  // what came after that day is not known yet
  const cut = <X extends { endedAt?: number }>(list: unknown) => (list as X[] | undefined)?.filter((x) => !(typeof x.endedAt === "number" && x.endedAt > last));
  const coach = input.backup.nact_coach as { plans?: StoredPlan[] } | undefined;
  await importBackup(JSON.stringify({ ...input.backup, nact_solves: cut(input.backup.nact_solves) ?? [], nact_trainer_attempts: cut(input.backup.nact_trainer_attempts) ?? [], ...(coach && { nact_coach: { ...coach, plans: coach.plans?.filter((p) => p.day <= day) } }) }));
  reloadCoach();
}
// the app's clock stands a minute after the last thing done
Date.now = () => last + 60_000;

/** Everything the plan is made from has been read. */
await new Promise<void>((done) => {
  const look = () => {
    const d = coachSnapshot();
    if (d.ready && d.done >= d.total && d.allRead && !f2lPatternsSnapshot().reading && turningSnapshot().ready) done();
  };
  onCoachData(look);
  onF2lPatterns(look);
  onTurning(look);
  openCoachData(() => practised(storedPlans(), []).map((p) => p.since));
  openTurning();
  openF2lPatterns();
  look();
});
const data = coachSnapshot();
const { averageMs } = progressOf(data.times);
const level = planOfDay?.level ?? levelFor(goalChoice(), averageMs);
/** Copied: working out the plan must not change what is printed. */
const plan = planOfDay && (structuredClone(planOfDay) as StoredPlan);

// ─── one solve ───

const sessions = new Map(getSessions().map((s) => [s.id, s.name]));
const factsBefore: SolveFacts[] = [];
const factsOf = (s: SolveRecord) => {
  try {
    return computeFacts(s, currentBoundaries(s), rotationSpansOf(s) ?? null);
  } catch {
    return null;
  }
};
for (const s of coachSolves().filter((x) => x.endedAt < (solves[0]?.endedAt ?? 0)).slice(0, 60)) {
  const f = factsOf(s);
  if (f) factsBefore.push(f);
}
const counted = new Set(coachSolves().map((s) => s.id));

const steps = (look: number, turn: number, moves: number) => `${s2(look)} wait + ${s2(turn)} turning, ${moves} turns`;
function solveLines(s: SolveRecord, row: CoachRow | null, mark: string): string[] {
  const head = `${clock(s.endedAt)}  ${s.isDNF ? "DNF" : `${s2(s.timeMs)} s`}  ${s.moveCount} turns, ${s.tps.toFixed(1)} a second${s.planMs ? `, planned ${s1(s.planMs)}` : ""}${mark}${s.crossPractice ? `  [practice: cross in ${s.crossPractice.length}, no time limit to plan]` : ""}${s.excluded ? "  [does not count]" : ""}${sessions.get(s.sessionId) && sessions.get(s.sessionId) !== "Main" ? `  [${sessions.get(s.sessionId)}]` : ""}${onOther(s.id)}`;
  const body: string[] = [];
  if (row) {
    const wrong = (ms: number) => (ms ? `, mistakes ${s2(ms)}` : "");
    body.push(`cross ${s2(row.parts.cross + row.wrongIn.cross)} (${row.cross.moves} turns, waits ${s2(row.cross.pause)}${wrong(row.wrongIn.cross)})`);
    row.pairs.forEach((p, i) => body.push(p.moves ? `pair ${i + 1} ${s2(p.look + p.pause + p.turn)}: ${steps(p.look, p.pause + p.turn, p.moves)}${p.stop ? `, stopped ${s2(p.stop)} inside` : ""}${p.held ?? p.slot ? `, ${p.held ? `${p.held} as held` : `${p.slot} slot`}` : ""}${p.case ? `, ${p.case.split(":")[1]}` : ""}` : `pair ${i + 1}: came with the one before`));
    if (row.wrongIn.f2l) body.push(`F2L mistakes ${s2(row.wrongIn.f2l)}`);
    for (const k of ["oll", "pll"] as const) {
      const x = row[k];
      body.push(x.case ? `${k === "oll" ? x.case : `PLL ${x.case}`}: ${s2(x.look)} to see it, ${s2(x.exec)} to turn it${x.steps === 2 ? ", in two steps" : ""}${wrong(row.wrongIn[k])}` : `${k.toUpperCase()}: ${x.exec || x.look ? `not known, ${s2(x.look + x.exec)}` : "skip"}`);
    }
    if (row.parts.auf) body.push(`AUF waits ${s2(row.parts.auf)}`);
    if (row.parts.stop >= 100) body.push(`timer stopped ${s2(row.parts.stop)} late`);
    for (const m of row.slips) body.push(`! ${{ undo: "a turn taken back", slot: "a pair into the wrong slot", twist: "a pair in the wrong way round", out: "a pair taken out again", alg: "an algorithm went wrong", auf: "the top turned back and forth" }[m.kind]} in the ${m.stage.toUpperCase().replace("CROSS", "cross")}, ${s2(m.ms)}${m.did ? ` (did ${m.did} for ${m.case})` : ""}`);
    if (row.rotation?.n) body.push(`${row.rotation.n} rotations, ${s2(row.rotation.ms)}`);
  } else if (s.cfop.length) {
    let before = 0;
    body.push(s.cfop.map((b) => `${b.stage} ${s2(b.timestampMs - before + 0 * (before = b.timestampMs))}`).join(", "));
  }
  const f = factsOf(s);
  const words = crossWords(readCrossSolve(s));
  if (words) body.push(`the page's sentence: ${words.what}${words.next ? ` ${words.next}` : ""}`);
  const t = !words && f && takeawayOf({ rec: s, facts: f, baselines: buildBaselines(f.population, factsBefore, { rotations: !!f.rotation }), level, earlier: factsBefore, boundaries: currentBoundaries(s) });
  if (t) body.push(`the page's sentence: ${t.what}${t.next ? ` ${t.next}` : ""}`);
  if (f && counted.has(s.id)) factsBefore.unshift(f);
  if (MOVES) body.push(`scramble ${s.scramble}`, `turns ${turned(s.moves)}`);
  return [head, ...body.map((b) => `            ${b}`)];
}

// ─── one try ───

const MISSED: Record<string, string> = {
  stop: "stopped before a pair",
  change: "stopped between the two pairs",
  lost: "turns that did nothing",
  wrong: "turns for the wrong slot",
  inside: "stopped inside a pair",
  peek: "turned the top, then looked",
  asked: "asked for help",
  next: "did not have the next pair",
  slow: "slower than the beat",
  turns: "too many turns",
};
function tryLine(a: TrainerAttempt): string {
  const bits: string[] = [];
  const longest = a.longestPauseMs ?? Math.max(0, ...a.moves.slice(1).map((m, i) => m.relativeMs - a.moves[i].relativeMs));
  bits.push(`${s2(a.timeMs)} s`, `${a.moveCount} turns${a.optimalLength > 0 ? ` (shortest ${a.optimalLength})` : ""}`);
  if (a.type === "lookahead") {
    bits.push(a.pace ? `beat ${a.pace}` : STEP_NAME[stepOf(a)]);
    if (a.hadNext) bits.push(`had the next pair ${a.hadNext.had} of ${a.hadNext.n}`);
    if (a.askedAt?.length) bits.push(`asked for help ${a.askedAt.length}x`);
  }
  if (a.slot) bits.push(`${a.type.startsWith("ll-") || a.type === "alg-part" ? "" : "slot "}${a.slot}`);
  if (a.slots && a.type !== "lookahead" && a.slots.length < 4) bits.push(`slots ${a.slots.join(" ")}`);
  if (a.caseName) bits.push(a.caseName);
  if (a.did) bits.push(`did ${a.did}`);
  if (a.twoSteps) bits.push("in two steps");
  if (a.recognitionMs !== undefined) bits.push(`seen in ${s2(a.recognitionMs)}`);
  if (a.planMs !== undefined) bits.push(`planned ${s1(a.planMs)}`);
  bits.push(`longest stop ${s2(longest)}`);
  if (a.firstPair) bits.push(`cross ${s2(a.firstPair.crossMs)} in ${a.firstPair.crossMoves}, ${a.firstPair.waitMs === null ? "xcross" : `first pair after ${s2(a.firstPair.waitMs)}`}${a.firstPair.maxWaitMs ? ` (allowed ${s2(a.firstPair.maxWaitMs)})` : ""}`);
  if (a.secondPair) bits.push(a.secondPair.waitMs === null ? "both pairs at once" : `second pair after ${s2(a.secondPair.waitMs)}`);
  if (a.follow) bits.push(`${a.follow.asked} was at ${a.follow.place ?? "?"}, said ${a.follow.said ?? "nothing"}`);
  const flow = a.flow ?? a.pllFlow;
  if (flow) bits.push(`${flow.oll ?? "no OLL"}${"pll" in flow ? ` into ${flow.pll ?? "no PLL"}` : ""}, wait ${flow.waitMs === null ? "none" : s2(flow.waitMs)}`);
  if (a.lastTurn) bits.push(`last turn ${a.lastTurn.turn || "none"}${a.lastTurn.waitMs === null ? "" : ` after ${s2(a.lastTurn.waitMs)}`}${a.lastTurn.corrected ? ", corrected" : ""}`);
  if (a.wastedMoveCount) bits.push(`${a.wastedMoveCount} turns lost`);
  if (a.hintUsed && !a.askedAt?.length) bits.push("with help");
  const verdict = a.isDNF ? "given up" : a.passed === undefined ? "" : a.passed ? "passed" : `not passed${a.missedFor ? `: ${MISSED[a.missedFor] ?? a.missedFor}` : ""}`;
  return `${clock(a.endedAt)}  ${[verdict, ...bits].filter(Boolean).join(", ")}${a.retry ? "  [the same case again]" : ""}${onOther(a.id)}${MOVES ? `\n            scramble ${a.scramble}\n            turns ${turned(a.moves)}` : ""}`;
}

// ─── which block each belongs to ───

/** The kind of exercise alone: a block made easier or harder in the middle keeps only its new mark. */
const kindFits = (b: StoredBlock, a: TrainerAttempt): boolean => {
  const t = b.spec.type;
  if (t === "drill") return a.type === "alg-part" && b.spec.type === "drill" && a.caseName === b.spec.name;
  if (t === "alike") return a.type === "ll-alike";
  if (t === "f2l-cases") return a.type === "f2l-case";
  if (t === "ll-flow") return a.type.startsWith("ll-flow");
  if (b.spec.type === "recog") return a.type === "ll-see" || (a.type === b.spec.kind && !!a.virtual);
  return a.type === t;
};
const blockOf = new Map<string, StoredBlock>();
const passOf = new Map<string, boolean | null>();
if (plan) {
  // a try that came before its block was changed is of that block all the same
  for (const [id, xs] of shareAttempts(plan.blocks, tries.filter((a) => !elsewhere(a.id)) as CoachAttempt[])) for (const a of xs) blockOf.set((a as TrainerAttempt).id, plan.blocks.find((b) => b.id === id)!);
  for (const a of tries) {
    if (blockOf.has(a.id) || elsewhere(a.id)) continue;
    const b = plan.blocks.filter((x) => x.startedAt !== null && x.startedAt <= a.endedAt && kindFits(x, a) && a.endedAt <= (x.lastAt ?? x.startedAt) + 60_000).at(-1);
    if (b) blockOf.set(a.id, b);
  }
  const own = (at: number) => !!plan.away?.some((x) => at > x.from && (x.to === undefined || at <= x.to));
  const slow = coachSolves(true).filter((s) => dayOf(s.endedAt) === day);
  const candidates = [...solves.filter((s) => counted.has(s.id)), ...slow].filter((s) => !own(s.endedAt) && !elsewhere(s.id)).map((s) => ({ at: s.endedAt, id: s.id, row: rowOfSolve(s) }));
  for (const [id, xs] of shareSolves(plan.blocks, candidates, (b, s) => b.spec.type === "solves" && solveTry(b.spec, s.row).pass !== null)) {
    const b = plan.blocks.find((x) => x.id === id)!;
    for (const x of xs) {
      blockOf.set(x.id, b);
      if (b.spec.type === "solves" && b.spec.mark !== "any") passOf.set(x.id, solveTry(b.spec, x.row).pass);
    }
  }
}

// ─── the page ───

line(`# ${day}${input.device ? `, ${input.device}` : ""}`);
line();
const spans = [...solves.map((s) => s.endedAt - s.timeMs), ...tries.map((a) => a.endedAt - a.timeMs), ...(plan?.blocks.flatMap((b) => b.startedAt ?? []) ?? [])];
line(`From ${clock(Math.min(...spans), false)} to ${clock(last, false)}. ${solves.length} solves, ${tries.length} tries in the exercises. Data: ${allSolves.length} solves and ${allTries.length} tries on ${days.length} days, ${days[0]} to ${days.at(-1)}${invalid ? `, ${invalid} records unreadable` : ""}.`);
line(`Aim: sub-${level}${goalChoice() === null ? " (not chosen)" : ""}. Plan length: ${planMinutes()} minutes. Lookahead drill: step "${STEP_NAME[lookaheadSettings().step]}", beat ${lookaheadSettings().pace ?? "not begun"}, next pair ${lookaheadSettings().show ? "shown" : "not shown"}${newest ? "" : " (as set when the data was saved, not on that day)"}.`);

const timed = solves.filter((s) => counted.has(s.id) && !(plan && blockOf.get(s.id) && isSlowSet(blockOf.get(s.id)!)));
if (timed.length) {
  const ms = timed.map((s) => s.timeMs);
  const trimmed = [...ms].sort((a, b) => a - b);
  title("The solves together");
  line(`${timed.length} timed solves that count: mean ${s2(mean(ms))}, best ${s2(trimmed[0])}, slowest ${s2(trimmed.at(-1)!)}${ms.length >= 5 ? `, middle one ${s2(trimmed[Math.floor(ms.length / 2)])}` : ""}.`);
  const of = new Set(timed.map((s) => s.id));
  const todayRows = data.all.filter((r) => of.has(r.id));
  const before = data.all.filter((r) => dayOf(r.at) < day).slice(0, 100);
  if (todayRows.length && before.length) {
    const [now, was] = [meanParts(todayRows), meanParts(before)];
    const goal = gapOf(data.rows, level)?.parts;
    line(`Average by part, seconds (this day: ${todayRows.length} solves; before: the ${before.length} solves before it${goal ? `; aim: what sub-${level} needs` : ""}):`);
    line();
    line(`| Part | This day | Before |${goal ? " Aim |" : ""}`);
    line(`| --- | ---: | ---: |${goal ? " ---: |" : ""}`);
    for (const p of PARTS) if (p !== "stop" || Math.abs(now[p]) + Math.abs(was[p]) > 10) line(`| ${PART_LABEL[p]} | ${s2(now[p])} | ${s2(was[p])} |${goal ? ` ${s2(goal.find((g) => g.id === p)!.goalMs)} |` : ""}`);
    line(`| All | ${s2(mean(todayRows.map((r) => r.ms)))} | ${s2(mean(before.map((r) => r.ms)))} |${goal ? ` ${s2(level * 1000)} |` : ""}`);
  }
}

const algTries = (b: StoredBlock) => {
  const all = blockTries(b.id);
  // tries of an algorithm carry no date: those a later day had already found there end the list
  const known = later.flatMap((p) => p.blocks).find((x) => x.spec.type === "drill" && b.spec.type === "drill" && x.spec.name === b.spec.name && x.base);
  const upTo = known ? Object.entries(known.base!).reduce((n, [id, k]) => n + Math.max(0, k - (b.base?.[id] ?? 0)), 0) : all.length;
  return all.slice(0, upTo);
};
const blockLines = (b: StoredBlock, k: number, full: boolean) => {
  line(`${k + 1}. **${b.title}** (${exerciseName(b)}, ${b.minutes} min, \`${b.skill}\`)`);
  if (b.why || b.intro) line(`   - why: ${[b.intro, b.why].filter(Boolean).join(" ")}`);
  line(`   - goal: ${b.goal}; ${b.need} of ${b.target} to pass`);
  if (thinkOf(b) && thinkOf(b) !== b.why) line(`   - to think of: ${thinkOf(b)}`);
  if (!full) return;
  if (b.startedAt === null) return void line("   - not begun");
  line(`   - ${clock(b.startedAt)}${b.lastAt ? ` to ${clock(b.lastAt)} (${minutes(b.lastAt - b.startedAt)}, with what came between)` : ", no try"}: ${b.done} of ${b.target} done, ${b.passed} passed: ${b.done < b.target ? "not finished" : isPassed(b) ? "goal reached" : "goal missed"}`);
  if (b.done) line(`   - in words: ${reachedText(b)}`);
  if (b.first && b.first.done < b.done) line(`   - of the first ${b.first.done}: ${b.first.passed} passed`);
  if (b.changed) line(`   - changed at ${clock(b.changed.at)} after ${b.changed.done} tries (${b.changed.passed} passed): "${b.changed.said}"`);
  if (b.spec.type === "drill") {
    const list = algTries(b);
    if (list.length) line(`   - the algorithm's tries (kept without a time of day): ${list.map((t) => `${s2(t.ms)}${t.wrong ? " wrong" : ""}${t.memory ? " from memory" : ""}`).join(", ")}`);
  }
};

title("The plan of that day");
if (input.otherPlans.length) line(`${input.otherPlans.join(" and ")} had a plan of its own that day: give its name after the date to read it. This is the one of ${input.device}.`);
if (!plan) line("None was kept: the coach was not asked, or the data is from before there was one.");
else {
  line(`${plan.minutes} minutes for sub-${plan.level}${plan.own ? ", only what was started from a piece of advice" : ""}. ${plan.session ? `Session from ${clock(plan.session.startedAt)}${plan.session.endedAt ? ` to ${clock(plan.session.endedAt)}` : ", not ended"}${plan.session.lesson ? `, opened with the user's own solves about \`${plan.session.lesson}\`` : ""}.` : "Not done as a session."}`);
  if (plan.away?.length) line(`Stopped: ${plan.away.map((x) => `${clock(x.from)}${x.to ? ` to ${clock(x.to)}` : " and not gone on with"}`).join("; ")}.`);
  line();
  plan.blocks.forEach((b, k) => blockLines(b, k, true));
}

title("In the order it was done");
type Event = { at: number; key: string; head: string; lines: () => string[] };
const NAMES: Partial<Record<TrainerAttempt["type"], string>> = { lookahead: "Lookahead drill", "alg-part": "Part of an algorithm", "ll-alike": "Look-alikes", "ll-see": "Seeing the last layer", "ll-flow": "Last pair into the OLL", "ll-flow-pll": "OLL into the PLL", "last-turn": "The last turn", turns: "A few turns", "f2l-case": "F2L cases" };
const blockName = (b: StoredBlock) => `Block ${plan!.blocks.indexOf(b) + 1}: ${b.title}`;
const events: Event[] = [
  ...tries.map((a): Event => {
    const b = blockOf.get(a.id);
    return { at: a.endedAt, key: b?.id ?? `own-${a.type}-${a.trainMode ?? ""}-${a.targetLength}`, head: b ? blockName(b) : `On their own: ${NAMES[a.type] ?? a.type}${a.targetLength ? `, ${a.targetLength} turns` : ""}${a.trainMode === "free" ? ", without a clock" : ""}`, lines: () => [tryLine(a)] };
  }),
  ...solves.map((s): Event => {
    const b = blockOf.get(s.id);
    const pass = passOf.get(s.id);
    return { at: s.endedAt, key: b?.id ?? "own-solves", head: b ? blockName(b) : "Solves of their own", lines: () => solveLines(s, s.isDNF ? null : rowOfSolve(s), pass === undefined ? "" : pass === null ? "  [says nothing about the goal]" : pass ? "  [goal met]" : "  [goal missed]") };
  }),
].sort((a, b) => a.at - b.at);
let key = "";
let previous = 0;
for (const e of events) {
  const pause = previous && e.at - previous > 5 * 60_000 ? `, ${minutes(e.at - previous)} after the last one` : "";
  if (e.key !== key || pause) out.push("", `### ${clock(e.at, false)} ${e.head}${pause}`, "");
  key = e.key;
  previous = e.at;
  for (const l of e.lines()) line(`    ${l}`);
}
if (!events.length) line("Nothing with a time of day.");

const checked = checkups().filter((c) => dayOf(c.at) === day);
if (checked.length) {
  title("Check-up");
  for (const c of checked) line(`${clock(c.at)}: ${[checkupHeadline(c), because(c), reason(c)].filter(Boolean).join(" ")}`);
}

// ─── the coach ───

if (plan?.session || plan?.blocks.some((b) => b.done > 0)) {
  title("What the coach says at the end of it");
  const end = endText(plan, Math.max(0, last - (plan.session?.startedAt ?? Math.min(...plan.blocks.flatMap((b) => b.startedAt ?? [])))), planAfterToday(), stopsToday(plan));
  line(`Made again with these rules, breaks counted as practice: ${end.join(" ")}`);
}
const said = (input.backup.nact_solve_feedback as { said?: Record<string, { at: number }> } | undefined)?.said ?? {};
const saidToday = Object.entries(said).filter(([, x]) => x && dayOf(x.at) === day);
if (saidToday.length) line(`Patterns said on the Solve page that day (the last time each): ${saidToday.map(([id, x]) => `${id} at ${clock(x.at, false)}`).join(", ")}.`);

title("What he sees in the solves now");
const gap = gapOf(data.rows, level);
if (!gap) line(`Too few solves to go by: ${data.rows.length}.`);
else {
  line(`Average ${s2(gap.averageMs)} over the newest ${gap.n} that count; ${s1(gap.overMs)} over sub-${level}. By stage: ${gap.stages.map((s) => `${s.id} ${s2(s.nowMs)} (aim ${s2(s.goalMs)})`).join(", ")}. F2L ${gap.f2l.moves.toFixed(1)} turns (aim ${gap.f2l.goalMoves}).`);
  line();
  const found = findingsOf(data.rows, level, f2lPatternsSnapshot().report, turningSnapshot().report);
  for (const f of found) line(`- ${f.title} (${s1(f.effectMs)} a solve, ${f.sure}, ${f.n} ${f.of}${f.skill ? `, trained by \`${f.skill}\`` : ""})`);
  const f2l = f2lPatternsSnapshot().report;
  if (f2l.weak.length) line(`- F2L cases without a good solution: ${f2l.weak.map((w) => w.caseId).join(", ")}`);
  const did = practised(storedPlans(), data.all);
  if (did.length) line(`- Practised so far: ${did.map((p) => `\`${p.skill}\``).join(", ")}`);
}

const had = !!todaysPlan();
if (!had) ensurePlan(data.rows, averageMs);
// it is stored in a microtask
await null;
const next = had ? planAfterToday() : todaysPlan();
title(had ? "The plan he would make now, for the day after" : "The plan he would make now, for that day");
if (!next) line("None: there are too few solves to go by.");
else next.blocks.forEach((b, k) => blockLines(b, k, false));

await Bun.write(Bun.stdout, `${out.join("\n")}\n`);
process.exit(0);
