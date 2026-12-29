/**
 * Verdicts — what was good and what was bad in one solve (spec 4.5–4.8):
 * the candidate items (✓ / ✗) with their thresholds, ranking and caps,
 * streaks across the sitting, and the headline. Every text the analysis
 * shows about a solve is built here, so it can be tested (and later
 * translated) in one place.
 *
 * Which items pass depends on the facts and baselines only; the record is
 * read for move names and times (texts and replay ranges).
 *
 * Gyroscope solves (SolveFacts.rotation): the cross / F2L pauses are judged
 * without the regrips, against solves with rotation data (baselines.ts), and
 * the regrips have their own ✗ ("rotation") when their waiting is over the
 * usual by MIN_ROTATION_MS and 2 MADs — named by the pair that had the most,
 * as measured ("2 rotations in pair 3, 0.80 s"), never "probably".
 *
 * An xcross (UnitFacts.xcross) has no cross or F2L items of its own (no
 * baseline fits it); it is a ✓ only when faster than the usual cross plus
 * the pair(s) it took along. A PLL skip's final AUF is no "slow AUF".
 *
 * Pure — no React, no storage.
 */

import type { SolveRecord } from "../../types/solve";
import { type CaseKind, caseTitle } from "../solveCases";
import { buildBaselines, groupOf, idleSample, idleValue, skipAuf, skipOf, stageTones, usable } from "./baselines";
import { idleSpans, refMoves, type IdleSpan } from "./facts";
import { heldName } from "./held";
import { placeWords, slipWords } from "./slipWords";
import {
  BAD_MADS,
  type Baselines,
  DEFAULT_FLOOR_MS,
  type DrillTarget,
  FOCUS_AFTER,
  GOOD_MADS,
  type IdleCategory,
  MIN_ALG_MS,
  MIN_AUF_MS,
  MIN_CASE_SAMPLES,
  caseUsual,
  MIN_PAIR_MS,
  MIN_LOSS_MS,
  MIN_ROTATION_MS,
  type RotationItem,
  MIN_SAMPLES,
  MIN_UNDO_MS,
  MOVES_NOTICE,
  PROVISIONAL_BELOW,
  SITTING_GAP_MS,
  STAGE_EXPLAINED_SHARE,
  type Mistake,
  type SolveFacts,
  STAGE_FLOOR_MS,
  type Stat,
  STREAK_LOOKBACK,
  TURN_ALLOWANCE_MS,
  TURN_FLOOR_MS,
  type UnitFacts,
  type Verdict,
  type VerdictItem,
} from "./types";

type Rec = Pick<SolveRecord, "moves"> & Partial<Pick<SolveRecord, "cfop">>;

