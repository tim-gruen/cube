/**
 * Today's practice. Rules of thumb throughout ([P] in docs/coach/01-research.md):
 * how much a week of practice moves is not known, so the plan ranks, it does
 * not promise.
 *
 * What to train: every part of the solve that is over the goal has a REACH,
 * the seconds you could plausibly get there soon: not more than its gap; what
 * separates your average from your own fastest quarter, or a third of the
 * gap where that is more. A stage within 20 % of its goal counts half. A
 * finding about the same thing lifts it to at least half of what it costs.
 * F2L has three reasons (pauses, moves, turning speed) and only the largest
 * is trained: three at once is none.
 *
 * Which marks: from your own numbers, so that about 4 in 10 of your tries
 * would pass today and the block asks for 7 in 10. Passed on two days: the
 * mark moves on. Not half of it: it comes back. In between: again.
 *
 * Staying with it: the focus stays for up to two weeks while it is worth at
 * least 60 % of the largest reach. The second subject changes from day to day.
 *
 * The last block is always normal solves: a drill counts when it shows there.
 *
 * Pure.
 */

import { LEVEL_MOVES, LEVEL_PARTS, type Level } from "../insights/levels";
import type { Slot } from "../insights/types";
import type { DrillKind } from "./cases";
import { type CaseItem, type Finding, caseCosts } from "./findings";
import { type Gap, dayOf, targetParts } from "./goal";
import type { CoachAttempt } from "./progress";
import { isPassed, waited } from "./progress";
import { mean } from "./stats";
import { type BlockSpec, type CoachRow, PART_PHRASE, type PartId, type PlanMinutes, type SkillId, type StoredBlock, type StoredPlan } from "./types";

const ALL: Slot[] = ["FR", "FL", "BR", "BL"];
/** The focus stays at most this long, while it is worth this share of the best. */
export const FOCUS_DAYS = 14;
const STAY = 0.6;
/** Of the tries: what a block asks for. */
const NEED = 0.7;

export interface PlanInput {
  day: string;
  minutes: PlanMinutes;
  level: Level;
  /** Newest first (mainRows). */
  rows: readonly CoachRow[];
  gap: Gap | null;
  findings: readonly Finding[];
  /** Earlier days, any order. */
  history: readonly StoredPlan[];
  /** For marks from the trainers' own numbers. */
  attempts?: readonly CoachAttempt[];
  /** Solves so far, when there is no gap yet. */
  solves: number;
  /** Solves the gap needs. */
  minSolves: number;
}

