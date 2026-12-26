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
 *      set at least MIN_CASES_MS).
 *
 * What it is compared with: the solver himself wherever he can be his own
 * measure (his other pairs, his other cases of that length, his other
 * sittings), else what is typical for a solver of his average (levels.ts, a
 * rule of thumb, and the evidence says so).
 *
 * Whether something IS a habit is asked of `HABIT_WINDOW` solves. How MUCH it is
 * now is said from the same solves as the average (goal.ts, currentRows)
 * wherever the page shows that quantity elsewhere: one quantity, one value.
 *
 * `effectMs` is always seconds a solve, so findings of different kinds rank
 * against each other. Single values are capped (winsor): one disaster is a
 * disaster, not a habit. Read-only over the rows. Pure.
 */

import { SITTING_GAP_MS } from "../insights/types";
import { typicalAt } from "../insights/levels";
import { currentRows, targetParts, waitBefore } from "./goal";
import { LEVEL_PARTS, type Level } from "../insights/levels";
import { type DrillKind, caseInfo, meanLength } from "./cases";
import { change, holm, mean, pAbove, sd, tTail, trimmed, winsor } from "./stats";
import { type CoachRow, PARTS, PART_PHRASE, type PartId, type SkillId } from "./types";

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
export const MIN_CASES_MS = 15;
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
}

export interface Finding {
  id: string;
  part: PartId | null;
  /** One plain sentence: what happens. */
  title: string;
  /** One plain sentence: what to do. */
  action: string;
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
  /** What trains it; null: advice only. */
  skill: SkillId | null;
  cases?: CaseItem[];
}

interface Candidate extends Omit<Finding, "p" | "sure"> {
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
  const more = lookNow - mean([1, 2, 3].map((k) => waitBefore(kept, k)));
  out.push({
    id: "first-pair",
    part: "f2l_wait",
    title: `You wait ${s1(lookNow)} after the cross before the first pair, ${s1(more)} more than before the others.`,
    action: "Find the first pair during inspection, and keep your eyes on it while the cross finishes.",
    effectMs: more,
    n: first.n,
    of: "solves",
    p: first.p,
    still: first.still,
    evidence: [`You waited longer before the first pair than before the others in ${good.filter((r) => r.pairs[0].look > mean(r.pairs.slice(1).map((p) => p.look))).length} of ${good.length} solves.`, `A sub-${level} solver usually has about ${s2(LEVEL_PARTS[level].f2lBetween / 4)} there.`],
    skill: "first-pair",
  });

  for (let k = 0; k < 4; k++) {
    // the wait before the first pair has its own question
    const v = (r: CoachRow, i: number) => pairMs(r.pairs[i]) - (k === 0 ? r.pairs[i].look : 0);
    const h = habit(good.map((r) => v(r, k) - mean([0, 1, 2, 3].filter((i) => i !== k).map((i) => v(r, i)))), 250);
    out.push({
      id: `pair-${k + 1}`,
      part: "f2l_turn",
      title: `Your ${POSITION[k]} pair takes ${s1(h.m)} longer than the other three.`,
      action: k === 3 ? "The last pair has only one free slot: look for it while the third goes in." : "Slow down a little on the pair before it, and look for this one meanwhile.",
      effectMs: h.m,
      n: h.n,
      of: "solves",
      p: h.p,
      still: h.still,
      evidence: [`By pair: ${[0, 1, 2, 3].map((i) => s2(mean(winsor(good.map((r) => pairMs(r.pairs[i])))))).join(", ")}.`],
      skill: "lookahead",
      unless: ["slots:back", "slots:one"],
    });
  }

