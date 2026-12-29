/**
 * What hundreds of solves show that one cannot: habits. Each candidate asks
 * one question of the rows, as "is this MORE than an amount that matters?"
 * (never "more than nothing"), and is shown only when all of these hold:
 *
 *   1. enough samples of its own (each candidate's `n` floor);
 *   2. after Holm's correction over EVERY question asked — some 20 about
 *      habits and 120 about cases — less than 5 % chance of any being luck;
 *   3. the newest solves still show at least half of it (a habit trained away
 *      is history, not advice);
 *   4. it costs enough to be worth a sentence (MIN_EFFECT_MS a solve; a case
 *      set at least MIN_CASES_MS, seen MIN_CASE_TIMES times).
 *
 * What it is compared with: the solver himself wherever he can be his own
 * measure (his other pairs, his other cases of that length, his other
 * sittings), else what is normal for solvers of his average (insights/normal, a
 * rule of thumb, and the evidence says so): more than nineteen in twenty have.
 *
 * Whether something IS a habit is asked of `HABIT_WINDOW` solves. How MUCH it is
 * now is said from the same solves as the average (goal.ts, currentRows)
 * wherever the page shows that quantity elsewhere: one quantity, one value.
 *
 * `effectMs` is always seconds a solve, so findings of different kinds rank
 * against each other. Single values are capped (winsor): one disaster is a
 * disaster, not a habit. Read-only over the rows. Pure.
 */

import { SITTING_GAP_MS, TURN_ALLOWANCE_MS } from "../insights/types";
import { typicalAt } from "../insights/levels";
import { type NormalId, NORMAL_TURN, normalAt } from "../insights/normal";
import type { Report } from "../f2lPatterns/patterns";
import { NOT_HELD } from "../f2lPatterns/words";
import { withF2l } from "./f2lFindings";
import { twoStepCases } from "./lessons";
import { sameTurnFindings } from "./sameTurn";
import type { TurnSpeed } from "../turnSpeed";
import { turningFindings } from "../turning/words";
import { type DrillIdea } from "../crossTraining/ideaText";
import { needsIdea } from "../crossTraining/ideaDrill";
import { crossTable } from "../crossTraining/shortScramble";
import { type CrossState } from "../crossCoach/crossModel";
import { slotNames } from "./rows";
import { currentRows, targetParts, waitBefore } from "./goal";
import { LEVEL_PARTS, type Level } from "../insights/levels";
import { type DrillKind, caseInfo, meanLength } from "./cases";
import { change, holm, mean, pAbove, sd, tTail, trimmed, winsor } from "./stats";
import { type CoachRow, PARTS, PART_PHRASE, type PartId, type SkillId } from "./types";
import { PART_PRACTICE, type PracticeRef, skillOf } from "../practice/howTo";
import { GROUP_WORDS, mistakeCause, mistakesBy } from "../practice/mistakes";

/** Solves the questions about habits look at. */
export const HABIT_WINDOW = 200;
/** …and those about cases (each case comes up rarely). */
export const CASE_WINDOW_SOLVES = 500;
/** Fewer solves: no findings. */
export const MIN_SOLVES = 40;
/**
 * The 5 % are split over the two families of questions, each corrected on its
 * own: a hundred questions about cases must not drown the twenty about habits.
 */
export const ALPHA = { habits: 0.03, cases: 0.02 };
export const MIN_EFFECT_MS = 100;
/** Under this a drill for one case is not worth the time it takes. */
export const MIN_CASES_MS = 50;
export const MIN_CASE_TIMES = 10;
/** Newest solves a habit must still show in. */
const RECENT = 50;

export interface CaseItem {
  kind: DrillKind;
  name: string;
  n: number;
  meanMs: number;
  /** What a case of this length takes you. */
  expectedMs: number;
  /** Over the goal × how often it comes up. */
  costMs: number;
  /** Slow to see, or slow to turn. */
  side: "see" | "turn";
  /** A pair case: turns over the way the site shows. */
  over: number;
}

export interface Finding {
  id: string;
  part: PartId | null;
  /** One plain sentence: what happens. */
  title: string;
  /** How to practise it (practice/howTo); null: nothing to be done about it but the next finding. */
  how: PracticeRef | null;
  /** Seconds a solve. */
  effectMs: number;
  /** Samples behind it, and of what: "181 solves". */
  n: number;
  of: string;
  /** Chance of luck after the correction. */
  p: number;
  sure: "clear" | "likely";
  /** Shown on request. */
  evidence: string[];
  /** Compared with a rule of thumb, not with yourself. */
  thumb?: true;
  /** What trains it in the app (skillOf its `how`); null: there is no such drill. */
  skill: SkillId | null;
  cases?: CaseItem[];
  /** When it last happened (sameTurn), epoch ms: what was practised since may have cured it. */
  lastAt?: number;
}