export interface Subject {
  skill: SkillId;
  part: PartId;
  /** cross, f2l, oll, pll, mistakes: one subject of each at most. */
  stage: string;
  reachMs: number;
  why: string;
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const quantile = (xs: readonly number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0;
};
/** Up to a tenth of a second. */
const tenth = (ms: number) => Math.ceil(ms / 100 - 1e-9) * 100;

/** What could be trained, the most reachable first. */
export function subjectsOf(input: Pick<PlanInput, "gap" | "findings" | "rows" | "level">): Subject[] {
  const { gap, findings, rows, level } = input;
  if (!gap) return [];
  const part = (id: PartId) => gap.parts.find((p) => p.id === id)!;
  const near = (id: string) => gap.stages.find((s) => s.id === id)?.near ?? false;
  const found = (...ids: string[]) => findings.find((f) => ids.some((id) => f.id.startsWith(id)));
  const reach = (over: number, own: number, stage: string) => Math.max(0, Math.min(over, Math.max(own, over / 3))) * (near(stage) ? 0.5 : 1);
  const lift = (ms: number, f: Finding | undefined) => (f ? Math.max(ms, f.effectMs / 2) : ms);
  const against = (id: PartId) => `${PART_PHRASE[id][0].toUpperCase()}${PART_PHRASE[id].slice(1)} takes you ${s1(part(id).nowMs)}. Sub-${level} has ${s1(part(id).goalMs)}.`;
  const out: Subject[] = [];

  const cross = part("cross");
  const fc = found("cross-", "planning");
  out.push({ skill: "cross", part: "cross", stage: "cross", reachMs: lift(reach(cross.overMs, cross.nowMs - cross.bestMs, "cross"), fc), why: fc?.title ?? against("cross") });

  // F2L: the largest of the three only
  const wait = part("f2l_wait");
  const turn = part("f2l_turn");
  const first = found("first-pair");
  const slots = found("slots:");
  const own = turn.nowMs - turn.bestMs;
  const pauses = lift(reach(gap.f2l.pausesMs, wait.nowMs - wait.bestMs, "f2l"), first ?? found("part:f2l_wait", "rotations"));
  const moves = lift(reach(gap.f2l.movesMs, own, "f2l"), found("f2l-moves"));
  const speed = lift(reach(gap.f2l.speedMs, own, "f2l"), slots ?? found("f2l-speed"));
  if (pauses >= moves && pauses >= speed) {
    const f = first ?? found("part:f2l_wait", "rotations");
    out.push({ skill: first ? "first-pair" : "lookahead", part: "f2l_wait", stage: "f2l", reachMs: pauses, why: f?.title ?? against("f2l_wait") });
  } else if (slots && speed >= moves) out.push({ skill: slots.skill!, part: "f2l_turn", stage: "f2l", reachMs: speed, why: slots.title });
  else if (moves > speed) out.push({ skill: "slots:moves", part: "f2l_turn", stage: "f2l", reachMs: moves, why: found("f2l-moves")?.title ?? `Your F2L takes ${gap.f2l.moves.toFixed(0)} moves. ${gap.f2l.goalMoves} are enough for sub-${level}.` });
  else out.push({ skill: "slots:all", part: "f2l_turn", stage: "f2l", reachMs: speed, why: found("f2l-speed")?.title ?? against("f2l_turn") });

  for (const kind of ["oll", "pll"] as const) {
    const see = part(`${kind}_recog`);
    const exec = part(`${kind}_exec`);
    const f = found(`cases:${kind}`);
    const seeing = reach(see.overMs, see.nowMs - see.bestMs, kind);
    const turning = reach(exec.overMs, exec.nowMs - exec.bestMs, kind);
    // a whole set of cases cannot be drilled at once: the dearest three are what a week can reach
    const dear = caseCosts(rows, kind, level).filter((c) => c.n >= 3);
    const top3 = dear.slice(0, 3).reduce((a, c) => a + c.costMs, 0);
    const drill = Math.min(turning, top3);
    if (f || seeing >= drill || !dear.length) {
      const skill = f?.skill ?? (`recog:${kind}` as SkillId);
      const p: PartId = skill.startsWith("recog") ? `${kind}_recog` : `${kind}_exec`;
      out.push({ skill, part: p, stage: kind, reachMs: lift(Math.max(seeing, skill.startsWith("recog") ? 0 : drill), f), why: f?.title ?? against(p) });
    } else out.push({ skill: `drill:${kind}:${dear[0].name}`, part: `${kind}_exec`, stage: kind, reachMs: drill, why: caseWhy(dear[0]) });
  }

  const wrong = part("mistakes");
  const fm = found("mistakes", "disasters");
  out.push({ skill: "clean", part: "mistakes", stage: "mistakes", reachMs: lift(reach(wrong.overMs, 0, "mistakes"), fm?.skill === "clean" ? fm : undefined), why: fm?.title ?? `Mistakes cost you ${s1(wrong.nowMs)} a solve on average.` });
  return out.filter((s) => s.reachMs >= 30).sort((a, b) => b.reachMs - a.reachMs);
}
const caseName = (kind: string, name: string) => (kind === "pll" ? `${name} perm` : name);
const caseWhy = (c: CaseItem) => `${caseName(c.kind, c.name)} takes you ${s1(c.meanMs)}. No other ${c.kind.toUpperCase()} costs you more, for how often it comes up.`;

/** The mark after this history: null: none of this skill yet. */
function lastMark(skill: SkillId, history: readonly StoredPlan[]): { spec: BlockSpec; move: "on" | "back" | "stay" } | null {
  const all = [...history]
    .sort((a, b) => (a.day < b.day ? 1 : -1))
    .flatMap((p) => p.blocks.filter((b) => b.skill === skill && b.startedAt !== null && b.done >= b.target / 2).map((b) => ({ day: p.day, b })));
  if (!all.length) return null;
  const { b } = all[0];
  const same = all.filter((x) => JSON.stringify(x.b.spec) === JSON.stringify(b.spec));
  const passedDays = new Set(same.filter((x) => isPassed(x.b)).map((x) => x.day)).size;
  // under half of the passes asked, on a block taken seriously
  const poor = b.passed < (b.need * b.done) / b.target / 2;
  return { spec: b.spec, move: passedDays >= 2 ? "on" : poor ? "back" : "stay" };
}

/** The solver's own number × the move of the mark; never easier than now, never past the goal. */
function mark(last: ReturnType<typeof lastMark>, prev: number | undefined, fresh: number, goal: number): number {
  if (!last || prev === undefined) return tenth(Math.max(goal, fresh));
  const next = last.move === "on" ? prev * 0.93 : last.move === "back" ? prev * 1.1 : prev;
  // a stored tenth has to move by at least one
  const moved = last.move === "on" ? Math.min(prev - 100, Math.floor(next / 100) * 100) : last.move === "back" ? Math.max(prev + 100, tenth(next)) : prev;
  return Math.max(Math.min(goal, prev), moved);
}

const SLOTS_IN_WORDS: Record<string, string> = { "BR+BL": "both back slots", FR: "the front right slot", FL: "the front left slot", BR: "the back right slot", BL: "the back left slot" };

type Draft = Omit<StoredBlock, "id" | "skill" | "part" | "why" | "startedAt" | "done" | "passed">;

/** One block for a skill, with its mark. */
export function draftBlock(skill: SkillId, input: Pick<PlanInput, "rows" | "level" | "history" | "attempts">): Draft {
  const { level, history } = input;
  const rows = input.rows.slice(0, 50);
  const attempts = [...(input.attempts ?? [])].sort((a, b) => b.endedAt - a.endedAt);
  const last = lastMark(skill, history);
  const bottom = mostFace(rows);
  const P = targetParts(LEVEL_PARTS[level]);
  const n = (target: number) => ({ target, need: Math.ceil(target * NEED) });
  const pairs = rows.flatMap((r) => r.pairs.filter((p) => p.ok));

  if (skill === "cross") {
    const prev = last?.spec.type === "cross" ? last.spec : null;
    const crossLevel = Math.min(7, Math.max(3, (prev?.level ?? 5) + (last?.move === "on" ? 1 : last?.move === "back" ? -1 : 0)));
    return { title: "15 crosses", goal: `No stop over 0.4 s and at most 8 moves, in 12 of 15`, target: 15, need: 12, minutes: 8, spec: { type: "cross", level: crossLevel, bottom, maxPauseMs: 400, maxMoves: 8 } };
  }
  if (skill === "first-pair") {
    const prev = last?.spec.type === "solves" ? last.spec.maxMs : undefined;
    const maxMs = mark(last, prev, quantile(rows.flatMap((r) => (r.pairs[0]?.ok ? [r.pairs[0].look] : [])), 0.4), tenth(LEVEL_PARTS[level].f2lBetween / 4));
    return { title: "10 solves, first pair ready", goal: `Wait less than ${s1(maxMs)} after the cross, in 7 of 10`, ...n(10), minutes: 8, spec: { type: "solves", mark: "first_pair", maxMs } };
  }
  if (skill === "lookahead") {
    const prev = last?.spec.type === "lookahead" ? last.spec.maxMs : undefined;
    const mine = attempts.filter((a) => a.type === "f2l" && a.slots?.length === 4).slice(0, 30).map(waited);
    const solved = rows.map((r) => r.parts.f2l_wait - (r.pairs[0]?.look ?? 0));
    const maxMs = mark(last, prev, quantile(mine.length >= 8 ? mine : solved, 0.4), tenth(P.f2l_wait * 0.75));
    return { title: "8 F2Ls without stopping", goal: `Wait less than ${s1(maxMs)} in all, in 6 of 8`, ...n(8), minutes: 9, spec: { type: "lookahead", bottom, maxMs } };
  }
  if (skill.startsWith("slots:")) {
    const what = skill.slice(6);
    const whole = what === "moves" || what === "all";
    const slots = whole ? ALL : (what.split("+") as Slot[]);
    const prev = last?.spec.type === "f2l" ? last.spec.max : undefined;
    if (what === "moves") {
      const goal = LEVEL_MOVES[level].f2l;
      const now = quantile(rows.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0)), 0.4);
      const max = prev === undefined ? Math.max(goal, now) : Math.max(goal, prev + (last!.move === "on" ? -2 : last!.move === "back" ? 2 : 0));
      return { title: "8 F2Ls with fewer moves", goal: `At most ${max} moves, in 6 of 8. Take your time`, ...n(8), minutes: 10, spec: { type: "f2l", slots, bottom, mark: "moves", max } };
    }
    const same = attempts.filter((a) => a.type === "f2l" && [...(a.slots ?? [])].sort().join() === [...slots].sort().join()).slice(0, 30).map((a) => a.timeMs);
    const mine = pairs.filter((p) => p.slot && slots.includes(p.slot));
    const look = mean(mine.map((p) => p.look));
    const one = quantile(mine.map((p) => p.pause + p.turn), 0.45);
    const goal = ((P.f2l_turn + P.f2l_wait) / 4) * slots.length;
    const max = mark(last, prev, same.length >= 8 ? quantile(same, 0.4) : one * slots.length + look * (slots.length - 1), tenth(goal));
    if (whole) return { title: "8 fast F2Ls", goal: `Cross to last pair in less than ${s1(max)}, in 6 of 8`, ...n(8), minutes: 9, spec: { type: "f2l", slots, bottom, mark: "time", max } };
    return { title: `12 times ${SLOTS_IN_WORDS[what] ?? what}`, goal: `In less than ${s1(max)}, in 9 of 12`, ...n(12), minutes: 8, spec: { type: "f2l", slots, bottom, mark: "time", max } };
  }
  if (skill === "recog:oll" || skill === "recog:pll") {
    const kind = skill === "recog:oll" ? "oll" : "pll";
    const prev = last?.spec.type === "recog" ? last.spec.maxMs : undefined;
    const mine = attempts.filter((a) => a.type === kind && a.virtual && a.recognitionMs !== undefined).slice(0, 40).map((a) => a.recognitionMs!);
    const fromSolves = quantile(rows.flatMap((r) => (r[kind].ok ? [r[kind].look] : [])), 0.4) + 400;
    const maxMs = mark(last, prev, mine.length >= 10 ? quantile(mine, 0.4) : fromSolves, tenth(P[`${kind}_recog`]));
    return { title: `25 ${kind.toUpperCase()}s to recognise`, goal: `First turn within ${s1(maxMs)}, in 18 of 25`, ...n(25), minutes: 6, spec: { type: "recog", kind, bottom, maxMs } };
  }
  if (skill.startsWith("drill:")) {
    const [, kind, ...rest] = skill.split(":") as [string, DrillKind, ...string[]];
    const name = rest.join(":");
    const prev = last?.spec.type === "drill" ? last.spec.maxMs : undefined;
    const long = input.rows.slice(0, 500);
    const seen = kind === "f2l" ? long.flatMap((r) => r.pairs.filter((p) => p.ok && p.case === `f2l:${name}`).map((p) => p.pause + p.turn)) : long.flatMap((r) => (r[kind].ok && r[kind].case === name ? [r[kind].exec] : []));
    const goal = kind === "f2l" ? (LEVEL_PARTS[level].f2lTurn + LEVEL_PARTS[level].f2lInside) / 4 : P[`${kind}_exec`];
    const maxMs = mark(last, prev, seen.length ? quantile(seen, 0.4) : goal * 1.3, tenth(goal * 0.8));
    return { title: `15 times ${caseName(kind, name)}`, goal: `Under ${s1(maxMs)} without a mistake, in 11 of 15`, ...n(15), minutes: 5, spec: { type: "drill", kind, name, maxMs } };
  }
  if (skill === "clean") return { title: "10 solves without a mistake", goal: "Nothing undone and no wrong pair, in 6 of 10. Slower is fine", target: 10, need: 6, minutes: 8, spec: { type: "solves", mark: "clean", maxMs: 0 } };
  return { title: "10 normal solves", goal: "Solve as you always do", target: 10, need: 10, minutes: 8, spec: { type: "solves", mark: "any", maxMs: 0 } };
}

