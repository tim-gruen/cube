/**
 * Today's plan: made once a day by logic/coach/plan, kept, and counted from
 * what is saved anyway. Other pages read the running block here
 * (docs/coach/00-roadmap.md, contract C → T, X):
 *
 *   currentBlock()          the block that was started last today and is not
 *                           done yet, with its count; null: none
 *   onCoachPlanChange(fn)   after every start, count or new plan
 *   coachProgressChanged()  call it after a trainer attempt or a drill was
 *                           saved; solves are noticed by themselves
 *
 * Stored under `nact_coach`: the goal, the minutes, the last KEEP_PLANS days
 * (the review and the marks read them). Small, and the user's own data: it
 * belongs into backups.
 */

import type { Face } from "@wodzik/cubecore/core";
import { drillCase } from "../logic/caseStats";
import { findingsOf } from "../logic/coach/findings";
import { type GoalChoice, MIN_GAP, dayOf, gapOf, goalLevel } from "../logic/coach/goal";
import { type PlanInput, atStep, draftBlock, goalText, makePlan, replan, stepSpec, tuned } from "../logic/coach/plan";
import { type CoachAttempt, type DrillTry, countBlock, isDone, isFast, shareAttempts, shareSolves, solveTry } from "../logic/coach/progress";
import { type CoachRow, type PlanMinutes, type PracticeBlock, type SkillId, type StoredBlock, type StoredPlan, isSlowSet } from "../logic/coach/types";
import { mainRows } from "../logic/coach/rows";
import { type PracticeRef, howOf, practiceKey, skillOf } from "../logic/practice/howTo";
import { LEVELS, type Level } from "../logic/insights/levels";
import { missingIdea, passedIdeas } from "../logic/crossTraining/ideaTry";
import { SLOT_SUBGROUP, caseLocation } from "../logic/solveCases";
import { drillSetup } from "../logic/f2lPatterns/words";
import { exerciseName } from "../logic/coach/names";
import { lookBack } from "../logic/coach/review";
import { drillOf, mainSolves, roundNow, roundsOf, stepNow, stopsText } from "../logic/coach/session";
import { STEP } from "../logic/lookahead/pace";
import type { Step } from "../logic/lookahead/steps";
import { askedOf } from "../logic/lookahead/words";
import { heldLimit, heldSays } from "./checkup";
import { coachSnapshot, coachSolves, rowOfSolve } from "./coachData";
import { openAlikes, openDrill, openFlow, openLastTurn, openSee, openTurns } from "./drillNav";
import { partTries } from "../logic/algDrill/tries";
import { type BlockSolve, blockSolvesFrom, current as focusSet, startBlockSet, stop as putSetAway } from "./focusSet";
import { f2lSchedule } from "./f2lCases";
import { toPractise } from "../logic/f2lPatterns/long";
import { betterWayOf, f2lReport, weakCase } from "./f2lPatterns";
import { attemptRecords, solveRecords } from "./db";
import { climbStep } from "./climbStep";
import { lookaheadSettings, openLookahead } from "./lookahead";
import { getSubgroupCases } from "./algGroupRegistry";
import { openTab } from "./tabNav";
import { setOpened } from "./practising";
import { openTrainer } from "./trainerNav";
import { getTrainerAttempts } from "./trainerStore";
import { turningReport } from "./turning";

export const COACH_KEY = "nact_coach";
const KEEP_PLANS = 60;

interface Stored {
  v: 1;
  /** null: not chosen (sub-12, then sub-10). */
  goal: GoalChoice | null;
  minutes: PlanMinutes;
  plans: StoredPlan[];
}

let memory: Stored | null = null;
/** What was in storage when `memory` was read or written: an import changes it behind our back. */
let seen: string | null = null;
let version = 0;
const listeners = new Set<() => void>();