interface Candidate extends Omit<Finding, "p" | "sure" | "skill"> {
  p: number;
  /** False: the newest solves no longer show it. */
  still: boolean;
  /** Merged with the others of this set into one finding (cases). */
  set?: string;
  /** Left out when one of these is shown (the same seconds, said better). */
  unless?: string[];
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const s2 = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const clean = (r: CoachRow) => r.pairs.length === 4 && r.pairs.every((p) => p.ok);
const pairMs = (p: CoachRow["pairs"][number]) => p.look + p.pause + p.turn;

/** A habit measured once a solve, newest first: is its mean over `floor`? */
function habit(xsRaw: readonly number[], floor: number): { m: number; n: number; p: number; still: boolean } {
  const xs = winsor(xsRaw);
  const m = mean(xs);
  const recent = xs.slice(0, RECENT);
  return { m, n: xs.length, p: pAbove(xs, floor), still: recent.length < 20 || mean(recent) >= m / 2 };
}

// ─── F2L and the cross ───

const POSITION = ["first", "second", "third", "last"];
const SLOT_NAME: Record<string, string> = { FR: "front right", FL: "front left", BR: "back right", BL: "back left" };

function pairs(rows: readonly CoachRow[], level: Level): Candidate[] {
  const out: Candidate[] = [];
  const good = rows.filter(clean);
  if (good.length < 30) return out;

  const first = habit(good.map((r) => r.pairs[0].look - mean(r.pairs.slice(1).map((p) => p.look))), 150);
  const kept = currentRows(rows);
  const lookNow = waitBefore(kept, 0);
  const firstMore = lookNow - mean([1, 2, 3].map((k) => waitBefore(kept, k)));
  out.push({
    id: "first-pair",
    part: "f2l_wait",
    title: `You wait ${s1(lookNow + TURN_ALLOWANCE_MS)} after the cross before the first pair, ${s1(firstMore)} more than before the others.`,
    how: { id: "first-pair" },
    effectMs: firstMore,
    n: first.n,
    of: "solves",
    p: first.p,
    still: first.still,
    evidence: [`You waited longer before the first pair than before the others in ${good.filter((r) => r.pairs[0].look > mean(r.pairs.slice(1).map((p) => p.look))).length} of ${good.length} solves.`, `A sub-${level} solver usually has about ${s1(LEVEL_PARTS[level].f2lBetween / 4 + TURN_ALLOWANCE_MS)} there.`],
  });

  for (let k = 0; k < 4; k++) {
    // the wait before the first pair has its own question
    const v = (r: CoachRow, i: number) => pairMs(r.pairs[i]) - (k === 0 ? r.pairs[i].look : 0);
    const h = habit(good.map((r) => v(r, k) - mean([0, 1, 2, 3].filter((i) => i !== k).map((i) => v(r, i)))), 250);
    out.push({
      id: `pair-${k + 1}`,
      part: "f2l_turn",
      title: `Your ${POSITION[k]} pair takes ${s1(h.m)} longer than the other three.`,
      // the turns of the first pair: the wait before it has its own question
      how: k === 0 ? { id: "pair-stop" } : k === 1 ? { id: "second-pair" } : { id: "late-pair", pair: k + 1 },
      effectMs: h.m,
      n: h.n,
      of: "solves",
      p: h.p,
      still: h.still,
      evidence: [`From the first to the last, your pairs take ${list([0, 1, 2, 3].map((i) => s1(mean(winsor(good.map((r) => pairMs(r.pairs[i])))))))}.`],
      unless: ["slots:back", "slots:one"],
    });
  }

  // Which slot: against the usual of the place in the order the pair had
  const usual = [0, 1, 2, 3].map((k) => mean(winsor(good.map((r) => pairMs(r.pairs[k])))));
  const names = slotNames(rows);
  const over = good.map((r) => r.pairs.flatMap((p, k) => (names.of(p) ? [{ slot: names.of(p)!, ms: pairMs(p) - usual[k] }] : [])));
  const slots = ["FR", "FL", "BR", "BL"] as const;
  /** Solves with pairs of both kinds (whoever turns the cube may have two in one slot, and none in another): each kind's mean. */
  const split = (is: (slot: string) => boolean) =>
    over.flatMap((ps) => {
      const [mine, rest] = [ps.filter((p) => is(p.slot)), ps.filter((p) => !is(p.slot))];
      return mine.length && rest.length ? [{ mine: mean(mine.map((p) => p.ms)), rest: mean(rest.map((p) => p.ms)) }] : [];
    });
  const more = (xs: ReturnType<typeof split>, floor: number) => habit(xs.map((x) => x.mine - x.rest), floor);
  const alone = (x: string) => split((s) => s === x);
  const atBack = split((s) => s[0] === "B");
  const one = slots.map((x) => ({ x, h: more(alone(x), 200) }));
  const back = more(atBack, 150);
  const worst = [...one].sort((a, b) => b.h.m - a.h.m);
  // both back slots carry it: it is the back; else the one slot
  const isBack = ["BR", "BL"].includes(worst[0]?.x) && ["BR", "BL"].includes(worst[1]?.x) && worst[1].h.m > worst[0].h.m * 0.35;
  const base = mean(usual);
  const takes = (xs: ReturnType<typeof split>, mine: string, rest: string) => `${mine} ${s1(base + mean(winsor(xs.map((x) => x.mine))))} on average, ${rest} ${s1(base + mean(winsor(xs.map((x) => x.rest))))}.${names.held ? "" : ` ${NOT_HELD}`}`;
  if (Math.min(...one.map((o) => o.h.n)) >= 30) {
    out.push({
      id: "slots:back",
      part: "f2l_turn",
      title: `Pairs into the back slots take ${s1(back.m)} longer each.`,
      how: { id: "slot-slow", slots: ["BR", "BL"] },
      effectMs: back.m * 2,
      n: back.n,
      of: "solves",
      p: isBack ? back.p : 1,
      still: back.still,
      evidence: [takes(atBack, "Pairs at the back take you", "those in front")],
    });
    for (const o of one)
      out.push({
        id: `slots:one:${o.x}`,
        part: "f2l_turn",
        title: `The ${SLOT_NAME[o.x]} slot takes ${s1(o.h.m)} longer than the others.`,
        how: { id: "slot-slow", slots: [o.x] },
        effectMs: o.h.m,
        n: o.h.n,
        of: "solves",
        p: isBack ? 1 : o.h.p,
        still: o.h.still,
        evidence: [takes(alone(o.x), `The ${SLOT_NAME[o.x]} pair takes you`, "the others")],
      });
  }
  return out;
}

/** From so many turns on, the shortest way counted, a cross is a long one. */
const LONG_CROSS = 6;
/** So many of each kind, or nothing is asked. */
const FEWEST_CROSSES = 10;
/** The idea is named where crosses that need it take so many turns more than the other long ones; ours. */
const IDEA_TURNS = 0.5;
const IDEAS = { along: { how: "cross-along", lost: "where one turn has to do two jobs" }, bottom: { how: "cross-bottom-turn", lost: "where the bottom has to turn before the end" } } as const;
const needs = new Map<string, boolean>();
function needing(from: number, idea: DrillIdea): boolean {
  const key = `${from} ${idea}`;
  const known = needs.get(key);
  if (known !== undefined) return known;
  const at = [24 ** 3, 24 ** 2, 24, 1].map((x) => Math.floor(from / x) % 24) as unknown as CrossState;
  const is = needsIdea(at, idea);
  needs.set(key, is);
  return is;
}

/**
 * Whether the long crosses are the ones that cost: an average of all of them
 * hides it. Each is taken over its own shortest way at the solver's own speed,
 * so a longer one is not worse for being longer, and compared with their own
 * short ones: 0 is "as well as those". How much matters is asked of the cost a
 * solve (MIN_EFFECT_MS). Their speed only weighs the time; which exercise and
 * which way is shown goes by turns alone.
 */
function longCrosses(rows: readonly CoachRow[]): Candidate[] {
  // an xcross holds the turns of a pair; one with a mistake in it was still a cross of that length
  const all = rows.flatMap((r) => {
    const least = r.cross.from === undefined || (!r.cross.ok && !r.wrongIn.cross) ? 0 : crossTable().distance[r.cross.from];
    return least > 0 ? [{ r, least, extra: r.cross.moves - least, ms: r.parts.cross + r.wrongIn.cross }] : [];
  });
  if (!all.length) return [];
  const perTurn = mean(all.filter((x) => x.r.cross.ok).map((x) => (x.r.parts.cross - x.r.cross.pause) / Math.max(1, x.r.cross.moves)));
  const [long, short] = [all.filter((x) => x.least >= LONG_CROSS), all.filter((x) => x.least < LONG_CROSS)];
  const lost = (xs: typeof all) => winsor(xs.map((x) => x.ms - perTurn * x.least));
  const c = Math.min(long.length, short.length) >= FEWEST_CROSSES ? change(lost(short), lost(long)) : null;
  const diff = c?.diff ?? 0;
  const turns = (xs: typeof all) => mean(xs.map((x) => x.extra)).toFixed(1);
  const time = (xs: typeof all) => s1(mean(xs.map((x) => x.ms)));
  // which idea: only looked for when it will be said
  const ideas = !c || diff <= 0 || c.p >= ALPHA.habits ? [] : (["along", "bottom"] as const).flatMap((id) => {
    const [yes, no] = [long.filter((x) => needing(x.r.cross.from!, id)), long.filter((x) => !needing(x.r.cross.from!, id))];
    return Math.min(yes.length, no.length) < FEWEST_CROSSES ? [] : [{ id, yes, no, more: mean(yes.map((x) => x.extra)) - mean(no.map((x) => x.extra)) }];
  });
  const idea = ideas.sort((a, b) => b.more - a.more).find((x) => x.more >= IDEA_TURNS);
  const lengths = [...new Set(all.map((x) => x.least))].sort((a, b) => a - b).map((l) => ({ l, xs: all.filter((x) => x.least === l) })).filter((x) => x.xs.length >= 3);
  return [{
    id: "cross-long",
    part: "cross",
    title: `A cross that needs ${LONG_CROSS} turns or more takes you ${turns(long)} turns too many and ${time(long)}, a shorter one ${turns(short)} and ${time(short)}.${idea ? ` You lose the most ${IDEAS[idea.id].lost}.` : ""}`,
    // without a clear answer the one that is taught first (docs/coach/17-cross-theory.md, 2)
    how: { id: IDEAS[idea?.id ?? "along"].how },
    effectMs: (diff * long.length) / all.length,
    n: all.length,
    of: "crosses",
    p: c && diff > 0 ? c.p : 1,
    still: long.length < 20 || mean(lost(long.slice(0, 20))) - mean(lost(short)) >= diff / 2,
    evidence: [
      `${lengths.map(({ l, xs }, k) => `${k ? "" : "Shortest way "}${l} turns: ${xs.length} crosses, you used ${mean(xs.map((x) => x.r.cross.moves)).toFixed(1)}`).join("; ")}.`,
      ...(idea ? [`${idea.yes.length} of your ${long.length} long ones are crosses ${IDEAS[idea.id].lost}: ${turns(idea.yes)} turns too many, in the others ${turns(idea.no)}.`] : []),
    ],
  }];
}

/** Against what is normal at your average: many moves, slow moves, a stop in the cross, late recognition, … */
function typical(rows: readonly CoachRow[], level: Level): Candidate[] {
  const avg = trimmed(rows, (r) => r.ms).average;
  const t = typicalAt(avg);
  const per = targetParts(t.parts);
  const out: Candidate[] = [];
  const kept = currentRows(rows);
  const at = `typical at ${(avg / 1000).toFixed(1)} s`;
  const normal = `usual at ${(avg / 1000).toFixed(1)} s`;
  /** `most`: what nearly everybody is under. */
  const add = (id: string, xs: number[], most: number, c: Pick<Candidate, "part" | "title" | "how" | "evidence" | "effectMs"> & { unless?: string[]; of?: string }) => {
    const h = habit(xs, most);
    out.push({ of: "solves", ...c, id, n: h.n, p: xs.length >= 30 ? h.p : 1, still: h.still, thumb: true });
  };
  const good = rows.filter(clean);
  const moves = good.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0));
  const perMove = good.map((r, i) => r.parts.f2l_turn / Math.max(1, moves[i]));
  const mMoves = mean(kept.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0)));
  const mPer = mean(perMove);
  const usualPer = (per.f2l_turn / t.f2lMoves) * NORMAL_TURN.usual;
  add("f2l-moves", moves, t.f2lMoves + 3, {
    part: "f2l_turn",
    title: `Your F2L takes ${mMoves.toFixed(0)} turns, about ${(mMoves - t.f2lMoves).toFixed(0)} more than it needs.`,
    how: { id: "f2l-moves" },
    effectMs: (mMoves - t.f2lMoves) * mPer,
    evidence: [`About ${t.f2lMoves.toFixed(0)} turns are ${at}, and each one takes you ${s2(mPer)}.`],
  });
  add("f2l-speed", perMove, (usualPer / NORMAL_TURN.usual) * NORMAL_TURN.most, {
    part: "f2l_turn",
    title: `You turn slowly in F2L: ${(1000 / mPer).toFixed(1)} turns a second.`,
    how: { id: "f2l-grip" },
    effectMs: (mPer - usualPer) * mMoves,
    evidence: [`A turn takes you ${s2(mPer)}, and about ${s2(usualPer)} is ${normal}. This is counted for each turn, so it does not come from making many of them.`],
    unless: ["slots:back", "slots:one"],
  });
  const cross = rows.filter((r) => r.cross.ok);
  const cMoves = cross.map((r) => r.cross.moves);
  const cPause = cross.map((r) => r.cross.pause);
  const usualStop = normalAt(avg, "crossStop");
  const stopNow = mean(kept.filter((r) => r.cross.ok).map((r) => r.cross.pause));
  add("cross-pause", cPause, usualStop.most, {
    part: "cross",
    title: `You stop inside the cross for ${s1(stopNow)}.`,
    how: { id: "cross-stops" },
    effectMs: stopNow - usualStop.usual,
    evidence: [`Stops of about ${s1(usualStop.usual)} in all are ${normal}. In ${Math.round((100 * cPause.filter((x) => x > 400).length) / Math.max(1, cPause.length))} % of your crosses the stops add up to more than 0.4 s.`],
  });
  const cPer = mean(cross.map((r) => (r.parts.cross - r.cross.pause) / Math.max(1, r.cross.moves)));
  add("cross-moves", cMoves, t.crossMoves + 1, {
    part: "cross",
    title: `Your cross takes ${mean(cMoves).toFixed(1)} turns.`,
    how: { id: "cross-moves" },
    effectMs: (mean(cMoves) - t.crossMoves) * cPer,
    evidence: [`About ${t.crossMoves.toFixed(0)} are ${at}, and the shortest cross takes 5.8 on average.`],
    unless: ["cross-long"],
  });
  const slow = (id: PartId, what: NormalId, xs: number[], title: string, how: PracticeRef, unless: string[] = [], name = `part:${id}`) => {
    const { usual, most } = normalAt(avg, what);
    // as the page shows it: from the solves its averages are made of
    const now = mean(kept.map((r) => (what === "beforePairs" ? sum(r.pairs, "look") : what === "insidePairs" ? sum(r.pairs, "pause") : r.parts[id])));
    // one wait is said as the gap between two turns, as the drills and the solves measure it
    const gap = id.endsWith("_recog") ? TURN_ALLOWANCE_MS : 0;
    const goal = id === "f2l_wait" ? LEVEL_PARTS[level][what === "beforePairs" ? "f2lBetween" : "f2lInside"] : targetParts(LEVEL_PARTS[level])[id];
    add(name, xs, most, { part: id, title: title.replace("{t}", s1(now + gap)), how, unless, effectMs: now - usual, evidence: [`About ${s1(usual + gap)} is ${normal}, and a sub-${level} solver takes ${s1(goal + gap)}.`] });
  };
  const sum = (ps: CoachRow["pairs"], k: "look" | "pause") => ps.reduce((a, p) => a + p[k], 0);
  // waiting for the next pair, or stopping inside one: two things to practise, so two questions
  slow("f2l_wait", "beforePairs", good.map((r) => sum(r.pairs, "look")), "The waits before your pairs add up to {t}.", { id: "f2l-pauses" }, ["first-pair", "rotations"]);
  slow("f2l_wait", "insidePairs", good.map((r) => sum(r.pairs, "pause")), "You stop inside your pairs for {t} a solve.", { id: "pair-stop" }, ["rotations"], "inside");
  const enough = (id: PartId) => s1(targetParts(LEVEL_PARTS[level])[id] + TURN_ALLOWANCE_MS);
  const oll = rows.filter((r) => r.oll.ok);
  const pll = rows.filter((r) => r.pll.ok);
  slow("oll_recog", "seeOll", oll.map((r) => r.parts.oll_recog), `You need {t} to see the OLL. ${enough("oll_recog")} is enough for sub-${level}.`, { id: "oll-before" }, ["cases:oll"]);
  slow("pll_recog", "seePll", pll.map((r) => r.parts.pll_recog), `You need {t} to see the PLL. ${enough("pll_recog")} is enough for sub-${level}.`, { id: "pll-see" }, ["cases:pll"]);
  // a little late before each is as much as very late before one
  const both = rows.filter((r) => r.oll.ok && r.pll.ok);
  const seen = (id: "oll" | "pll") => mean(kept.map((r) => r.parts[`${id}_recog`]));
  const usualSeen = { oll: normalAt(avg, "seeOll").usual, pll: normalAt(avg, "seePll").usual, both: normalAt(avg, "seeBoth") };
  const later = seen("oll") - usualSeen.oll >= seen("pll") - usualSeen.pll ? "oll" : "pll";
  add(`part:${later}_recog:both`, both.map((r) => r.parts.oll_recog + r.parts.pll_recog), usualSeen.both.most, {
    part: `${later}_recog`,
    title: `It takes you ${s1(seen("oll") + TURN_ALLOWANCE_MS)} to see which OLL you have, and ${s1(seen("pll") + TURN_ALLOWANCE_MS)} for the PLL.`,
    how: { id: later === "oll" ? "oll-before" : "pll-see" },
    effectMs: seen("oll") + seen("pll") - usualSeen.both.usual,
    evidence: [`About ${s1(usualSeen.oll + TURN_ALLOWANCE_MS)} and ${s1(usualSeen.pll + TURN_ALLOWANCE_MS)} are ${normal}.`],
    unless: ["part:oll_recog", "part:pll_recog", "cases:oll", "cases:pll"],
  });
  // where the top goes before an algorithm, or the last turn of the solve
  const atEnd = mean(kept.map((r) => r.lastAuf)) * 2 > mean(kept.map((r) => r.parts.auf));
  slow("auf", "auf", both.map((r) => r.parts.auf), atEnd ? "Turning the top into place takes you {t} a solve, most of it before the last turn." : "Turning the top into place before OLL and PLL takes you {t} a solve.", { id: atEnd ? "auf-last" : "auf-before" });
  return out;
}