/** The colour most crosses were on (white when there are none). */
export function mostFace(rows: readonly CoachRow[]): string {
  const count = new Map<string, number>();
  for (const r of rows) if (r.face) count.set(r.face, (count.get(r.face) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "U";
}

/** What to keep in mind in the closing solves. */
const CUE: Record<string, string> = {
  "slots:BR+BL": "Solve back pairs from where they are, without turning the cube.",
  "slots:moves": "Take the short way into each pair, even if it is slower today.",
  "first-pair": "Know the first pair before you start, and go straight to it after the cross.",
  cross: "Know the whole cross before your first turn.",
  f2l_wait: "Look at the next pair while this one goes in.",
  f2l_turn: "Keep one even pace through all four pairs.",
  oll_recog: "Look at the top while the last pair goes in.",
  oll_exec: "Turn the OLL in one go.",
  pll_recog: "Look at two sides as soon as the OLL ends.",
  pll_exec: "Turn the PLL in one go.",
  auf: "Decide the last U turn before the PLL ends.",
  mistakes: "When something goes wrong, stop, look, then go on.",
  stop: "Stop the timer at once.",
};

/** Whether the focus of the last days still holds, and since when. */
function focusBefore(history: readonly StoredPlan[], day: string): { skill: SkillId; days: number } | null {
  const past = [...history].filter((p) => p.day < day && p.blocks.some((b) => b.startedAt !== null) && p.blocks.length > 1).sort((a, b) => (a.day < b.day ? 1 : -1));
  const skill = past[0]?.blocks[0]?.skill;
  if (!skill) return null;
  let since = past[0].day;
  for (const p of past) {
    if (p.blocks[0].skill !== skill) break;
    since = p.day;
  }
  return { skill, days: Math.round((Date.parse(day) - Date.parse(since)) / 86_400_000) };
}

export function makePlan(input: PlanInput): StoredPlan {
  const { day, minutes, level, gap, history, rows } = input;
  const block = (skill: SkillId, part: PartId | null, why: string, k: number, over: Partial<Draft> = {}): StoredBlock => ({ id: `${day}-${k}-${skill}`, skill, part, why, startedAt: null, done: 0, passed: 0, ...draftBlock(skill, input), ...over });

  if (!gap) {
    // nothing to go by yet: the solves the coach needs, a dozen at a time
    const target = Math.max(1, Math.min(12, input.minSolves - input.solves));
    return { day, minutes, level, blocks: [block("solves", null, "", 0, { title: `${target} solves`, target, need: target, minutes: target })] };
  }

  const subjects = subjectsOf(input);
  const before = focusBefore(history, day);
  const best = subjects[0];
  const kept = before && before.days < FOCUS_DAYS ? subjects.find((s) => s.skill === before.skill && s.reachMs >= best.reachMs * STAY) : undefined;
  const focus = kept ?? best;
  const chosen: Subject[] = focus ? [focus] : [];
  // the others: of another stage; what was second last time steps back when something is worth nearly as much
  const lastDay = [...history].filter((p) => p.day < day && p.blocks.some((b) => b.startedAt !== null)).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
  const seenLast = new Set(lastDay?.blocks.slice(1).filter((b) => b.done > 0).map((b) => b.skill));
  const rest = subjects.filter((s) => s.stage !== focus?.stage).sort((a, b) => b.reachMs * (seenLast.has(b.skill) ? 0.5 : 1) - a.reachMs * (seenLast.has(a.skill) ? 0.5 : 1));
  chosen.push(...rest.slice(0, minutes === 15 ? 0 : minutes === 30 ? 1 : 2));

  const blocks = chosen.map((s, k) => block(s.skill, s.part, s.why, k));
  const solves = minutes === 15 ? 5 : minutes === 30 ? 12 : 20;
  const under = tenth(quantile(rows.slice(0, 50).map((r) => r.ms), 0.5));
  blocks.push(
    block("solves", focus?.part ?? null, focus ? (CUE[focus.skill] ?? CUE[focus.part]) : "You are at your goal. Keep solving.", blocks.length, {
      title: `${solves} normal solves`,
      goal: `Under ${s1(under)}, in ${Math.ceil(solves / 2)} of ${solves}`,
      target: solves,
      need: Math.ceil(solves / 2),
      minutes: solves === 5 ? 4 : solves === 12 ? 10 : 16,
      spec: { type: "solves", mark: "time", maxMs: under },
    })
  );
  return { day, minutes, level, blocks };
}

/** Another length or goal in the middle of the day: what was started stays. */
export function replan(old: StoredPlan, next: StoredPlan): StoredPlan {
  const started = old.blocks.filter((b) => b.startedAt !== null);
  const skills = new Set(started.map((b) => b.skill));
  const open = next.blocks.filter((b) => !skills.has(b.skill));
  const closing = started.filter((b) => b.skill === "solves");
  const blocks = [...started.filter((b) => b.skill !== "solves"), ...open.filter((b) => b.skill !== "solves"), ...closing, ...open.filter((b) => b.skill === "solves")];
  // ids stay unique whatever was merged
  return { ...next, blocks: blocks.map((b, k) => (b.startedAt !== null ? b : { ...b, id: `${next.day}-${k}-${b.skill}-${next.minutes}` })) };
}

export { dayOf };