function state(): Stored {
  const text = localStorage.getItem(COACH_KEY);
  if (memory && text === seen) return memory;
  seen = text;
  memory = { v: 1, goal: null, minutes: 30, plans: [] };
  try {
    const raw = JSON.parse(text ?? "null") as Partial<Stored> | null;
    if (raw?.v === 1) {
      if (raw.goal === "auto" || LEVELS.includes(raw.goal as Level)) memory.goal = raw.goal!;
      if (raw.minutes === 15 || raw.minutes === 30 || raw.minutes === 45) memory.minutes = raw.minutes;
      if (Array.isArray(raw.plans)) memory.plans = raw.plans.filter((p) => p && typeof p.day === "string" && Array.isArray(p.blocks));
    }
  } catch {
    // unreadable: start again
  }
  return memory;
}
function commit(): void {
  const s = state();
  s.plans = [...s.plans].sort((a, b) => (a.day < b.day ? -1 : 1)).slice(-KEEP_PLANS);
  try {
    const text = JSON.stringify(s);
    localStorage.setItem(COACH_KEY, text);
    seen = text;
  } catch {
    // full: the plan lives in memory until the page closes
  }
  notify();
}
function notify(): void {
  version++;
  for (const l of [...listeners]) l();
}
export function onCoachPlanChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const coachPlanVersion = () => version;
let elsewhere = false;
/** While listeners are told: the change was made in another tab of the site. */
export const changedElsewhere = (): boolean => elsewhere;
/** Another tab stored a change. */
export function heardFromOtherTab(): void {
  memory = null;
  elsewhere = true;
  try {
    notify();
  } finally {
    elsewhere = false;
  }
}

// ─── goal, minutes, plans ───

export const goalChoice = (): GoalChoice | null => state().goal;
export const planMinutes = (): PlanMinutes => state().minutes;
export const storedPlans = (): readonly StoredPlan[] => state().plans;
export const today = () => dayOf(Date.now());
/** Practice still going on: the last start or counted try is no longer ago than this. */
const GOING_ON_MS = 30 * 60_000;
/**
 * The day whose plan holds. The day ends at 4 in the morning, but not in the
 * middle of a session: a plan being practised then stays until half an hour
 * has passed without a try, so its blocks go on counting.
 */
export function planDay(now = Date.now()): string {
  const day = dayOf(now);
  const plans = state().plans;
  if (plans.some((p) => p.day === day)) return day;
  const going = plans.find((p) => p.day < day && p.blocks.some((b) => b.startedAt !== null && Math.max(b.startedAt, b.lastAt ?? 0) > now - GOING_ON_MS));
  return going?.day ?? day;
}
export const todaysPlan = (): StoredPlan | null => {
  const day = planDay();
  return state().plans.find((p) => p.day === day) ?? null;
};

/** Sub-12 unless you say otherwise; there already: sub-10; well above it: the next step down. */
export function levelFor(choice: GoalChoice | null, averageMs: number | null): Level {
  if (choice !== null) return goalLevel(choice, averageMs);
  if (averageMs !== null && averageMs <= 12_000) return 10;
  if (averageMs !== null && averageMs > 20_000) return goalLevel("auto", averageMs);
  return 12;
}

const build = (rows: readonly CoachRow[], level: Level, minutes: PlanMinutes, day: string): StoredPlan => {
  const history = state().plans.filter((p) => p.day < day);
  const { all, cases } = coachSnapshot();
  // (a caller with rows of its own, before all are read, has only those)
  const caseRows = cases.length >= rows.length ? cases : rows;
  const gap = gapOf(rows, level);
  const input: PlanInput = { day, minutes, level, rows, caseRows, gap, findings: gap ? findingsOf(rows, level, f2lReport(), turningReport(), caseRows) : [], f2l: f2lReport(), ...lookBack(history, all.length >= rows.length ? all : rows), history, attempts: getTrainerAttempts() as CoachAttempt[], step: lookaheadSettings().step, show: lookaheadSettings().show, climb: climbStep(), idea: missingIdea(getTrainerAttempts()), passed: passedIdeas(getTrainerAttempts()), solves: rows.length, minSolves: MIN_GAP, limit: heldLimit(), says: heldSays() };
  return withCases(makePlan(input), input);
};
/** F2L cases that come back today get their few minutes, behind what the day is about. Not in the short plan: it is one thing. */
function withCases(plan: StoredPlan, input: PlanInput): StoredPlan {
  const due = plan.minutes > 15 && input.gap ? f2lSchedule().due : [];
  if (!due.length || plan.blocks.length < 2 || plan.blocks.some((b) => b.skill === "f2l-cases")) return plan;
  const why = due.length === 1 ? `${due[0].caseId} comes back today.` : `${due.length} F2L cases without a good solution come back today.`;
  const block: StoredBlock = { id: `${plan.day}-cases-f2l-cases`, startedAt: null, done: 0, passed: 0, ...draftBlock("f2l-cases", input, false), skill: "f2l-cases", part: "f2l_turn", why };
  // not between the day's drill and its solves: those two take turns (coach/session roundsOf)
  const at = plan.blocks.findIndex((b) => b.id === drillOf(plan)?.id) + 2;
  return { ...plan, blocks: [...plan.blocks.slice(0, at), block, ...plan.blocks.slice(at)] };
}
/** A plan made before there were enough solves: it gives no reason. At the goal it is solves alone as well, but says so. */
const isStarter = (p: StoredPlan) => p.blocks.length === 1 && p.blocks[0].skill === "solves" && p.blocks[0].why === "" && p.blocks[0].spec.type === "solves" && p.blocks[0].spec.mark === "any";