const MINUS = "−";
/** "1.23" (seconds, absolute value). */
export const sec = (ms: number, d = 2) => (Math.abs(ms) / 1000).toFixed(d);
/** "+1.23" / "−1.23" (U+2212). */
export const signed = (ms: number, d = 2) => `${ms < 0 ? MINUS : "+"}${sec(ms, d)}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const GROUP_WORD: Record<string, string> = { cross: "cross", f2l: "F2L", oll: "OLL", pll: "PLL" };
/** "cross", "F2L", "OLL", "PLL", else the group itself. */
export const groupWord = (g: string) => GROUP_WORD[g] ?? g;

type UnitCase = NonNullable<UnitFacts["case"]>;
const isReal = (c: UnitFacts["case"]): c is UnitCase => !!c && c.name !== "skip" && c.name !== "other";
const titleOf = (c: UnitCase) => caseTitle({ kind: c.kind as CaseKind, name: c.name });

/** "the cross", "pair 2", "OLL 24", "PLL". */
export function unitLabel(u: UnitFacts): string {
  if (u.id === "cross") return "the cross";
  const f = u.id.match(/^f2l-(\d)$/);
  if (f) return `pair ${f[1]}`;
  if (isReal(u.case)) return titleOf(u.case);
  return groupWord(u.group);
}
/** The case's title, else the group word. */
export const caseOrGroup = (u: UnitFacts) => (isReal(u.case) ? titleOf(u.case) : groupWord(u.group));
export const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

function drillForUnit(u: UnitFacts, recognise: boolean): DrillTarget | undefined {
  if (u.group === "cross") return { type: "trainer", trainer: "cross", stage: "cross" };
  if (u.group === "f2l") {
    if (!recognise && isReal(u.case)) return { type: "drill", kind: u.case.kind, name: u.case.name, ...(u.case.subgroup ? { subgroup: u.case.subgroup } : {}) };
    return { type: "trainer", trainer: "f2l", stage: "f2l-1" };
  }
  if (!isReal(u.case)) return undefined;
  return recognise ? { type: "trainer", trainer: u.group as "oll" | "pll", stage: u.id, caseName: u.case.name } : { type: "drill", kind: u.case.kind, name: u.case.name };
}

/** `passesBad`: a loss worth a ✗. */
export const passesBad = (lost: number, s: Stat) => lost >= Math.max(MIN_LOSS_MS, BAD_MADS * s.mad);
/** `passesGood`: a gain worth a ✓. */
export const passesGood = (gain: number, s: Stat) => gain >= Math.max(MIN_LOSS_MS, GOOD_MADS * s.mad);

export type Candidate = Omit<VerdictItem, "streak" | "show">;

/**
 * Every item that passes its threshold, unranked and uncapped. Which items pass (ids, ms) depends on the
 * facts and baselines only; `rec` is read for the texts and replay ranges — null (the streak look-back)
 * leaves those empty.
 */
export function candidates(
  rec: Rec | null,
  f: SolveFacts,
  b: Baselines,
  nameOf: (rawIndex: number) => string = rec ? heldName(rec, rec.cfop ?? []) : () => ""
): { good: Candidate[]; bad: Candidate[] } {
  const good: Candidate[] = [];
  const bad: Candidate[] = [];
  const t: number[] = rec ? rec.moves.map((m) => m.relativeMs) : [];
  const gapOf = (i: number) => (i <= 0 ? (t[0] ?? 0) : t[i] - t[i - 1]);
  const lead = (i: number) => (t[i] ?? 0) - Math.min(gapOf(i), TURN_ALLOWANCE_MS);
  const unit = (id: string) => f.units.find((u) => u.id === id);
  const haveBaseline = b.n >= MIN_SAMPLES;
  const spans = rec ? idleSpans(rec, f) : [];
  // a gap a regrip ended in is no pause to point at (gyroscope: it is counted under rotations)
  const rotatedAt = new Set((f.rotation?.list ?? []).filter((r) => r.ms > 0).map((r) => r.atMove));
  const longest = (pred: (s: IdleSpan) => boolean) =>
    spans.filter((s) => !s.mistake && !s.auf && !rotatedAt.has(s.move) && pred(s)).sort((x, y) => y.toMs - y.fromMs - (x.toMs - x.fromMs))[0];
  const replayOfSpan = (s: IdleSpan) => ({ fromMs: s.fromMs, toMs: t[s.move], fromMove: Math.max(0, s.move - 1), toMove: s.move });

  // ── mistakes (need no baseline) ──
  const algTexts = (u: UnitFacts, m: Mistake) => {
    const a = u.alg;
    if (!a || (a.kind !== "execution" && a.kind !== "misrecognition" && a.kind !== "wrongSide")) return null;
    const kindWord = groupWord(u.group);
    const caseName = caseOrGroup(u);
    if (a.kind === "misrecognition") {
      const did = caseTitle({ kind: u.group as CaseKind, name: a.did });
      return {
        title: `You did the ${did} — the case was ${caseName}`,
        evidence: `${did}'s algorithm, then ${sec((t[m.toMove] ?? 0) - (t[a.cleanAt] ?? 0))} s to recognise ${a.finalCase ? caseTitle({ kind: u.group as CaseKind, name: a.finalCase }) : "the case that came up"} and finish. ${sec(m.ms)} s in all.`,
        phrase: (d: number) => `${sec(d, 1)} s lost: ${did} instead of ${caseName}`,
        replay: { fromMs: lead(a.atMove), toMs: t[a.cleanAt] ?? m.toMs, fromMove: a.atMove, toMove: a.cleanAt },
        drill: { type: "trainer" as const, trainer: u.group as "oll" | "pll", stage: u.id, caseName: u.case!.name },
      };
    }
    if (a.kind === "wrongSide")
      return {
        title: `You did ${caseName} from the wrong side`,
        evidence: `The right algorithm, but the top was not turned into place before it. ${sec(m.ms)} s in all.`,
        phrase: (d: number) => `${sec(d, 1)} s lost: ${caseName} from the wrong side`,
        replay: { fromMs: lead(a.atMove), toMs: t[a.cleanAt] ?? m.toMs, fromMove: a.atMove, toMove: a.cleanAt },
        drill: { type: "trainer" as const, trainer: u.group as "oll" | "pll", stage: u.id, caseName: u.case!.name },
      };
    // which turns were made says more than the first of them alone
    const slip = a.slip ? slipWords(a.slip, placeWords(a.slip)) : `turn ${a.step} was ${a.played}`;
    const until = a.restart ? "you started again" : a.finalCase ? `a clean ${kindWord} (${a.finalCase}) came up` : "the end";
    return {
      title: `Your ${caseName} went wrong at turn ${a.step} (${a.played} instead of ${a.expected})${a.restart ? "; you started again" : ""}`,
      evidence: `${a.alg}. ${slip[0].toUpperCase()}${slip.slice(1)}. ${sec(m.ms)} s until ${until}.`,
      phrase: (d: number) => `${sec(d, 1)} s lost to a slip in ${caseName}`,
      replay: { fromMs: Math.max(0, (t[a.atMove] ?? 0) - 1000), toMs: Math.min(m.toMs, (t[a.atMove] ?? 0) + 3000), fromMove: a.atMove, toMove: m.toMove },
      drill: { type: "drill" as const, kind: u.case!.kind, name: u.case!.name },
    };
  };
  for (const m of f.mistakes.filter((x) => x.kind === "broken")) {
    const u = unit(m.unit)!;
    const usual = haveBaseline && b.units[u.id]?.totalMs.n >= MIN_SAMPLES ? b.units[u.id].totalMs.median : null;
    const lost = usual !== null ? Math.max(0, u.totalMs - usual) : m.ms;
    const ref = u.case ? refMoves(u.case.kind, u.case.name) : null;
    const cls = rec ? algTexts(u, m) : null;
    bad.push({
      id: `mistake:broken:${u.id}`,
      kind: "bad",
      ms: lost,
      confidence: "high",
      unit: u.id,
      title: cls ? cls.title : `${caseOrGroup(u)} fell apart`,
      evidence: cls
        ? `${cls.evidence} Not counted in your ${groupWord(u.group)} average.`
        : `${u.moves} turns in ${sec(u.totalMs)} s${ref !== null ? ` — the algorithm is ${ref} turns` : ""}. Not counted in your ${groupWord(u.group)} average.`,
      phrase: `${caseOrGroup(u)} fell apart`,
      replay: cls ? cls.replay : { fromMs: m.fromMs, toMs: m.toMs, fromMove: m.fromMove, toMove: m.toMove },
      drill: drillForUnit(u, false),
    });
  }
  for (const m of f.mistakes.filter((x) => x.kind === "alg")) {
    const u = unit(m.unit);
    if (!u || m.ms < MIN_ALG_MS) continue;
    const cls = algTexts(u, m);
    bad.push({
      id: `mistake:alg:${u.id}`,
      kind: "bad",
      ms: m.ms,
      confidence: "high",
      unit: u.id,
      title: cls?.title ?? `${caseOrGroup(u)}: the algorithm went wrong`,
      evidence: cls?.evidence ?? "",
      phrase: cls ? cls.phrase(m.ms) : `${sec(m.ms, 1)} s lost in ${caseOrGroup(u)}`,
      replay: rec ? (cls?.replay ?? { fromMs: m.fromMs, toMs: m.toMs, fromMove: m.fromMove, toMove: m.toMove }) : undefined,
      drill: cls?.drill ?? drillForUnit(u, false),
    });
  }
  const pairs = f.mistakes.filter((x) => x.kind === "misslot" || x.kind === "twisted" || x.kind === "pairBroken");
  const pairMs = pairs.reduce((a, x) => a + x.ms, 0);
  if (pairs.length && pairMs >= MIN_PAIR_MS) {
    const m = [...pairs].sort((x, y) => y.ms - x.ms)[0];
    const at = m.atMove ?? m.fromMove;
    const P = m.pair ?? "";
    const atUnit = f.units.find((u) => u.startMove !== null && at >= u.startMove && at <= u.endMove!);
    const how = m.twist ? (m.twist.corner && m.twist.edge ? "twisted and flipped" : m.twist.edge ? "flipped" : "twisted") : "twisted";
    const title = m.kind === "misslot" ? `Pair ${P} went into slot ${m.slot}` : m.kind === "twisted" ? `Pair ${P} went in ${how}` : `Pair ${P} broken by the next insert`;
    const others = f.units.filter((u) => u.group === "f2l" && u.endMove !== null && u.endMove >= at && u.endMove < m.toMove).length;
    const evidence =
      m.kind === "pairBroken"
        ? `${nameOf(at)} took it apart; solved again ${sec(m.ms)} s later at ${nameOf(m.toMove)}.`
        : m.parked
          ? `At ${nameOf(at)} (turn ${at + 1}). You finished ${others || 1} other pair${others > 1 ? "s" : ""} first; taking it out cost ${sec(m.ms)} s.`
          : `At ${nameOf(at)} (turn ${at + 1}) — out again ${sec(m.ms)} s later at ${nameOf(m.toMove)}.`;
    const word = m.kind === "misslot" ? "a misslotted pair" : m.kind === "twisted" ? "a twisted pair" : "a broken pair";
    bad.push({
      id: "mistake:pair",
      kind: "bad",
      ms: pairMs,
      confidence: "medium",
      unit: m.unit,
      title,
      evidence: `${evidence}${pairs.length > 1 ? ` ${pairs.length} pair mistakes, ${sec(pairMs)} s in all.` : ""}`,
      phrase: `${sec(pairMs, 1)} s lost to ${word}`,
      replay: rec ? { fromMs: lead(at), toMs: t[m.toMove] ?? m.toMs, fromMove: at, toMove: m.toMove } : undefined,
      drill: { type: "trainer", trainer: "f2l", stage: atUnit?.id ?? m.unit, ...(m.pair ? { slot: m.pair } : {}) },
    });
  }
  const undos = f.mistakes.filter((x) => x.kind === "undo");
  const undoMs = undos.reduce((a, x) => a + x.ms, 0);
  if (undos.length && undoMs >= MIN_UNDO_MS) {
    const m = [...undos].sort((x, y) => y.ms - x.ms)[0];
    const u = unit(m.unit);
    const a = nameOf(m.fromMove);
    const z = nameOf(m.toMove);
    const where = u ? unitLabel(u) : "the solve";
    const rest = undos.filter((x) => x !== m);
    const restWhere = [...new Set(rest.map((x) => (unit(x.unit) ? unitLabel(unit(x.unit)!) : "the solve")))];
    const more = rest.length === 0 ? "" : rest.length === 1 ? ` One more in ${restWhere[0]}, ${sec(undoMs)} s in all.` : ` ${rest.length} more (${restWhere.join(", ")}), ${sec(undoMs)} s in all.`;
    const inLL = !!u && (u.group === "oll" || u.group === "pll");
    bad.push({
      id: "mistake:undo",
      kind: "bad",
      ms: undoMs,
      confidence: "medium",
      unit: m.unit,
      title: m.top ? `Top layer turned and turned back in ${where}` : `Undo in ${where} (${a} … ${z})`,
      evidence: `${a}, then ${z} back ${sec(t[m.toMove] - t[m.fromMove])} s later.${more}`,
      phrase: `${sec(undoMs, 1)} s lost to an undone turn in ${where}`,
      replay: { fromMs: m.fromMs, toMs: m.toMs, fromMove: m.fromMove, toMove: m.toMove },
      drill: !u ? undefined : inLL ? drillForUnit(u, false) : u.group === "cross" ? { type: "trainer", trainer: "cross", stage: "cross" } : { type: "trainer", trainer: "f2l", stage: "f2l-1", redo: true },
    });
  }
  const aufs = f.mistakes.filter((x) => x.kind === "auf");
  const aufMs = aufs.reduce((a, x) => a + x.ms, 0);
  if (aufs.length && aufMs >= MIN_AUF_MS) {
    const m = [...aufs].sort((x, y) => y.ms - x.ms)[0];
    const u = unit(m.unit)!;
    const played = Array.from({ length: m.toMove - m.fromMove + 1 }, (_, k) => nameOf(m.fromMove + k)).join(" ");
    bad.push({
      id: "mistake:auf",
      kind: "bad",
      ms: aufMs,
      confidence: "high",
      unit: m.unit,
      title: `AUF fumble before ${unitLabel(u)}`,
      evidence: `${played} before the first real turn: ${sec(m.ms)} s.${aufs.length > 1 ? ` ${aufs.length} fumbles, ${sec(aufMs)} s in all.` : ""}`,
      phrase: `${sec(aufMs, 1)} s lost to an AUF fumble`,
      replay: { fromMs: m.fromMs, toMs: m.toMs, fromMove: m.fromMove, toMove: m.toMove },
      drill: u.group === "oll" || u.group === "pll" ? drillForUnit(u, true) : undefined,
    });
  }
  if (!haveBaseline) return { good, bad };

  // ── idle categories ──
  const idleItem = (c: IdleCategory): { lost: number; s: Stat } | null => {
    const s = b.idle[c];
    if (!s || s.n < MIN_SAMPLES || !idleSample(f, c)) return null;
    return { lost: idleValue(f, c) - s.median, s };
  };
  {
    const x = idleItem("f2l_between");
    const pairs = f.units.filter((u) => u.group === "f2l" && u.startMove !== null);
    if (x && passesBad(x.lost, x.s)) {
      const worst = [...pairs].sort((p, q) => q.lookMs - p.lookMs)[0];
      const span = spans.find((s) => s.move === worst.startMove);
      bad.push({
        id: "f2l_between",
        kind: "bad",
        ms: x.lost,
        confidence: "medium",
        unit: worst.id,
        title: "Pauses before F2L pairs",
        evidence: f.rotation
          ? `${sec(f.budget.idle.f2l_between)} s of waiting before pairs, rotations not counted; your usual is ${sec(x.s.median)} s.`
          : `${pairs.map((p) => sec(p.lookMs)).join(" + ")} s = ${sec(f.budget.idle.f2l_between)} s, your usual is ${sec(x.s.median)} s.`,
        phrase: `${sec(x.lost, 1)} s extra waiting before F2L pairs`,
        replay: span ? replayOfSpan(span) : undefined,
        drill: { type: "trainer", trainer: "f2l", stage: "f2l-1" },
      });
    } else if (x && passesGood(-x.lost, x.s)) {
      good.push({
        id: "f2l_between",
        kind: "good",
        ms: -x.lost,
        confidence: "high",
        title: "Smooth F2L transitions",
        evidence: `${sec(f.budget.idle.f2l_between)} s of waiting before pairs, your usual is ${sec(x.s.median)} s.`,
        phrase: "smooth F2L transitions",
      });
    }
  }
  {
    const x = idleItem("f2l_inside");
    if (x && passesBad(x.lost, x.s)) {
      const span = longest((s) => !s.first && !!s.unit?.startsWith("f2l"));
      const u = span ? unit(span.unit!) : undefined;
      bad.push({
        id: "f2l_inside",
        kind: "bad",
        ms: x.lost,
        confidence: "medium",
        unit: u?.id,
        title: "Pauses inside F2L pairs",
        evidence: `${span && u ? `Longest: ${sec(t[span.move] - span.fromMs)} s in ${unitLabel(u)}, before ${nameOf(span.move)}. ` : ""}${sec(f.budget.idle.f2l_inside)} s in all, your usual is ${sec(x.s.median)} s.`,
        phrase: `${sec(x.lost, 1)} s extra pauses inside F2L pairs`,
        replay: span ? replayOfSpan(span) : undefined,
        drill: { type: "trainer", trainer: "f2l", stage: u?.id ?? "f2l-1" },
      });
    }
  }
  {
    const x = idleItem("cross_pause");
    if (x && passesBad(x.lost, x.s)) {
      const span = longest((s) => s.unit === "cross");
      bad.push({
        id: "cross_pause",
        kind: "bad",
        ms: x.lost,
        confidence: "high",
        unit: "cross",
        title: "Stops in the cross",
        evidence: `${sec(f.budget.idle.cross_pause)} s of stops inside the cross, your usual is ${sec(x.s.median)} s.${span ? ` Longest: ${sec(t[span.move] - span.fromMs)} s at ${nameOf(span.move)}.` : ""}`,
        phrase: `${sec(x.lost, 1)} s extra stops in the cross`,
        replay: span ? replayOfSpan(span) : undefined,
        drill: { type: "trainer", trainer: "cross", stage: "cross" },
      });
    }
  }
  // ── regrips (gyroscope) ──
  {
    const s = b.idle.rotation;
    const total = f.budget.idle.rotation;
    if (f.rotation && total !== undefined && s && s.n >= MIN_SAMPLES && idleSample(f, "rotation")) {
      const lost = total - s.median;
      if (lost >= Math.max(MIN_ROTATION_MS, BAD_MADS * s.mad)) {
        const byUnit = new Map<string, RotationItem[]>();
        for (const r of f.rotation.list) byUnit.set(r.unit, [...(byUnit.get(r.unit) ?? []), r]);
        const msOf = (rs: readonly RotationItem[]) => rs.reduce((a, r) => a + r.ms, 0);
        const [worstId, worst] = [...byUnit].sort((x, y) => msOf(y[1]) - msOf(x[1]))[0];
        const w = unit(worstId);
        const where = w ? unitLabel(w) : worstId;
        const n = (k: number) => `${k} rotation${k === 1 ? "" : "s"}`;
        const how = cap(worst.map((r) => `${r.move} ${r.before ? "before its first turn" : "mid-pair"}`).join(", "));
        const last = worst[worst.length - 1];
        bad.push({
          id: "rotation",
          kind: "bad",
          ms: lost,
          confidence: "high",
          unit: worstId,
          title: `${cap(n(worst.length))} in ${where}, ${sec(msOf(worst))} s`,
          evidence: `${worstId === "cross" ? how.replace("mid-pair", "during it") : how}. ${cap(n(f.rotation.list.length))} in the cross and F2L, ${sec(total)} s between turns for turning the whole cube; your usual is ${sec(s.median)} s (n=${s.n}, solves with the gyroscope).`,
          phrase: `${sec(lost, 1)} s extra on cube rotations`,
          replay: rec && t[last.atMove] !== undefined ? { fromMs: worst[0].fromMs, toMs: t[last.atMove], fromMove: Math.max(0, worst[0].atMove - 1), toMove: last.atMove } : undefined,
          drill: worstId === "cross" ? { type: "trainer", trainer: "cross", stage: "cross" } : { type: "trainer", trainer: "f2l", stage: worstId },
        });
      }
    }
  }
  for (const id of ["oll", "pll"] as const) {
    const u = unit(id);
    if (!u || !usable(u)) continue;
    const key = isReal(u.case) ? `${u.case.kind}:${u.case.name}` : null;
    const own = key ? b.cases[key] : undefined;
    const kindStat = b.idle[`${id}_recog`];
    const useOwn = !!own && own.look.n >= MIN_CASE_SAMPLES;
    const s = useOwn ? own!.look : kindStat;
    if (!s || s.n < (useOwn ? MIN_CASE_SAMPLES : MIN_SAMPLES)) continue;
    const lost = u.lookMs - s.median;
    if (!passesBad(lost, s)) continue;
    const span = spans.find((x) => x.move === u.startMove);
    const seen = own?.look.n ?? 0;
    bad.push({
      id: `${id}_recog`,
      kind: "bad",
      ms: lost,
      confidence: useOwn && !caseUsual(s.n) ? "low" : "high",
      unit: id,
      title: `${caseOrGroup(u)}: slow to recognise`,
      evidence: useOwn
        ? `${sec(u.gapMs)} s before the first turn (${sec(u.lookMs)} s of it waiting); ${caseUsual(s.n) ? `your usual for this case is ${sec(s.median)} s` : `the last ${s.n} times you had this case it was about ${sec(s.median)} s`}.`
        : `${sec(u.gapMs)} s before the first turn (${sec(u.lookMs)} s of it waiting); your usual for ${groupWord(id)} is ${sec(s.median)} s. ${key ? (seen === 0 ? "First time you had this case." : `Seen ${seen === 1 ? "once" : `${seen} times`} before.`) : ""}`.trim(),
      phrase: `${sec(lost, 1)} s extra to recognise ${caseOrGroup(u)}`,
      replay: span ? replayOfSpan(span) : undefined,
      drill: drillForUnit(u, true),
    });
  }
  {
    const x = idleItem("ll_inside");
    if (x && passesBad(x.lost, x.s)) {
      const span = longest((s) => !s.first && (s.unit === "oll" || s.unit === "pll"));
      const u = span ? unit(span.unit!) : unit("pll");
      bad.push({
        id: "ll_inside",
        kind: "bad",
        ms: x.lost,
        confidence: "high",
        unit: u?.id,
        title: `Pauses inside ${u ? caseOrGroup(u) : "the last layer"}`,
        evidence: `${span ? `Longest: ${sec(t[span.move] - span.fromMs)} s before ${nameOf(span.move)}. ` : ""}${sec(f.budget.idle.ll_inside)} s in all, your usual is ${sec(x.s.median)} s.`,
        phrase: `${sec(x.lost, 1)} s extra pauses inside ${u ? caseOrGroup(u) : "the last layer"}`,
        replay: span ? replayOfSpan(span) : undefined,
        drill: u ? drillForUnit(u, false) : undefined,
      });
    }
  }
  // ── AUF turns (before OLL / PLL, the final AUF) ──
  for (const x of ["oll", "pll", "end"] as const) {
    const u = unit(x === "end" ? "pll" : x);
    const s = b.auf?.[x];
    if (!u || !u.auf || u.broken || u.startMove === null || !s || s.n < MIN_SAMPLES) continue;
    const end = x === "end";
    // a PLL skip's AUF: the wait is seeing the skip, not a slow AUF (review A3; the headline names the skip)
    if (end && skipAuf(u)) continue;
    const turns = end ? (u.auf.post?.turns ?? 0) : u.auf.turns;
    if (turns < 1) continue;
    const cost = end ? u.auf.post!.costMs : u.auf.costMs;
    if (!end && f.mistakes.some((m) => m.kind === "auf" && m.unit === u.id && m.ms >= MIN_AUF_MS)) continue;
    const lost = cost - s.median;
    if (lost < Math.max(MIN_AUF_MS, BAD_MADS * s.mad)) continue;
    const from = end ? u.endMove! - turns + 1 : u.startMove;
    const to = end ? u.endMove! : Math.min(u.startMove + turns, u.endMove!);
    const names = Array.from({ length: turns }, (_, k) => nameOf(from + k));
    const net = names.reduce((a, m) => a + (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1), 0) % 4;
    const needed = ["no turn", "U", "U2", "U'"][net];
    const what = isReal(u.case) ? titleOf(u.case) : groupWord(u.group);
    const span = end ? u.auf.post!.spanMs : u.auf.spanMs;
    bad.push({
      id: `auf:${x}`,
      kind: "bad",
      ms: lost,
      confidence: "high",
      unit: u.id,
      title: end ? `Final AUF ${sec(cost)} s` : `AUF before ${what} ${sec(cost)} s`,
      evidence: `${names.join(" ")} — ${turns} turn${turns > 1 ? "s" : ""} for ${needed}, ${sec(span)} s ${end ? "from the end of the algorithm to the last turn" : "from the first turn to the start of the algorithm"}. Your usual is ${sec(s.median)} s (n=${s.n}).`,
      phrase: end ? `${sec(lost, 1)} s extra on the final AUF` : `${sec(lost, 1)} s extra on the AUF before ${what}`,
      replay: rec ? { fromMs: lead(from), toMs: t[to] ?? 0, fromMove: from, toMove: to } : undefined,
      drill: !end && isReal(u.case) ? { type: "trainer", trainer: u.group as "oll" | "pll", stage: u.id, caseName: u.case.name } : undefined,
    });
  }
  // ── turning per group (bad) and stage totals (good) ──
  for (const g of Object.keys(b.groups)) {
    const now = groupOf(f, g);
    const base = b.groups[g];
    if (!now.ok || base.totalMs.n < MIN_SAMPLES) continue;
    const first = now.units.find((u) => u.startMove !== null) ?? now.units[0];
    const lostTurn = now.turnMs - base.turnMs.median;
    if (TURN_FLOOR_MS[g] !== undefined && lostTurn >= Math.max(BAD_MADS * base.turnMs.mad, TURN_FLOOR_MS[g])) {
      const extra = now.moves - base.moves.median;
      const many = extra >= (MOVES_NOTICE[g] ?? 3);
      const where = g === "cross" ? "the cross" : groupWord(g);
      const last = now.units.filter((u) => u.endMove !== null).at(-1);
      bad.push({
        id: `turn:${g}`,
        kind: "bad",
        ms: lostTurn,
        confidence: "medium",
        unit: first.id,
        title: many ? `${cap(groupWord(g))}: ${extra} more turns than usual` : `Slow turning in ${where}`,
        evidence: `${now.moves} turns in ${sec(now.turnMs)} s of turning; your usual is ${base.moves.median} turns in ${sec(base.turnMs.median)} s.`,
        phrase: many ? `${extra} extra turns in ${where}` : `${sec(lostTurn, 1)} s slower turning in ${where}`,
        replay:
          first.startMove !== null && last
            ? { fromMs: first.startMove > 0 ? t[first.startMove - 1] : 0, toMs: t[last.endMove!], fromMove: first.startMove, toMove: last.endMove! }
            : undefined,
        drill: drillForUnit(first, false),
      });
    }
    const single = now.units.length === 1 ? now.units[0] : null;
    const realCase = !!single && isReal(single.case) && (g === "oll" || g === "pll");
    const own = realCase ? b.cases[`${single!.case!.kind}:${single!.case!.name}`] : undefined;
    const useOwn = !!own && own.total.n >= MIN_CASE_SAMPLES;
    const ref = useOwn ? own!.total : base.totalMs;
    const gained = ref.median - now.totalMs;
    if (gained >= Math.max(GOOD_MADS * ref.mad, STAGE_FLOOR_MS[g] ?? DEFAULT_FLOOR_MS)) {
      const label = realCase ? titleOf(single!.case!) : cap(groupWord(g));
      const best = base.totalMs.n >= PROVISIONAL_BELOW && base.bestTotalMs !== null && now.totalMs < base.bestTotalMs;
      good.push({
        id: `stage:${g}`,
        kind: "good",
        ms: gained,
        confidence: useOwn && !caseUsual(ref.n) ? "low" : "high",
        unit: first.id,
        title: `${label} ${sec(now.totalMs)} s`,
        evidence: `${sec(gained)} s faster than ${useOwn && !caseUsual(ref.n) ? `the last ${ref.n} times you had this case (about ${sec(ref.median)} s)` : `your usual ${sec(ref.median)} s${useOwn ? " for this case" : ""}`}.${best ? ` Your best ${groupWord(g)} in the last ${base.totalMs.n} solves.` : ""}`,
        phrase: `fast ${groupWord(g)}`,
        ...(best ? { best: true as const } : {}),
      });
    }
  }
  // ── an xcross: against your usual cross + the pair(s) it took along — never on its own, so only when faster (review A2) ──
  {
    const cross = unit("cross");
    const pairs = f.units.filter((u) => u.xcross && u.group === "f2l");
    const stats = [cross, ...pairs].map((u) => (u ? b.units[u.id]?.totalMs : undefined));
    if (cross?.xcross && pairs.length && stats.every((s) => s && s.n >= MIN_SAMPLES)) {
      const usual = stats.reduce((a, s) => a + s!.median, 0);
      const mad = stats.reduce((a, s) => a + s!.mad, 0);
      const gained = usual - cross.totalMs;
      if (gained >= Math.max(GOOD_MADS * mad, STAGE_FLOOR_MS.f2l ?? DEFAULT_FLOOR_MS)) {
        const label = `${"X".repeat(pairs.length)}Cross`;
        good.push({
          id: "stage:xcross",
          kind: "good",
          ms: gained,
          confidence: "high",
          unit: "cross",
          title: `${label} ${sec(cross.totalMs)} s`,
          evidence: `The cross and ${pairs.length === 1 ? "the first pair" : `the first ${pairs.length} pairs`} in ${cross.moves} turns, ${sec(gained)} s faster than your usual cross + ${pairs.length === 1 ? "pair" : `${pairs.length} pairs`} (${sec(usual)} s).`,
          phrase: `fast ${label}`,
        });
      }
    }
  }
  // ── a slow stage the items above do not explain (and a slow OLL / PLL: the stage is the row, its look the evidence) ──
  for (const tone of stageTones(f, b)) {
    if (tone.tone !== "slow" || tone.deltaMs === null) continue;
    const g = tone.group;
    const inGroup = bad.filter((x) => x.unit && unit(x.unit)?.group === g);
    const recog = bad.find((x) => x.id === `${g}_recog`);
    const explained = inGroup.reduce((a, x) => a + x.ms, 0);
    if (!recog && explained >= STAGE_EXPLAINED_SHARE * tone.deltaMs) continue;
    if (recog && inGroup.some((x) => x !== recog && x.ms >= recog.ms)) continue; // something else leads the stage
    if (recog) bad.splice(bad.indexOf(recog), 1);
    const now = groupOf(f, g);
    const us = now.units.filter((u) => u.startMove !== null);
    const first = us[0];
    const last = us[us.length - 1];
    if (!first) continue;
    const single = now.units.length === 1 ? now.units[0] : null;
    const known = single && isReal(single.case) && (g === "oll" || g === "pll") ? single.case : null;
    const label = known ? titleOf(known) : cap(groupWord(g));
    // An OLL / PLL is only slow against the same case: against all of them a long algorithm looks like a slow one.
    const ownCase = known ? b.cases[`${known.kind}:${known.name}`]?.total : undefined;
    if (known) {
      const over = ownCase && ownCase.n >= MIN_CASE_SAMPLES ? now.totalMs - ownCase.median : -Infinity;
      if (over < Math.max(BAD_MADS * (ownCase?.mad ?? 0), STAGE_FLOOR_MS[g] ?? DEFAULT_FLOOR_MS)) {
        if (recog) bad.push(recog); // the wait before it still stands
        continue;
      }
      tone.deltaMs = over;
    }
    const usual = ownCase?.median ?? b.groups[g].totalMs.median;
    const thin = !!ownCase && !caseUsual(ownCase.n);
    const reference = thin ? `the last ${ownCase!.n} times you had this case it took about ${sec(usual)} s` : `your usual is ${sec(usual)} s`;
    const waits = now.lookMs + now.aufMs + now.pauseMs;
    const mistakeMs = now.units.reduce((a, u) => a + u.mistakeMs, 0);
    const recogStat = single && recog ? (b.cases[`${single.case?.kind}:${single.case?.name}`]?.look.n ?? 0) >= MIN_CASE_SAMPLES ? b.cases[`${single.case!.kind}:${single.case!.name}`].look : b.idle[`${g}_recog`] : null;
    const evidence = recog && single
      ? `${sec(single.gapMs)} s of it before the first turn (${sec(single.lookMs)} s waiting, ${thin ? "before" : "your usual"} ${sec(recogStat?.median ?? 0)} s); ${now.moves} turns in ${sec(now.turnMs)} s of turning. ${reference[0].toUpperCase()}${reference.slice(1)}.`
      : `${now.moves} turns in ${sec(now.turnMs)} s of turning, ${sec(waits)} s of pauses${mistakeMs > 0 ? `, ${sec(mistakeMs)} s of mistakes` : ""}; ${reference}.`;
    const where = g === "cross" ? "the cross" : label;
    bad.push({
      id: `stage:${g}`,
      kind: "bad",
      ms: tone.deltaMs,
      confidence: thin ? "low" : "medium",
      unit: first.id,
      title: `${label} ${sec(tone.totalMs)} s`,
      evidence,
      phrase: `${sec(tone.deltaMs, 1)} s extra in ${where}`,
      replay: rec ? { fromMs: first.startMove! > 0 ? t[first.startMove! - 1] : 0, toMs: t[last.endMove!], fromMove: first.startMove!, toMove: last.endMove! } : undefined,
      drill:
        g === "cross"
          ? { type: "trainer", trainer: "cross", stage: "cross" }
          : g === "f2l"
            ? { type: "trainer", trainer: "f2l", stage: "f2l-1" }
            : single && isReal(single.case)
              ? { type: "trainer", trainer: g as "oll" | "pll", stage: single.id, caseName: single.case.name }
              : undefined,
    });
  }
  // one good item per group: the larger one
  const f2lGood = good.filter((x) => x.id === "stage:f2l" || x.id === "f2l_between");
  if (f2lGood.length === 2) good.splice(good.indexOf(f2lGood[0].ms >= f2lGood[1].ms ? f2lGood[1] : f2lGood[0]), 1);
  return { good, bad };
}