// ─── cases ───

function cases(rows: readonly CoachRow[], kind: DrillKind, level: Level): Candidate[] {
  interface Seen {
    name: string;
    look: number;
    turn: number;
    len: number;
    over: number;
  }
  const seen: Seen[] = [];
  for (const r of rows) {
    if (kind === "f2l") {
      for (const p of r.pairs)
        // (an F2L case has another algorithm for each slot: the turns done count, up to what the case needs)
        if (p.ok && p.case?.startsWith("f2l:")) {
          const shown = caseInfo("f2l", p.case.slice(4))?.length ?? 0;
          seen.push({ name: p.case.slice(4), look: 0, turn: p.pause + p.turn, len: Math.min(p.moves, shown), over: p.moves - shown });
        }
    } else {
      const u = r[kind];
      // two algorithms one after the other are not one that is slow
      if (u.ok && u.case && u.steps !== 2) seen.push({ name: u.case, look: u.look, turn: u.exec, len: caseInfo(kind, u.case)?.length ?? 0, over: 0 });
    }
  }
  const all = seen.filter((x) => x.len > 0);
  if (all.length < 40) return [];
  const looks = winsor(all.map((x) => x.look));
  const turnsW = winsor(all.map((x) => x.turn), 0.98);
  const ys = all.map((_, i) => looks[i] + turnsW[i]);
  // what a case of this length takes you: a line through all of them
  const mx = mean(all.map((x) => x.len));
  const my = mean(ys);
  const sxx = all.reduce((a, x) => a + (x.len - mx) ** 2, 0);
  const slope = sxx ? Math.max(0, all.reduce((a, x, i) => a + (x.len - mx) * (ys[i] - my), 0) / sxx) : 0;
  const expected = (len: number) => my + slope * (len - mx);
  const by = new Map<string, number[]>();
  all.forEach((x, i) => {
    const l = by.get(x.name) ?? [];
    if (l.length < 20) l.push(i); // newest first
    by.set(x.name, l);
  });
  // how much one case varies from time to time, from all cases together
  let ss = 0;
  let df = 0;
  for (const l of by.values()) {
    if (l.length < 2) continue;
    ss += sd(l.map((i) => ys[i])) ** 2 * (l.length - 1);
    df += l.length - 1;
  }
  if (df < 20) return [];
  const spread = Math.sqrt(ss / df);
  const look0 = mean(looks);
  const P = LEVEL_PARTS[level];
  const goalOf = (len: number) => {
    if (kind === "f2l") return (P.f2lTurn + P.f2lInside) / 4;
    const see = kind === "oll" ? P.ollRecog : P.pllRecog;
    const exec = kind === "oll" ? P.ollExec : P.pllExec;
    // rule of thumb: a quarter of an algorithm's time is the same for all, the rest goes with its length
    return see + exec * (0.25 + (0.75 * len) / meanLength(kind));
  };
  const out: Candidate[] = [];
  const NAME = { oll: "", pll: "PLL ", f2l: "" };
  for (const [name, idx] of by) {
    const info = caseInfo(kind, name)!;
    const min = kind === "f2l" ? 6 : 4;
    const m = mean(idx.map((i) => ys[i]));
    const len = mean(idx.map((i) => all[i].len));
    const exp = expected(len);
    const excess = m - exp;
    const see = mean(idx.map((i) => looks[i])) - look0;
    const chance = info.chance ?? all.filter((x) => x.name === name).length / rows.length;
    // the floor is generous: some algorithms simply are nicer than others
    const p = idx.length < min ? 1 : tTail((excess - (kind === "f2l" ? 350 : 250)) / (spread / Math.sqrt(idx.length)), df);
    const cost = Math.max(0, m - goalOf(len)) * chance;
    const recent = idx.slice(0, 4).map((i) => ys[i]);
    out.push({
      id: `case:${kind}:${name}`,
      set: `cases:${kind}`,
      part: kind === "f2l" ? "f2l_turn" : see > excess / 2 ? (`${kind}_recog` as PartId) : (`${kind}_exec` as PartId),
      title: `${NAME[kind]}${name}`,
      how: null,
      effectMs: cost,
      n: idx.length,
      of: "times",
      p,
      still: mean(recent) - exp >= excess / 2,
      evidence: [],
      cases: [{ kind, name, n: idx.length, meanMs: m, expectedMs: exp, costMs: cost, side: kind !== "f2l" && see > excess / 2 ? "see" : "turn", over: mean(idx.map((i) => all[i].over)) }],
    });
  }
  return out;
}