/**
 * Today's plan; made when there is none. Call it only once the solves have
 * been read. It stays as it is for the day: only another goal, other minutes,
 * or the first plan that has something to go by change it.
 */
export function ensurePlan(rows: readonly CoachRow[], averageMs: number | null): StoredPlan {
  const s = state();
  const day = planDay();
  const level = levelFor(s.goal, averageMs);
  const have = s.plans.find((p) => p.day === day);
  const rename = have && s.goal !== null && have.level !== level;
  if (have && !have.own && !rename && have.minutes === s.minutes && !(isStarter(have) && isDone(have.blocks[0]))) return have;
  const next = build(rows, have && !rename ? have.level : level, s.minutes, day);
  // the first plan is done and there is still nothing to go by: some more solves
  const plan = have && !isStarter(have) ? replan(have, next) : next;
  s.plans = [...s.plans.filter((p) => p.day !== day), plan];
  // not inside a render: listeners hear of it afterwards
  queueMicrotask(commit);
  return plan;
}
let preparing = false;
/** The day's plan is being worked out (services/planAhead): until it is there nobody recommends anything. */
export const planPending = (): boolean => preparing && todaysPlan() === null;
export function setPlanPending(on: boolean): void {
  if (preparing === on) return;
  preparing = on;
  notify();
}
/** The plan as it would be made tomorrow, for the end of a session; null: there is nothing to go by. */
export function planAfterToday(): StoredPlan | null {
  const p = todaysPlan();
  const rows = rowsForMarks();
  if (!p || rows.length < MIN_GAP) return null;
  return build(rows, p.level, p.minutes, dayOf(Date.parse(`${p.day}T12:00`) + 86_400_000));
}
/**
 * The plans of another computer: only of days that are over and have none
 * here, so that the review knows what was practised. Today's plan, the goal
 * and every plan made here stay: two computers never pull one plan to and fro.
 */
export function addPastPlans(theirs: unknown): number {
  const list = (theirs as Partial<Stored> | null)?.plans;
  if (!Array.isArray(list)) return 0;
  const s = state();
  const [day, have] = [planDay(), new Set(s.plans.map((p) => p.day))];
  // the oldest go when there are too many (commit): those would come again each time
  const oldest = s.plans.length >= KEEP_PLANS ? s.plans.reduce((a, p) => (p.day < a ? p.day : a), day) : "";
  const isPlan = (p: StoredPlan) => !!p && typeof p.day === "string" && /^\d{4}-\d\d-\d\d$/.test(p.day) && Array.isArray(p.blocks);
  const isPast = (p: StoredPlan) => p.day < day && p.day < today() && p.day > oldest && !have.has(p.day) && p.blocks.some((b) => b?.done > 0);
  const add = (list as StoredPlan[]).filter((p) => isPlan(p) && isPast(p) && !!have.add(p.day));
  if (!add.length) return 0;
  s.plans = [...s.plans, ...add];
  commit();
  return add.length;
}
/** Changes today's plan in place and tells everyone. */
export function changePlan(change: (p: StoredPlan) => void): void {
  const p = todaysPlan();
  if (!p) return;
  change(p);
  commit();
}
export function setGoal(goal: GoalChoice): void {
  state().goal = goal;
  commit();
}
export function setMinutes(minutes: PlanMinutes): void {
  state().minutes = minutes;
  commit();
}

// ─── counting ───