/** The (at most two) groups that moved the solve most in one direction (sign −1: faster), for a "normal" verdict; at least 0.1 s each. */
export function contributors(f: SolveFacts, b: Baselines, sign: -1 | 1): { group: string; deltaMs: number }[] {
  return stageTones(f, b)
    .filter((x): x is typeof x & { deltaMs: number } => x.deltaMs !== null && x.deltaMs * sign >= 100)
    .sort((x, y) => y.deltaMs * sign - x.deltaMs * sign)
    .slice(0, 2)
    .map((x) => ({ group: x.group, deltaMs: x.deltaMs }));
}

const rankBad = (xs: Candidate[]) =>
  [...xs].sort((a, b) => Number(b.id.startsWith("mistake:broken")) - Number(a.id.startsWith("mistake:broken")) || b.ms - a.ms || a.id.localeCompare(b.id));
const rankGood = (xs: Candidate[]) => [...xs].sort((a, b) => b.ms - a.ms || a.id.localeCompare(b.id));

export interface VerdictContext {
  /** The record, for move names and replay ranges; null leaves those empty. */
  rec: Rec | null;
  facts: SolveFacts;
  /** Facts of the solves that count for the baseline (any population, any order); those that ended at or after this one are ignored. */
  earlier: readonly SolveFacts[];
  /** Move names for the texts (default: the raw move). */
  nameOf?: (rawIndex: number) => string;
  /** The baselines, if the caller already built them from the same `earlier` (saves the work). */
  baselines?: Baselines;
}