  // Which slot: against the usual of the place in the order the pair had
  const usual = [0, 1, 2, 3].map((k) => mean(winsor(good.map((r) => pairMs(r.pairs[k])))));
  const over = good.map((r) => new Map(r.pairs.map((p, k) => [p.slot, pairMs(p) - usual[k]])));
  const slots = ["FR", "FL", "BR", "BL"] as const;
  const of = (m: Map<string | null, number>, ss: readonly string[]) => mean(ss.map((x) => m.get(x)!));
  const full = over.filter((m) => slots.every((x) => m.has(x)));
  const one = slots.map((x) => ({ x, h: habit(full.map((m) => of(m, [x]) - of(m, slots.filter((y) => y !== x))), 200) }));
  const back = habit(full.map((m) => of(m, ["BR", "BL"]) - of(m, ["FR", "FL"])), 150);
  const worst = [...one].sort((a, b) => b.h.m - a.h.m);
  // both back slots carry it: it is the back; else the one slot
  const isBack = ["BR", "BL"].includes(worst[0]?.x) && ["BR", "BL"].includes(worst[1]?.x) && worst[1].h.m > worst[0].h.m * 0.35;
  const slotEvidence = `Against your usual pair: ${one.map((o) => `${SLOT_NAME[o.x]} ${o.h.m >= 0 ? "+" : "−"}${s2(Math.abs(mean(winsor(full.map((m) => of(m, [o.x]))))))}`).join(", ")}.`;
  if (full.length >= 30) {
    out.push({
      id: "slots:back",
      part: "f2l_turn",
      title: `Pairs into the back slots take ${s1(back.m)} longer each.`,
      action: "Practise the two back slots alone until they need no turn of the cube and no second look.",
      effectMs: back.m * 2,
      n: back.n,
      of: "solves",
      p: isBack ? back.p : 1,
      still: back.still,
      evidence: [slotEvidence],
      skill: "slots:BR+BL",
    });
    for (const o of one)
      out.push({
        id: `slots:one:${o.x}`,
        part: "f2l_turn",
        title: `The ${SLOT_NAME[o.x]} slot takes ${s1(o.h.m)} longer than the others.`,
        action: `Practise only the ${SLOT_NAME[o.x]} slot for a while.`,
        effectMs: o.h.m,
        n: o.h.n,
        of: "solves",
        p: isBack ? 1 : o.h.p,
        still: o.h.still,
        evidence: [slotEvidence],
        skill: `slots:${o.x}`,
      });
  }
  return out;
}

/** Against what is typical at your average: many moves, slow moves, a stop in the cross, late recognition, … */
function typical(rows: readonly CoachRow[], level: Level): Candidate[] {
  const avg = trimmed(rows, (r) => r.ms).average;
  const t = typicalAt(avg);
  const per = targetParts(t.parts);
  const out: Candidate[] = [];
  const kept = currentRows(rows);
  const at = `typical at ${(avg / 1000).toFixed(1)} s`;
  const add = (id: string, xs: number[], usual: number, slack: number, c: Pick<Candidate, "part" | "title" | "action" | "skill" | "evidence" | "effectMs"> & { unless?: string[]; of?: string }) => {
    const h = habit(xs, usual + slack);
    out.push({ of: "solves", ...c, id, n: h.n, p: xs.length >= 30 ? h.p : 1, still: h.still, thumb: true });
  };
  const good = rows.filter(clean);
  const moves = good.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0));
  const perMove = good.map((r, i) => r.parts.f2l_turn / Math.max(1, moves[i]));
  const mMoves = mean(kept.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0)));
  const mPer = mean(perMove);
  const usualPer = per.f2l_turn / t.f2lMoves;
  add("f2l-moves", moves, t.f2lMoves, 3, {
    part: "f2l_turn",
    title: `Your F2L takes ${mMoves.toFixed(0)} moves, about ${(mMoves - t.f2lMoves).toFixed(0)} more than it needs.`,
    action: "Look up your longest pair cases: most need 8 moves or fewer.",
    effectMs: (mMoves - t.f2lMoves) * mPer,
    evidence: [`${mMoves.toFixed(1)} moves in F2L; about ${t.f2lMoves.toFixed(0)} is ${at}. Each move takes you ${s2(mPer)}.`],
    skill: "lookahead",
  });
  add("f2l-speed", perMove, usualPer, usualPer * 0.15, {
    part: "f2l_turn",
    title: `You turn slowly in F2L: ${(1000 / mPer).toFixed(1)} moves a second.`,
    action: "Repeat your most common pair cases until they run without thinking.",
    effectMs: (mPer - usualPer) * mMoves,
    evidence: [`${s2(mPer)} a move against about ${s2(usualPer)}, ${at}. Your number of moves (${mMoves.toFixed(0)}) is not the reason.`],
    skill: "lookahead",
    unless: ["slots:back", "slots:one"],
  });
  const cross = rows.filter((r) => r.cross.ok);
  const cMoves = cross.map((r) => r.cross.moves);
  const cPause = cross.map((r) => r.cross.pause);
  const usualStop = t.parts.cross * 0.16;
  add("cross-pause", cPause, usualStop, 150, {
    part: "cross",
    title: `You stop inside the cross for ${s1(mean(winsor(cPause)))}.`,
    action: "Plan the cross to its last move before you start, then turn it in one go.",
    effectMs: mean(winsor(cPause)) - usualStop,
    evidence: [`About ${s2(usualStop)} is ${at}. In ${Math.round((100 * cPause.filter((x) => x > 400).length) / Math.max(1, cPause.length))} % of your crosses the stops add up to more than 0.4 s.`],
    skill: "cross",
  });
  const cPer = mean(cross.map((r) => (r.parts.cross - r.cross.pause) / Math.max(1, r.cross.moves)));
  add("cross-moves", cMoves, t.crossMoves, 1, {
    part: "cross",
    title: `Your cross takes ${mean(cMoves).toFixed(1)} moves.`,
    action: "Look for one shorter way before you start: 8 moves or fewer is always possible.",
    effectMs: (mean(cMoves) - t.crossMoves) * cPer,
    evidence: [`About ${t.crossMoves.toFixed(0)} is ${at}; the shortest cross takes 5.8 on average.`],
    skill: "cross",
  });
  const slow = (id: PartId, title: string, action: string, skill: SkillId, unless: string[] = []) => {
    const ok = rows.filter((r) => (id.startsWith("oll") ? r.oll.ok : id.startsWith("pll") ? r.pll.ok : id === "auf" ? r.oll.ok && r.pll.ok : id === "f2l_wait" ? clean(r) : true));
    const xs = ok.map((r) => r.parts[id]);
    const m = mean(kept.map((r) => r.parts[id]));
    add(`part:${id}`, xs, per[id], Math.max(150, per[id] * 0.2), { part: id, title: title.replace("{t}", s1(m)), action, skill, unless, effectMs: m - per[id], evidence: [`${s2(m)} against about ${s2(per[id])}, ${at}. It is ${s2(targetParts(LEVEL_PARTS[level])[id])} at sub-${level}.`] });
  };
  slow("f2l_wait", "The pauses in your F2L add up to {t}.", "Turn slower and never stop: look for the next pair while this one goes in.", "lookahead", ["first-pair", "rotations"]);
  slow("oll_recog", "It takes you {t} to see which OLL you have.", "Practise recognising OLLs on the screen, all cases mixed.", "recog:oll", ["cases:oll"]);
  slow("pll_recog", "It takes you {t} to see which PLL you have.", "Practise recognising PLLs from two sides, all cases mixed.", "recog:pll", ["cases:pll"]);
  slow("auf", "You hesitate {t} around the last layer's U turns.", "Decide the U turn while the algorithm before it is still running.", "recog:pll");
  return out;
}