/** Where a drill block's case lies: an F2L case has a set of algorithms for each slot. */
function placeOf(b: StoredBlock): ReturnType<typeof caseLocation> | null {
  if (b.spec.type !== "drill") return null;
  const slot = b.spec.kind === "f2l" ? b.how?.slots?.[0] : undefined;
  return caseLocation(b.spec.kind, slot && SLOT_SUBGROUP[slot]);
}
function algsOf(b: StoredBlock) {
  if (b.spec.type !== "drill") return [];
  const { name, kind } = b.spec;
  const { group, subgroup } = placeOf(b)!;
  return (subgroup ? getSubgroupCases(group, subgroup).find((c) => c.name === name) : drillCase(kind, name))?.algList ?? [];
}
/** Drill tries carry no date: those beyond what each algorithm had at the start. */
const drillTries = (b: StoredBlock): DrillTry[] => algsOf(b).flatMap((v) => v.times.slice(b.base?.[v.id] ?? 0).map((t) => ({ ms: t.time * 1000, wrong: t.hadErrors, ...(t.memory && { memory: true }) })));
/** The tries of a started drill block so far, oldest first; none: not one of today's. */
export const blockTries = (id: string): DrillTry[] => {
  const b = todaysPlan()?.blocks.find((x) => x.id === id);
  return b ? drillTries(b) : [];
};

/** The same of a block practised in a trainer: what the block has counted, the newest of them too. */
export function blockAttempts(id: string): CoachAttempt[] {
  const plan = todaysPlan();
  const b = plan?.blocks.find((x) => x.id === id);
  if (!plan || !b || b.startedAt === null) return [];
  const mine = getTrainerAttempts().filter((a) => a.endedAt >= b.startedAt! && !attemptRecords.isFromElsewhere(a.id)) as CoachAttempt[];
  return shareAttempts(plan.blocks, mine).get(id) ?? [];
}

/** Today's practice was left and not gone on with. */
export const isAway = (p: Pick<StoredPlan, "away">): boolean => !!p.away?.length && p.away.at(-1)!.to === undefined;
/** "Stop": what is solved from now on is the user's own, until a block is opened again. */
export function stepAway(): void {
  const p = todaysPlan();
  if (p && !isAway(p) && p.blocks.some((b) => b.startedAt !== null)) changePlan((x) => (x.away = [...(x.away ?? []), { from: Date.now() }]));
}
const ownSolve = (p: StoredPlan, at: number) => !!p.away?.some((x) => at > x.from && (x.to === undefined || at <= x.to));

/** Today's solves by the timer block they belong to, oldest first: what the count and the Solve page's set go by. */
function solvesByBlock(plan: StoredPlan): Map<string, (BlockSolve & { at: number })[]> {
  const mine = plan.blocks.filter((b) => b.spec.type === "solves" && b.startedAt !== null);
  if (!mine.length) return new Map();
  const since = Math.min(...mine.map((b) => b.startedAt!));
  // solves that were slow on purpose count for their set and nowhere else
  const slow = mine.some(isSlowSet) ? coachSolves(true).filter((s) => isSlowSet(mine.filter((b) => b.startedAt! <= s.endedAt).sort((a, b) => b.startedAt! - a.startedAt!)[0] ?? mine[0])) : [];
  const solves = [...coachSolves(), ...slow]
    // what was done on another computer belongs to the plan there
    .filter((s) => s.endedAt >= since && !ownSolve(plan, s.endedAt) && !solveRecords.isFromElsewhere(s.id))
    .map((s) => ({ at: s.endedAt, id: s.id, timeMs: s.timeMs, row: rowOfSolve(s) }));
  return shareSolves(plan.blocks, solves, (b, s) => b.spec.type === "solves" && solveTry(b.spec, s.row).pass !== null);
}
/** Where the long stops of today's solves were (logic/coach/session stopsText). */
export function stopsToday(plan: StoredPlan): string {
  const b = mainSolves(plan);
  return b ? stopsText(b, (solvesByBlock(plan).get(b.id) ?? []).flatMap((s) => s.row ?? [])) : "";
}
blockSolvesFrom((id) => {
  const plan = todaysPlan();
  return plan?.blocks.some((b) => b.id === id) ? (solvesByBlock(plan).get(id) ?? []) : null;
});

/** What is still to be counted: of a block changed in the middle only the tries since, under its new mark. */
const openPart = (b: StoredBlock): StoredBlock => (b.changed ? { ...b, startedAt: b.changed.at, target: b.target - b.changed.done } : b);