/** The verdict on a solve, judged against the solves that ended before it. */
export function buildVerdict(ctx: VerdictContext): Verdict {
  return judgeSolve(ctx).verdict;
}

/** A solve for the cross: its time is compared with nothing, and the words that do so go. */
export const practiceVerdict = (v: Verdict): Verdict => ({
  ...v,
  deltaMs: null,
  subline: null,
  ...(v.state === "normal" ? { headline: "Practice for the cross. Nothing else stood out." } : {}),
});

/** Items the verdict leaves out: those cut by the caps, and the Session focus item in full (the analysis lists them). */
export interface VerdictRest {
  good: VerdictItem[];
  bad: VerdictItem[];
  focus: VerdictItem | null;
}

/** The verdict, and the items it leaves out. */
export function judgeSolve({ rec, facts, earlier, nameOf, baselines }: VerdictContext): { verdict: Verdict; rest: VerdictRest } {
  const before = earlier.filter((e) => e.endedAt < facts.endedAt);
  const b = baselines ?? buildBaselines(facts.population, before, { rotations: !!facts.rotation });
  const { good: g0, bad: b0 } = candidates(rec, facts, b, nameOf);
  const haveBaseline = b.n >= MIN_SAMPLES;
  const deltaMs = haveBaseline ? facts.timeMs - b.total.median : null;
  const subline = haveBaseline ? `${signed(deltaMs!)} vs your usual ${sec(b.total.median)}${b.n < PROVISIONAL_BELOW ? ` · early estimate (${b.n} solves)` : ""}` : null;

  if (facts.isDNF)
    return {
      verdict: { state: "dnf", headline: "DNF — not counted in your averages.", subline: null, deltaMs: null, provisional: false, good: [], bad: [], moreGood: 0, moreBad: 0, focus: null },
      rest: { good: [], bad: [], focus: null },
    };

  // streaks: the same population, back through the sitting
  const chain = before.filter((e) => e.population === facts.population && !e.isDNF).sort((x, y) => y.endedAt - x.endedAt);
  const lookBack = new Map<string, Set<string>>();
  const badIdsOf = (e: SolveFacts): Set<string> => {
    let ids = lookBack.get(e.id);
    if (!ids) {
      const eb = buildBaselines(e.population, before.filter((x) => x.endedAt < e.endedAt), { rotations: !!e.rotation });
      ids = new Set(candidates(null, e, eb).bad.map((x) => x.id));
      lookBack.set(e.id, ids);
    }
    return ids;
  };
  const streakOf = (id: string): number => {
    let streak = 1;
    let last = facts.endedAt;
    for (const e of chain.slice(0, STREAK_LOOKBACK)) {
      if (last - e.endedAt > SITTING_GAP_MS) break;
      if (!badIdsOf(e).has(id)) break;
      streak++;
      last = e.endedAt;
    }
    return streak;
  };
  const bad: VerdictItem[] = rankBad(b0).map((x) => {
    const streak = streakOf(x.id);
    const show = x.id.startsWith("mistake:broken") || streak === 1 ? ("row" as const) : streak > FOCUS_AFTER ? ("focus" as const) : ("repeat" as const);
    return { ...x, streak, show };
  });
  const good: VerdictItem[] = rankGood(g0).map((x) => ({ ...x, streak: 1, show: "row" as const }));

  const focusItem = bad.filter((x) => x.show === "focus").sort((x, y) => y.streak - x.streak || y.ms - x.ms)[0];
  const focus = focusItem ? { id: focusItem.id, title: focusItem.title, streak: focusItem.streak, ms: focusItem.ms, drill: focusItem.drill } : null;
  const listed = bad.filter((x) => x.show !== "focus");
  const isPB = haveBaseline && b.bestTimeMs !== null && facts.timeMs < b.bestTimeMs;
  const badShown = listed.slice(0, isPB ? 1 : 3);
  const goodShown = good.slice(0, 2);
  const lead = badShown[0];
  const leadPhrase = lead ? (lead.show === "repeat" ? `${lead.phrase} again` : lead.phrase) : "";
  const skip = skipOf(facts);
  const withSkip = skip ? `, with ${skip}` : "";
  const tones = haveBaseline ? stageTones(facts, b) : [];
  const broken = badShown.find((x) => x.id.startsWith("mistake:broken"));

  const goodsPhrase = (() => {
    const order = ["cross", "f2l", "oll", "pll"];
    const at = (x: VerdictItem) => {
      const i = order.indexOf(x.id === "f2l_between" ? "f2l" : x.id === "stage:xcross" ? "cross" : x.id.replace("stage:", ""));
      return i < 0 ? order.length : i;
    };
    const ps = [...goodShown].sort((x, y) => at(x) - at(y)).map((x) => x.phrase);
    if (!ps.length) return "";
    if (ps.length === 1) return cap(ps[0]);
    return cap(ps[0].startsWith("fast ") && ps[1].startsWith("fast ") ? `${ps[0]} and ${ps[1].slice(5)}` : `${ps[0]} and ${ps[1]}`);
  })();

  let state: Verdict["state"];
  let headline: string;
  if (broken) {
    state = "broken";
    headline = haveBaseline ? `${broken.phrase} — on pace for about ${sec(facts.timeMs - broken.ms, 1)} s until then.` : `${broken.phrase}: ${sec(broken.ms, 1)} s lost.`;
  } else if (!haveBaseline) {
    state = "no-baseline";
    headline = `Verdicts start after ${MIN_SAMPLES} solves — ${MIN_SAMPLES - b.n} to go.`;
  } else if (isPB) {
    state = "pb";
    const top = goodShown[0];
    const was = `New best — ${sec(facts.timeMs)} (was ${sec(b.bestTimeMs!)})${withSkip}.`;
    headline = !top
      ? `${was} ${sec(-deltaMs!, 1)} s under your usual.`
      : top.id === "f2l_between"
        ? `${was} Only ${sec(facts.budget.idle.f2l_between)} s waiting before pairs — ${sec(top.ms, 1)} s under your usual.`
        : `${was} ${top.title.replace(/ (\d+\.\d\d) s$/, " in $1 s")} — ${sec(top.ms, 1)} s under your usual.`;
  } else if (goodShown.length && lead) {
    state = "mixed";
    headline = `${goodsPhrase}${withSkip} — but ${leadPhrase}.`;
  } else if (lead) {
    state = "bad";
    // a clearly faster solve still says so (UX S5)
    headline = -deltaMs! >= Math.max(GOOD_MADS * b.total.mad, MIN_LOSS_MS) ? `${sec(deltaMs!, 1)} s under your usual${withSkip} — but ${leadPhrase}.` : `${cap(leadPhrase)}${withSkip}.`;
  } else if (goodShown.length) {
    state = "good";
    const anySlow = tones.some((x) => x.tone === "slow");
    headline = focus
      ? `${goodsPhrase}${withSkip} — focus topic still costs ${sec(focus.ms, 1)} s.`
      : anySlow || deltaMs! > 0
        ? `${goodsPhrase}${withSkip}.`
        : `${goodsPhrase}${withSkip} — nothing held you back.`;
  } else {
    state = "normal";
    const d = deltaMs!;
    const faster = -d >= Math.max(GOOD_MADS * b.total.mad, MIN_LOSS_MS);
    const slower = d >= Math.max(BAD_MADS * b.total.mad, MIN_LOSS_MS);
    const named = faster || slower ? contributors(facts, b, faster ? -1 : 1) : [];
    const mostly = named.length ? ` — mostly ${named.map((x) => `${groupWord(x.group)} (${signed(x.deltaMs, 1)})`).join(" and ")}` : "";
    headline = faster
      ? `${sec(d, 1)} s under your usual${withSkip}${mostly || " — a little faster everywhere"}.`
      : slower
        ? `${sec(d, 1)} s over your usual${withSkip}${mostly || " — a little slower everywhere, no single cause"}.`
        : `A normal solve${withSkip} — every stage within your usual range.`;
  }
  return {
    verdict: {
      state,
      headline,
      subline,
      deltaMs,
      provisional: haveBaseline && b.n < PROVISIONAL_BELOW,
      good: goodShown,
      bad: badShown,
      moreGood: good.length - goodShown.length,
      moreBad: listed.length - badShown.length,
      focus,
    },
    rest: { good: good.slice(goodShown.length), bad: listed.slice(badShown.length), focus: focusItem ?? null },
  };
}