// ─── cases ───

function cases(rows: readonly CoachRow[], kind: DrillKind, level: Level): Candidate[] {
  interface Seen {
    name: string;
    look: number;
    turn: number;
    len: number;
  }
  const seen: Seen[] = [];
  for (const r of rows) {
    if (kind === "f2l") {
      for (const p of r.pairs)
        // (an F2L case has another algorithm for each slot: the turns done count, up to what the case needs)
        if (p.ok && p.case?.startsWith("f2l:")) seen.push({ name: p.case.slice(4), look: 0, turn: p.pause + p.turn, len: Math.min(p.moves, caseInfo("f2l", p.case.slice(4))?.length ?? 0) });
    } else {
      const u = r[kind];
      if (u.ok && u.case) seen.push({ name: u.case, look: u.look, turn: u.exec, len: caseInfo(kind, u.case)?.length ?? 0 });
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
      action: "",
      effectMs: cost,
      n: idx.length,
      of: "times",
      p,
      still: mean(recent) - exp >= excess / 2,
      evidence: [],
      skill: `drill:${kind}:${name}`,
      cases: [{ kind, name, n: idx.length, meanMs: m, expectedMs: exp, costMs: cost, side: kind !== "f2l" && see > excess / 2 ? "see" : "turn" }],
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
    action: "Begin with three solves that do not count, before you drill or time anything.",
    effectMs: (mean(warm) * 3) / Math.max(1, size),
    n: warm.length,
    of: "sittings",
    p: warm.length >= 6 ? pAbove(warm, 300) : 1,
    still: true,
    evidence: [`In ${warm.filter((x) => x > 0).length} of ${warm.length} sittings with eight solves or more.`],
    skill: null,
  });
  const long = all.filter((x) => x.length >= 24).map((x) => ms(x.slice(-Math.floor(x.length / 4))) - ms(x.slice(Math.floor(x.length / 4), Math.floor(x.length / 2))));
  out.push({
    id: "tired",
    part: null,
    title: `At the end of long sittings you are ${s1(mean(long))} slower.`,
    action: "Stop, or take a break, after about twenty timed solves.",
    effectMs: mean(long) / 4,
    n: long.length,
    of: "long sittings",
    p: long.length >= 5 ? pAbove(long, 300) : 1,
    still: true,
    evidence: ["The last quarter against the second quarter of sittings with 24 solves or more."],
    skill: null,
  });
  return out;
}