const tryListeners = new Set<(b: StoredBlock, passed: boolean) => void>();
/** After every counted try of a block. */
export function onBlockTry(fn: (b: StoredBlock, passed: boolean) => void): () => void {
  tryListeners.add(fn);
  return () => tryListeners.delete(fn);
}

/** The mark turned out clearly wrong: one step easier or harder, once a block. What was done so far stays as it was judged. */
function changeStep(b: StoredBlock, level: Level): boolean {
  if (b.changed) return false;
  const dir = stepNow({ done: b.done, passed: b.passed, left: b.target - b.done, grows: "level" in b.spec && b.spec.level < 6 });
  const step = dir && stepSpec(b.spec, dir, level);
  if (!step) return false;
  const share = b.need / b.target;
  b.changed = { at: Date.now() + 1, done: b.done, passed: b.passed, harder: dir === "harder", said: `${dir === "harder" ? (b.passed === b.done ? `All ${b.done} passed` : `${b.passed} of ${b.done} passed`) : b.passed ? `Only ${b.passed} of ${b.done} passed` : `None of ${b.done} passed`}. From now on ${step.words}.` };
  b.spec = step.spec;
  if (b.spec.type === "drill") delete b.spec.first;
  const left = b.target - b.done;
  const need = Math.ceil(share * left - 1e-9);
  // asked is what fits the new mark; what went before cannot fail or pass the rest
  b.need = b.passed + need;
  b.goal = goalText(step.spec, { need, target: left });
  if (b.spec.type === "drill") b.base = Object.fromEntries(algsOf(b).map((v) => [v.id, v.times.length]));
  return true;
}

/** The times of an algorithm were cleared in the middle of its block: all that is in the list now came after. Counted from the old place, no try would count until the list is as long as before. */
function fromClearedTimes(b: StoredBlock): void {
  if (b.base) for (const v of algsOf(b)) if (v.times.length < (b.base[v.id] ?? 0)) b.base[v.id] = 0;
}

/** The solves that take turns with it are next. */
function roundOver(b: StoredBlock): boolean {
  const pair = roundsOf(todaysPlan() ?? { blocks: [] });
  return !!pair?.some((x) => x.id === b.id) && roundNow(pair)?.id !== b.id;
}

/** What is there before today's practice adds to it. */
const FIRST_TRIES = 5;
/** Counts today's started blocks again. True: something changed. */
function recount(): boolean {
  const plan = todaysPlan();
  // the block of the set on show also when it is done: a solve of it can still be deleted
  const shown = focusSet()?.block?.id;
  const open = plan?.blocks.filter((b) => b.startedAt !== null && (!isDone(b) || b.id === shown)) ?? [];
  if (!plan || !open.length) return false;
  const since = Math.min(...plan.blocks.flatMap((b) => b.startedAt ?? []));
  const shared = open.some((b) => b.spec.type === "solves") ? solvesByBlock(plan) : null;
  const attempts = shareAttempts(plan.blocks.map(openPart), getTrainerAttempts().filter((a) => a.endedAt >= since && !attemptRecords.isFromElsewhere(a.id)) as CoachAttempt[]);
  let changed = false;
  const tried: [StoredBlock, boolean][] = [];
  let stepped: StoredBlock | null = null;
  for (const b of open) {
    fromClearedTimes(b);
    const t = tuned(b, b.spec.type === "drill" ? drillTries(b) : []);
    if (t) Object.assign(b, t);
    const c = countBlock(openPart(b), { attempts: attempts.get(b.id) ?? [], solves: shared?.get(b.id) ?? [], drill: drillTries });
    const [done, passed] = [c.done + (b.changed?.done ?? 0), c.passed + (b.changed?.passed ?? 0)];
    if (done === b.done && passed === b.passed) continue;
    if (done === b.done + 1) tried.push([b, passed > b.passed]);
    b.done = done;
    b.passed = passed;
    b.lastAt = Date.now();
    if (done <= FIRST_TRIES && !b.changed) b.first = { done, passed };
    changed = true;
    if (changeStep(b, plan.level)) stepped = b;
  }
  const on = plan.session?.on;
  if (tried.length || stepped)
    // once everything is counted and kept
    queueMicrotask(() => {
      for (const [b, passed] of tried) for (const fn of [...tryListeners]) fn(b, passed);
      // the cross trainer was opened with the old length and mark. Not when its round is over: it is set up anew when its turn comes, and until then its page may still say why the last try was missed
      if (stepped && !(on && roundOver(stepped)) && !isAway(todaysPlan() ?? {}) && todaysPlan()?.session?.on === on && ["cross", "cross-pair", "cross-pairs"].includes(stepped.spec.type)) void openBlock(stepped, true);
    });
  return changed;
}
let read = false;
/** While listeners are told: the page has gone through that try with the user already. */
export const wasRead = (): boolean => read;
/** Something that may count was saved. `gone`: what was wrong with it has been practised, there is nothing left to read. */
export function coachProgressChanged(gone = false): void {
  if (!recount()) return;
  read = gone;
  try {
    commit();
  } finally {
    read = false;
  }
}
// a solve was saved (hooks/useSolveInsights) — after the timer's own work
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  let waiting = false;
  window.addEventListener("nact-insights", () => {
    if (waiting) return;
    waiting = true;
    setTimeout(() => {
      waiting = false;
      coachProgressChanged();
    }, 0);
  });
  // the page was opened again on another day
  queueMicrotask(dropOldSet);
  // another tab
  window.addEventListener("storage", (e) => {
    if (e.key === COACH_KEY) heardFromOtherTab();
  });
}