// ─── sittings, disasters, planning ───

/** Solves with no longer break than SITTING_GAP_MS between them, oldest first in each. */
export function sittingsOf(rows: readonly CoachRow[]): CoachRow[][] {
  const s = [...rows].sort((a, b) => a.at - b.at);
  const out: CoachRow[][] = [];
  for (const r of s) {
    const last = out.at(-1)?.at(-1);
    if (last && r.at - last.at <= SITTING_GAP_MS) out.at(-1)!.push(r);
    else out.push([r]);
  }
  return out;
}

function sittings(rows: readonly CoachRow[]): Candidate[] {
  const all = sittingsOf(rows);
  const out: Candidate[] = [];
  const cap = winsor(rows.map((r) => r.ms), 0.97);
  const capped = new Map(rows.map((r, i) => [r.id, cap[i]]));
  const ms = (rs: readonly CoachRow[]) => mean(rs.map((r) => capped.get(r.id)!));
  const warm = all.filter((x) => x.length >= 8).map((x) => ms(x.slice(0, 3)) - ms(x.slice(4)));
  const size = mean(all.filter((x) => x.length >= 8).map((x) => x.length));
  out.push({
    id: "warm-up",
    part: null,
    title: `Your first three solves of a sitting are ${s1(mean(warm))} slower than the rest.`,
    how: { id: "warm-up" },
    effectMs: (mean(warm) * 3) / Math.max(1, size),
    n: warm.length,
    of: "sittings",
    p: warm.length >= 6 ? pAbove(warm, 300) : 1,
    still: true,
    evidence: [`That was so in ${warm.filter((x) => x > 0).length} of ${warm.length} sittings with eight solves or more.`],
  });
  const long = all.filter((x) => x.length >= 24).map((x) => ms(x.slice(-Math.floor(x.length / 4))) - ms(x.slice(Math.floor(x.length / 4), Math.floor(x.length / 2))));
  out.push({
    id: "tired",
    part: null,
    title: `At the end of long sittings you are ${s1(mean(long))} slower.`,
    how: { id: "tired" },
    effectMs: mean(long) / 4,
    n: long.length,
    of: "long sittings",
    p: long.length >= 5 ? pAbove(long, 300) : 1,
    still: true,
    evidence: ["That compares the last quarter of a sitting with the second one, in sittings of 24 solves or more."],
  });
  return out;
}