const MISTAKE_NAME = { undo: "turns you undid", pair: "pairs put in wrong", alg: "algorithms that went wrong", auf: "U turns corrected" };

function consistency(rows: readonly CoachRow[], level: Level): Candidate[] {
  const out: Candidate[] = [];
  const avg = trimmed(rows, (r) => r.ms).average;
  const usual = typicalAt(avg).parts.mistakes;
  const h = habit(rows.map((r) => r.parts.mistakes), usual + 100);
  const now = mean(currentRows(rows).map((r) => r.parts.mistakes));
  const kinds = (Object.keys(MISTAKE_NAME) as (keyof typeof MISTAKE_NAME)[]).map((k) => ({ k, ms: mean(rows.map((r) => r.wrong[k])) })).sort((a, b) => b.ms - a.ms);
  const withOne = rows.filter((r) => r.parts.mistakes > 300).length;
  out.push({
    id: "mistakes",
    part: "mistakes",
    title: `Mistakes cost you ${s1(now)} a solve, mostly ${MISTAKE_NAME[kinds[0].k]}.`,
    action: "Do sets where the only goal is a solve without a mistake, a little slower than usual.",
    effectMs: now - LEVEL_PARTS[level].mistakes,
    n: h.n,
    of: "solves",
    p: h.p,
    still: h.still,
    evidence: [`${withOne} of ${rows.length} solves had one. By kind: ${kinds.filter((x) => x.ms >= 20).map((x) => `${MISTAKE_NAME[x.k]} ${s2(x.ms)}`).join(", ")}.`, `About ${s2(usual)} is typical at ${(avg / 1000).toFixed(1)} s.`],
    thumb: true,
    skill: "clean",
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
    action: lost[0]?.id === "mistakes" ? "After a mistake, stop for a moment and look, instead of turning on." : `Look at one of them: most of the time was lost in ${PART_PHRASE[lost[0]?.id ?? "f2l_wait"]}.`,
    effectMs: bad.reduce((a, r) => a + r.ms - med, 0) / rows.length,
    n: rows.length,
    of: "solves",
    // more than the 12 % that is usual at this level (rule of thumb)
    p: rows.length >= 60 ? tTail((rate - 0.12) / Math.sqrt((0.12 * 0.88) / rows.length), 500) : 1,
    still: rows.slice(0, RECENT).filter((r) => r.ms > med * 1.25).length / Math.min(RECENT, rows.length) >= rate / 2,
    evidence: [`${bad.length} of ${rows.length} solves. They lost most in: ${lost.slice(0, 3).map((x) => `${PART_PHRASE[x.id]} ${s1(x.ms)}`).join(", ")}.`],
    thumb: true,
    skill: lost[0]?.id === "mistakes" ? "clean" : null,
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
      action: "Speed elsewhere will not make you steadier; this will.",
      effectMs: (both.d * both.by[top]) / 4,
      n: rows.length,
      of: "solves",
      p: stands(a.by[top]) && stands(b.by[top]) ? 0 : 1,
      still: true,
      evidence: [`Your fastest and slowest quarters are ${s1(both.d)} apart, ${s1(both.d * both.by[top])} of it there.`],
      skill: null,
      unless: ["mistakes", "disasters", "part:f2l_wait"],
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
      action: "Use more of the inspection before you start.",
      effectMs: ((c?.diff ?? 0) * 2) / 3,
      n: planned.length,
      of: "solves",
      p: c && c.diff > 0 ? c.p : 1,
      still: true,
      evidence: [`Cross and the wait after it: ${s2(mean(long))} after long planning, ${s2(mean(quick))} after short.`],
      skill: "cross",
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
      action: "Solve back pairs from where they are. Turn the cube only while the last pair goes in.",
      effectMs: g.m,
      n: g.n,
      of: "solves with the gyroscope",
      p: g.p,
      still: g.still,
      evidence: ["Only the time a rotation took from the gaps between turns counts."],
      skill: "slots:BR+BL",
    });
  }
  return out;
}