// ─── starting ───

/** So many clean tries of a part, and the drill goes on to the whole algorithm. */
const CLEAN_PARTS = 10;
/** Never a long algorithm to learn where a shorter, easier one is there, whatever was chosen. */
const shortWay = (group: string, subgroup: string | undefined, name: string) => {
  const c = subgroup ? getSubgroupCases(group, subgroup).find((x) => x.name === name) : undefined;
  return c && toPractise(group, subgroup, c)?.id;
};
/** Opens the place the block is practised in, set up for it. `again`: it is open already and its mark has changed. */
export async function openBlock(block: StoredBlock, again = false): Promise<void> {
  const spec = block.spec;
  if (spec.type === "solves") {
    startBlockSet(block, todaysPlan()?.level ?? 12);
    openTab("solve");
    // after the page: opening one ends what it was opened for before
    return setOpened(block.id);
  }
  if (spec.type === "drill") {
    const { group, subgroup } = placeOf(block)!;
    // the turns it goes wrong at come first, once
    const part = spec.parts && partTries(getTrainerAttempts(), block.startedAt ?? Date.now(), group, spec.name).passed < CLEAN_PARTS;
    return openDrill({ group, subgroup, caseName: spec.name, variantId: spec.kind === "f2l" ? (betterWayOf(spec.name) ?? shortWay(group, subgroup, spec.name)) : undefined, ...(part && { exercise: "part" }), block: block.id });
  }
  if (spec.type === "last-turn") return openLastTurn(block.id);
  if (spec.type === "turns") return openTurns(spec.sequence, block.id);
  if (spec.type === "alike") return openAlikes(spec.kind, spec.cases.length ? spec.cases : undefined, block.id);
  if (spec.type === "recog") return openSee(spec.kind, block.id);
  if (spec.type === "ll-flow") return openFlow(block.id, spec.into);
  if (spec.type === "lookahead") {
    // the beat it asks for is where it begins; from there the drill moves it by itself
    const setup = drillSetup(howOf(block));
    const now = lookaheadSettings().pace;
    return openLookahead({ block: block.id, pace: block.done ? null : (setup.pace ?? (setup.slower && now !== null ? now - STEP : null)) });
  }
  // no case with it: the trainer draws one of this kind from where the cube is, so the first scramble is as short as the next ones
  const open = { bottom: spec.bottom as Face, virtual: false };
  if (spec.type === "f2l-cases") {
    const { name, slots } = howOf(block) ?? {};
    const slot = slots?.[0] ?? (name ? weakCase(name)?.slot : undefined);
    return openTrainer({ type: "f2l-case", bottom: open.bottom, virtual: false, block: { id: block.id }, ...(name && !block.done && { first: { caseId: name, slot: slot ?? "FR" } }) });
  }
  if (spec.type === "f2l") return openTrainer({ ...open, type: "f2l", variant: "solved", slots: [...spec.slots], block: { id: block.id, f2l: { mark: spec.mark, max: spec.max, even: spec.even } } });
  const { type, level, bottom: _, ...cross } = spec;
  // following a piece is judged by the answer alone
  openTrainer({ ...open, type, level, block: { id: block.id, ...("maxPauseMs" in cross && { cross }), ...(again && { again }) } });
}