function consistency(rows: readonly CoachRow[], level: Level, caseRows: readonly CoachRow[]): Candidate[] {
  const out: Candidate[] = [];
  const avg = trimmed(rows, (r) => r.ms).average;
  const { usual, most } = normalAt(avg, "mistakes");
  const h = habit(rows.map((r) => r.parts.mistakes), most);
  const now = mean(currentRows(rows).map((r) => r.parts.mistakes));
  const cause = mistakeCause(caseRows);
  const kinds = mistakesBy(caseRows).filter((x) => x.ms / caseRows.length >= 20);
  const withOne = rows.filter((r) => r.parts.mistakes > 300).length;
  out.push({
    id: "mistakes",
    part: "mistakes",
    title: `Mistakes cost you ${s1(now)} a solve, ${cause.words}.`,
    how: cause.how,
    effectMs: now - LEVEL_PARTS[level].mistakes,
    n: h.n,
    of: "solves",
    p: h.p,
    still: h.still,
    evidence: [`They were in ${withOne} of ${rows.length} solves.${kinds.length > 1 ? ` The most time went into ${GROUP_WORDS[kinds[0].id]}, then ${GROUP_WORDS[kinds[1].id]}.` : ""}`, `About ${s1(usual)} a solve is usual at ${(avg / 1000).toFixed(1)} s.`],
    thumb: true,
  });

  const med = [...rows].sort((a, b) => a.ms - b.ms)[Math.floor(rows.length / 2)].ms;
  const bad = rows.filter((r) => r.ms > med * 1.25);
  const rate = bad.length / rows.length;
  const rest = rows.filter((r) => r.ms <= med * 1.25);
  const lost = PARTS.map((id) => ({ id, ms: mean(bad.map((r) => r.parts[id])) - mean(rest.map((r) => r.parts[id])) })).sort((a, b) => b.ms - a.ms);
  out.push({
    id: "disasters",
    part: lost[0]?.id === "mistakes" ? "mistakes" : null,
    title: `${Math.round(rate * 100)} % of your solves go badly wrong, over ${s1(med * 1.25)}.`,
    how: lost[0]?.id === "mistakes" ? { id: "bad-solves" } : PART_PRACTICE[lost[0]?.id ?? "f2l_wait"],
    effectMs: bad.reduce((a, r) => a + r.ms - med, 0) / rows.length,
    n: rows.length,
    of: "solves",
    // more than the 12 % that is usual at this level (rule of thumb)
    p: rows.length >= 60 ? tTail((rate - 0.12) / Math.sqrt((0.12 * 0.88) / rows.length), 500) : 1,
    still: rows.slice(0, RECENT).filter((r) => r.ms > med * 1.25).length / Math.min(RECENT, rows.length) >= rate / 2,
    evidence: [`That was ${bad.length} of ${rows.length} solves. Against the others they lose the most in ${PART_PHRASE[lost[0].id]}, ${s1(lost[0].ms)}, then in ${PART_PHRASE[lost[1].id]}, ${s1(lost[1].ms)}.`],
    thumb: true,
  });

  // What separates fast solves from slow ones: one part has to stand out in both halves of the history
  const share = (rs: readonly CoachRow[]) => {
    const s = [...rs].sort((a, b) => a.ms - b.ms);
    const q = Math.floor(s.length / 4);
    const fast = s.slice(0, q);
    const slow = s.slice(-q);
    const d = mean(slow.map((r) => r.ms)) - mean(fast.map((r) => r.ms));
    return { d, by: Object.fromEntries(PARTS.map((id) => [id, (mean(slow.map((r) => r.parts[id])) - mean(fast.map((r) => r.parts[id]))) / d])) as Record<PartId, number> };
  };
  if (rows.length >= 80) {
    const a = share(rows.filter((_, i) => i % 2 === 0));
    const b = share(rows.filter((_, i) => i % 2 === 1));
    const both = share(rows);
    const top = [...PARTS].sort((x, y) => both.by[y] - both.by[x])[0];
    const ofSolve = mean(rows.map((r) => r.parts[top])) / avg;
    const stands = (x: number) => x >= 0.45 && x >= 2 * ofSolve;
    out.push({
      id: "fast-or-slow",
      part: top,
      title: `Your slow solves are slow because of ${PART_PHRASE[top]}: ${Math.round(both.by[top] * 100)} % of the difference to your fast ones.`,
      how: top === "mistakes" ? cause.how : PART_PRACTICE[top],
      effectMs: (both.d * both.by[top]) / 4,
      n: rows.length,
      of: "solves",
      p: stands(a.by[top]) && stands(b.by[top]) ? 0 : 1,
      still: true,
      evidence: [`The slowest quarter of your solves takes ${s1(both.d)} longer than the fastest, and ${s1(both.d * both.by[top])} of that is there.`],
      // whatever names the part itself says more of it
      unless: ["mistakes", "disasters", "part:", "inside", "cross-", "f2l-", "first-pair"],
    });
  }

  const planned = rows.filter((r) => r.planMs !== null && r.planMs < 60_000 && r.cross.ok);
  if (planned.length >= 40) {
    const s = [...planned].sort((a, b) => a.planMs! - b.planMs!);
    const third = Math.floor(s.length / 3);
    const quick = winsor(s.slice(0, third).map((r) => r.parts.cross + r.pairs[0].look));
    const long = winsor(s.slice(-third).map((r) => r.parts.cross + r.pairs[0].look));
    const c = change(long, quick);
    const cut = s[s.length - third].planMs!;
    out.push({
      id: "planning",
      part: "cross",
      title: `When you plan for more than ${Math.round(cut / 1000)} s, you are ${s1(c?.diff ?? 0)} faster into the first pair.`,
      how: { id: "short-plan" },
      effectMs: ((c?.diff ?? 0) * 2) / 3,
      n: planned.length,
      of: "solves",
      p: c && c.diff > 0 ? c.p : 1,
      still: true,
      evidence: [`Cross and the wait after it take you ${s1(mean(long))} after long planning and ${s1(mean(quick))} after short.`],
    });
  }

  const gyro = rows.filter((r) => r.rotation);
  if (gyro.length >= 30) {
    const g = habit(gyro.map((r) => r.rotation!.ms), 400);
    const count = mean(gyro.map((r) => r.rotation!.n));
    out.push({
      id: "rotations",
      part: "f2l_wait",
      title: `You turn the whole cube ${count.toFixed(1)} times a solve, and wait ${s1(g.m)} for it.`,
      how: { id: "rotations" },
      effectMs: g.m,
      n: g.n,
      of: "solves with the gyroscope",
      p: g.p,
      still: g.still,
      evidence: ["Only the time in which you turned the cube and no side counts."],
    });
  }
  return out;
}