const list = (xs: readonly string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** What each case costs you, dearest first — a ranking, not a finding: it says nothing about luck. */
export const caseCosts = (rows: readonly CoachRow[], kind: DrillKind, level: Level): CaseItem[] =>
  cases(rows.slice(0, CASE_WINDOW_SOLVES), kind, level).flatMap((c) => c.cases!).sort((a, b) => b.costMs - a.costMs);

/** Everything asked, before the rules (tests look here). */
export function candidates(rows: readonly CoachRow[], level: Level): Candidate[] {
  const win = rows.slice(0, HABIT_WINDOW);
  const long = rows.slice(0, CASE_WINDOW_SOLVES);
  return [...pairs(win, level), ...typical(win, level), ...sittings(long.slice(0, HABIT_WINDOW * 2)), ...consistency(win, level), ...(["oll", "pll", "f2l"] as const).flatMap((k) => cases(long, k, level))];
}

/** What passes the rules, dearest first. `rows`: newest first (mainRows). */
export function findingsOf(rows: readonly CoachRow[], level: Level): Finding[] {
  if (rows.length < MIN_SOLVES) return [];
  const asked = candidates(rows, level);
  const family = (cs: Candidate[], alpha: number) => {
    const adjusted = holm(cs.map((c) => c.p));
    return cs.map((c, i) => ({ ...c, p: adjusted[i] })).filter((c) => c.p < alpha && c.still && c.effectMs > 0);
  };
  const pass = [...family(asked.filter((c) => !c.set), ALPHA.habits), ...family(asked.filter((c) => c.set), ALPHA.cases)];

  const out: Finding[] = [];
  const finish = (c: Candidate): Finding => {
    const { still: _s, set: _t, unless: _u, ...f } = c;
    return { ...f, sure: c.p < 0.001 ? "clear" : "likely" };
  };
  // cases of one set: one finding, the dearest first
  for (const set of ["cases:oll", "cases:pll", "cases:f2l"]) {
    const cs = pass.filter((c) => c.set === set).sort((a, b) => b.effectMs - a.effectMs);
    if (!cs.length) continue;
    const items = cs.flatMap((c) => c.cases!).slice(0, 5);
    const kind = items[0].kind;
    const effect = items.reduce((a, i) => a + i.costMs, 0);
    if (effect < MIN_CASES_MS) continue;
    const names = list(items.slice(0, 3).map((i) => i.name));
    const seeing = items.filter((i) => i.side === "see").length * 2 > items.length;
    const over = mean(items.map((i) => i.meanMs - i.expectedMs));
    out.push({
      id: set,
      part: cs[0].part,
      title: `${kind === "pll" ? `PLL ${names}` : names} ${items.length === 1 ? "is" : "are"} ${s1(over)} slower than your other ${kind === "f2l" ? "pairs" : `${kind.toUpperCase()}s`} of that length.`,
      action: seeing ? `You turn ${items.length === 1 ? "it" : "them"} well enough but see ${items.length === 1 ? "it" : "them"} late. Practise recognising ${kind.toUpperCase()}s, all mixed.` : `Drill ${items.length === 1 ? "it" : "them"} until ${items.length === 1 ? "it runs" : "they run"} without a stop, or find a better algorithm.`,
      effectMs: effect,
      n: items.reduce((a, i) => a + i.n, 0),
      of: "times seen",
      p: Math.min(...cs.map((c) => c.p)),
      sure: cs[0].p < 0.001 ? "clear" : "likely",
      evidence: items.map((i) => `${kind === "pll" ? "PLL " : ""}${i.name}: ${s2(i.meanMs)}, expected ${s2(i.expectedMs)}, slow to ${i.side}. Seen ${i.n} times. Costs ${s2(i.costMs)} a solve.`),
      skill: kind !== "f2l" && seeing ? `recog:${kind}` : cs[0].skill,
      cases: items,
    });
  }
  const single = pass.filter((c) => !c.set && c.effectMs >= MIN_EFFECT_MS);
  const shown = [...out.map((f) => f.id), ...single.map((c) => c.id)];
  const hidden = (c: Candidate) => c.unless?.some((u) => shown.some((id) => id !== c.id && id.startsWith(u)));
  out.push(...single.filter((c) => !hidden(c)).map(finish));
  return out.sort((a, b) => b.effectMs - a.effectMs);
}