/** A set of a block that is not in today's plan any more (another day, an import) has nothing to count. */
function dropOldSet(): void {
  const id = focusSet()?.block?.id;
  if (id && !todaysPlan()?.blocks.some((b) => b.id === id)) putSetAway();
}
let dayShown = today();
/** The practice day may have ended while the page was asleep: whoever shows the plan looks again. */
export function checkDay(): void {
  const day = planDay();
  if (dayShown === day) return;
  dayShown = day;
  dropOldSet();
  notify();
}

/** Starts the block (or goes on with it) and opens its place. */
export async function startBlock(id: string): Promise<void> {
  const block = todaysPlan()?.blocks.find((b) => b.id === id);
  if (!block) return checkDay();
  if (isAway(todaysPlan()!)) changePlan((p) => (p.away!.at(-1)!.to = Date.now()));
  if (block.startedAt === null) {
    block.startedAt = Date.now();
    if (block.spec.type === "drill") block.base = Object.fromEntries(algsOf(block).map((v) => [v.id, v.times.length]));
    commit();
  }
  await openBlock(block);
}

// ─── practising one thing, from a piece of advice anywhere on the site ───

/** Solves read for the marks when no Coach page has read them yet. */
const ROWS_FOR_MARKS = 50;
let marksOf: { newest: string | undefined; rows: CoachRow[] } | null = null;
function rowsForMarks(): readonly CoachRow[] {
  const read = coachSnapshot().rows;
  if (read.length >= ROWS_FOR_MARKS) return read;
  const list = coachSolves();
  const newest = list[0]?.id;
  if (marksOf?.newest !== newest || !marksOf) marksOf = { newest, rows: mainRows(list.slice(0, ROWS_FOR_MARKS).flatMap((s) => rowOfSolve(s) ?? [])) };
  return marksOf.rows;
}
const openToday = (skill: SkillId, how: PracticeRef) => state().plans.find((p) => p.day === planDay())?.blocks.find((b) => !isDone(b) && practiceKey(b) === practiceKey({ skill, how }));
/** The exercise for it with today's marks: the block of today's plan that is about it, or as such a block would be; null: the app has none. */
export function practiceDraft(asked: PracticeRef): ReturnType<typeof draftBlock> | null {
  const { step, show } = lookaheadSettings();
  const how = atStep(asked, step);
  const skill = skillOf(how);
  const planned = skill && openToday(skill, how);
  if (planned) return planned;
  const rows = rowsForMarks();
  const level = todaysPlan()?.level ?? levelFor(state().goal, rows.length ? rows.reduce((a, r) => a + r.ms, 0) / rows.length : null);
  return skill && draftBlock(skill, { rows, level, history: state().plans.filter((p) => p.day < planDay()), attempts: getTrainerAttempts() as CoachAttempt[], step, show }, state().minutes > 15, how);
}
/** Its name alone: the same whatever the marks are, so no solve is read for it. */
export function practiceTitle(asked: PracticeRef): string {
  const { step } = lookaheadSettings();
  const how = atStep(asked, step);
  const skill = skillOf(how);
  if (!skill) return "";
  return (openToday(skill, how) ?? draftBlock(skill, { rows: [], level: 12, history: [], step }, state().minutes > 15, how)).title;
}
/**
 * Starts its exercise as a block of today: it counts, says when it is done and
 * leads back to the plan. Begun already today: goes on with that. `why`: the
 * sentence it was offered with.
 */
export async function startPractice(asked: PracticeRef, why = "", part: StoredBlock["part"] = null): Promise<void> {
  const how = atStep(asked, lookaheadSettings().step);
  const skill = skillOf(how);
  if (!skill) return;
  const day = planDay();
  let plan = state().plans.find((p) => p.day === day);
  const same = openToday(skill, how);
  if (same) return startBlock(same.id);
  const draft = practiceDraft(how)!;
  if (!plan) {
    // the coach has not been asked today: its plan is made around this once it is
    plan = { day, minutes: state().minutes, level: levelFor(state().goal, null), own: true, blocks: [] };
    state().plans = [...state().plans, plan];
  }
  const id = `${day}-own${plan.blocks.length}-${skill}`;
  plan.blocks = [...plan.blocks, { id, ...draft, skill, part, why, how, startedAt: null, done: 0, passed: 0 }];
  await startBlock(id);
}