const list = (xs: readonly string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** What each case costs you, dearest first — a ranking, not a finding: it says nothing about luck. */
export const caseCosts = (rows: readonly CoachRow[], kind: DrillKind, level: Level): CaseItem[] =>
  cases(rows.slice(0, CASE_WINDOW_SOLVES), kind, level).flatMap((c) => c.cases!).sort((a, b) => b.costMs - a.costMs);

/** Everything asked, before the rules (tests look here). */
export function candidates(rows: readonly CoachRow[], level: Level, caseRows = rows): Candidate[] {
  const win = rows.slice(0, HABIT_WINDOW);
  const long = rows.slice(0, CASE_WINDOW_SOLVES);
  return [...pairs(win, level), ...typical(win, level), ...longCrosses(win), ...sittings(long.slice(0, HABIT_WINDOW * 2)), ...consistency(win, level, caseRows.slice(0, HABIT_WINDOW)), ...(["oll", "pll", "f2l"] as const).flatMap((k) => cases(caseRows.slice(0, CASE_WINDOW_SOLVES), k, level))];
}

/** Cases that take two algorithms. Seen, not estimated: no question of chance, but only what a week or two can teach is counted. */
const TEACHABLE = 3;
function twoSteps(rows: readonly CoachRow[], level: Level): Finding[] {
  const all = twoStepCases(rows.slice(0, CASE_WINDOW_SOLVES));
  return (["pll", "oll"] as const).flatMap((kind): Finding[] => {
    const cs = all.filter((c) => c.kind === kind);
    if (!cs.length) return [];
    const usual = LEVEL_PARTS[level][`${kind}Recog`] + LEVEL_PARTS[level][`${kind}Exec`];
    const saved = cs.slice(0, TEACHABLE).map((c) => c.savedMs ?? usual / 2);
    const effectMs = cs.slice(0, TEACHABLE).reduce((a, c, i) => a + c.chance * saved[i], 0);
    if (effectMs < MIN_CASES_MS) return [];
    const say = (name: string) => (kind === "pll" ? `the ${name} perm` : name);
    const how: PracticeRef = { id: "case-new", kind, name: cs[0].name };
    const more = cs.length - 1;
    return [{
      id: `two-steps:${kind}`,
      part: `${kind}_exec`,
      title: `You do ${say(cs[0].name)}${more ? ` and ${more} other ${kind.toUpperCase()}${more > 1 ? "s" : ""}` : ""} with two algorithms. One is enough.`,
      how,
      effectMs,
      n: cs.reduce((a, c) => a + c.of, 0),
      of: "times seen",
      p: 0,
      sure: "clear",
      evidence: [
        `That is so for ${list(cs.slice(0, 6).map((c) => `${say(c.name)} (${c.two} of ${c.of} times)`))}${cs.length > 6 ? ` and ${cs.length - 6} more` : ""}.`,
        ...(cs[0].savedMs === null ? [] : [`${say(cs[0].name).replace(/^./, (x) => x.toUpperCase())} takes you ${s1(cs[0].savedMs)} longer than your ${kind.toUpperCase()}s with one algorithm.`]),
        ...(cs.length > TEACHABLE ? ["The cost counts the first three to learn."] : []),
      ],
      skill: skillOf(how),
    }];
  });
}

/**
 * What passes the rules, dearest first. `rows`: newest first (mainRows); `f2l`: the F2L patterns, `turning`: the slow sequences, once they are read.
 * `caseRows`: `rows` and the solves for the cross (coachData `cases`), asked only about cases and what mistakes were.
 */
export function findingsOf(rows: readonly CoachRow[], level: Level, f2l: Report | null = null, turning: TurnSpeed | null = null, caseRows = rows): Finding[] {
  if (rows.length < MIN_SOLVES) return [];
  const asked = candidates(rows, level, caseRows);
  const family = (cs: Candidate[], alpha: number) => {
    const adjusted = holm(cs.map((c) => c.p));
    return cs.map((c, i) => ({ ...c, p: adjusted[i] })).filter((c) => c.p < alpha && c.still && c.effectMs > 0);
  };
  const pass = [...family(asked.filter((c) => !c.set), ALPHA.habits), ...family(asked.filter((c) => c.set), ALPHA.cases)];

  const out: Finding[] = [];
  const finish = (c: Candidate): Finding => {
    const { still: _s, set: _t, unless: _u, ...f } = c;
    return { ...f, sure: c.p < 0.001 ? "clear" : "likely", skill: f.how && skillOf(f.how) };
  };
  // cases of one set: one finding, the dearest first
  for (const set of ["cases:oll", "cases:pll", "cases:f2l"]) {
    const cs = pass.filter((c) => c.set === set).sort((a, b) => b.effectMs - a.effectMs);
    if (!cs.length) continue;
    const items = cs.flatMap((c) => c.cases!).slice(0, 5);
    const kind = items[0].kind;
    const effect = items.reduce((a, i) => a + i.costMs, 0);
    if (effect < MIN_CASES_MS || items.reduce((a, i) => a + i.n, 0) < MIN_CASE_TIMES) continue;
    const names = list(items.slice(0, 3).map((i) => i.name));
    const seeing = items.filter((i) => i.side === "see").length * 2 > items.length;
    const over = mean(items.map((i) => i.meanMs - i.expectedMs));
    // seen late: all cases mixed, the dearest one shown; else the dearest one alone, and a pair that takes a detour needs the shorter way first
    const how: PracticeRef = seeing && kind !== "f2l" ? { id: `${kind}-see`, kind, name: items[0].name } : { id: kind === "f2l" && items[0].over > 2 ? "case-long" : "case-slow", kind, name: items[0].name };
    out.push({
      id: set,
      part: cs[0].part,
      title: `${seeing ? `You see ${kind === "pll" ? "PLL " : ""}${names} late: ${items.length === 1 ? "it is" : "they are"}` : `${kind === "pll" ? `PLL ${names}` : names} ${items.length === 1 ? "is" : "are"}`} ${s1(over)} slower than your other ${kind === "f2l" ? "pairs" : `${kind.toUpperCase()}s`} of that length.`,
      how,
      effectMs: effect,
      n: items.reduce((a, i) => a + i.n, 0),
      of: "times seen",
      p: Math.min(...cs.map((c) => c.p)),
      sure: cs[0].p < 0.001 ? "clear" : "likely",
      evidence: items.map((i, k) => {
        const name = `${kind === "pll" ? "PLL " : ""}${i.name}`;
        return k ? `${name} takes ${s1(i.meanMs)} instead of ${s1(i.expectedMs)}.` : `${name} took you ${s1(i.meanMs)} on average in the last ${i.n} times, and ${s1(i.expectedMs)} would fit your other cases. The time goes into ${i.side === "see" ? "seeing it" : "turning it"}.`;
      }),
      skill: skillOf(how),
      cases: items,
    });
  }
  const single = pass.filter((c) => !c.set && c.effectMs >= MIN_EFFECT_MS);
  const shown = [...out.map((f) => f.id), ...single.map((c) => c.id)];
  const hidden = (c: Candidate) => c.unless?.some((u) => shown.some((id) => id !== c.id && id.startsWith(u)));
  out.push(...single.filter((c) => !hidden(c)).map(finish));
  out.push(...twoSteps(caseRows, level), ...sameTurnFindings(caseRows.slice(0, CASE_WINDOW_SOLVES)));
  return [...withF2l(out.sort((a, b) => b.effectMs - a.effectMs), f2l, rows.slice(0, HABIT_WINDOW)), ...turningFindings(turning)].sort((a, b) => b.effectMs - a.effectMs);
}