/** How to practise the block of this id, while it is one of today's; null: nothing to say. */
export function blockHow(id: string): PracticeRef | null {
  const b = todaysPlan()?.blocks.find((x) => x.id === id);
  return b ? howOf(b) : null;
}

/** What counts in the block of this id, while it is one of today's. */
export const blockSpec = (id: string): StoredBlock["spec"] | null => todaysPlan()?.blocks.find((x) => x.id === id)?.spec ?? null;

/** The step of the lookahead drill this block of today is about. */
export function blockStep(id: string): Step | null {
  const spec = todaysPlan()?.blocks.find((x) => x.id === id)?.spec;
  return spec?.type === "lookahead" ? (spec.step ?? "beat") : null;
}

/** How the next try of this algorithm drill is to be turned: a slow one, then a fast one, and only the fast ones count. Null: as fast as one likes. */
export function drillPace(id: string): "slow" | "fast" | null {
  const b = todaysPlan()?.blocks.find((x) => x.id === id);
  if (b?.spec.type !== "drill" || !b.spec.alternate || isDone(b)) return null;
  return isFast(b.spec, drillTries(b).length) ? "fast" : "slow";
}

/** The trainer (TrainerDef id) a block is practised in; undefined: somewhere else. */
const trainerOf = ({ spec }: StoredBlock): PracticeBlock["trainer"] =>
  spec.type === "f2l-cases" ? "f2l" : spec.type === "recog" || spec.type === "ll-flow" || spec.type === "solves" || spec.type === "drill" || spec.type === "alike" || spec.type === "last-turn" || spec.type === "turns" ? undefined : spec.type;

/** Showing the next pair can be turned off in the middle of it, and then something else counts. */
const goalNow = (b: StoredBlock): string => (b.spec.type === "lookahead" && b.spec.step === "find" ? `${askedOf("find", lookaheadSettings().show)}, in ${b.need} of ${b.target}` : b.goal);
const asPractice = (b: StoredBlock): PracticeBlock => ({ id: b.id, trainer: trainerOf(b), title: b.title, name: exerciseName(b), why: b.why, goal: goalNow(b), target: b.target, done: b.done, passed: b.passed, note: b.changed && b.changed.done === b.done ? b.changed.said : undefined, open: () => void startBlock(b.id) });

/** The block to go on with: started last, not done. Null: none. */
export function currentBlock(): PracticeBlock | null {
  const plan = todaysPlan();
  const open = plan?.blocks.filter((b) => b.startedAt !== null && !isDone(b)) ?? [];
  const b = open.find((x) => x.id === plan?.session?.on) ?? open.sort((x, y) => y.startedAt! - x.startedAt!)[0];
  return b ? asPractice(b) : null;
}

/** Whether the newest solve was the one that finished this timer block. */
export function justFinished(b: StoredBlock): boolean {
  const plan = todaysPlan();
  if (!plan || !isDone(b)) return false;
  const last = solvesByBlock(plan).get(b.id)?.at(-1);
  return last !== undefined && last.id === coachSolves()[0]?.id;
}

/** The lookahead block being practised, when the drill is opened by its tab. */
export const openLookaheadBlock = (): string | null =>
  todaysPlan()?.blocks.filter((b) => b.spec.type === "lookahead" && b.startedAt !== null && !isDone(b)).sort((x, y) => y.startedAt! - x.startedAt!)[0]?.id ?? null;

/** Today's started drill of this case (the algorithm pages know it by group and name), also when it is done. */
export function drillBlockOf(group: string, caseName: string): string | null {
  const mine = todaysPlan()?.blocks.filter(({ spec, startedAt }) => startedAt !== null && spec.type === "drill" && spec.name === caseName && caseLocation(spec.kind).group === group) ?? [];
  return mine.at(-1)?.id ?? null;
}

/** One of today's blocks, also when it is done. */
export function todaysBlock(id: string): PracticeBlock | null {
  const b = todaysPlan()?.blocks.find((x) => x.id === id);
  return b ? asPractice(b) : null;
}

/** Tests, an import: read the stored state again. */
export function reloadCoach(): void {
  memory = null;
  notify();
}
