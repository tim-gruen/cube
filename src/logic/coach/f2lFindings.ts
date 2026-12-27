/**
 * The F2L patterns (logic/f2lPatterns) as findings of the coach. Both read the
 * same solves, so what they say about F2L must be one thing with one name and
 * one number. Who owns which question:
 *
 *   which slot, which pair, a hidden or stuck piece, after what,
 *   which pair is taken first,
 *   at which beat it breaks down, which case, turns an F2L needs   the patterns
 *     (they know how the cube was held, and what a good solution takes)
 *   the wait after the cross, turning the whole cube, mistakes     the coach
 *     (it has them in seconds; a pattern about the same joins its evidence)
 *   how much the waits before the pairs add up to                  the coach,
 *     as long as no pattern says where they are
 *   stops inside the pairs: how much                               the coach
 *     … and where in the pair, in which cases                      the patterns
 *
 * A pattern costs turns an F2L (a wait: the turns it had room for); here that
 * is turned into ms a solve with the solver's own time for a turn, so that it
 * ranks against everything else and can be the day's weakness.
 *
 * Pure.
 */

import { type Report, type Statement, costOf } from "../f2lPatterns/patterns";
import { efficiencyText, haltText, statementText, weakText } from "../f2lPatterns/words";
import { skillOf } from "../practice/howTo";
import type { Finding } from "./findings";
import { currentRows } from "./goal";
import { mean } from "./stats";
import type { CoachRow, PartId } from "./types";

/** As findings.ts has them: a habit, a case. */
const MIN_MS = 100;
const MIN_CASE_MS = 15;
/** One case or stuck pieces stand for "too many turns" only from this share of it on; under it they are an example. */
export const MAIN_SHARE = 0.4;

const turnMs = (rows: readonly CoachRow[]) => {
  const good = rows.filter((r) => r.pairs.length === 4 && r.pairs.every((p) => p.ok));
  return good.length ? mean(good.map((r) => r.parts.f2l_turn / Math.max(1, r.pairs.reduce((a, p) => a + p.moves, 0)))) : 0;
};

/** As findings.ts says it: from the solves the page's averages are made of. */
const insideMs = (rows: readonly CoachRow[]) => mean(currentRows(rows).map((r) => r.pairs.reduce((a, p) => a + p.pause, 0)));

/** `found`: what the coach's own questions gave. Dearest first, like them. */
export function withF2l(found: readonly Finding[], report: Report | null, rows: readonly CoachRow[]): Finding[] {
  if (!report?.enough) return once(found);
  const perTurn = turnMs(rows);
  let out = [...found];
  const isOf = (f: Finding, ids: readonly string[]) => ids.some((id) => f.id.startsWith(id));
  const find = (id: string) => out.find((f) => f.id === id);
  const drop = (...ids: string[]) => {
    const gone = out.filter((f) => isOf(f, ids));
    out = out.filter((f) => !gone.includes(f));
    return gone;
  };
  const join = (id: string, line: string) => (out = out.map((f) => (f.id === id ? { ...f, evidence: [...f.evidence, line] } : f)));
  const say = (id: string, s: Statement, part: PartId, x: { n: number; of: string; p: number }, more: Partial<Finding> = {}) => {
    const { line, how, counts } = statementText(s);
    out.push({ id, part, title: line, how, effectMs: costOf(s) * perTurn, sure: x.p < 0.001 ? "clear" : "likely", evidence: [counts], skill: skillOf(how), ...x, ...more });
  };

  // how many turns F2L takes: against good solutions of the solver's own pairs, not against what is typical
  const e = report.efficiency.solve;
  const moves = find("f2l-moves");
  if (e && moves) {
    drop("f2l-moves");
    const over = (e.used - e.good) * perTurn;
    if (over >= MIN_MS) out.push({ ...moves, title: efficiencyText(e), effectMs: over, evidence: [`That is your average from ${e.f2ls} solves. A good solution is the usual algorithm for each case.`], thumb: undefined });
  }

  // stops inside the pairs: where they are decides what to practise
  const h = report.halts;
  const inside = find("inside");
  if (h?.where === "cases" && h.casesMs >= MIN_MS) {
    const { counts, ...text } = haltText(h, 0);
    const twins = drop("inside", "cases:f2l");
    out.push({ id: "inside:cases", part: "f2l_wait", ...text, effectMs: h.casesMs, n: h.n, of: "pairs", p: h.p, sure: h.p < 0.001 ? "clear" : "likely", evidence: [counts, ...twins.map((f) => f.title)], skill: skillOf(text.how) });
  } else if (h && inside) {
    const { counts, ...text } = haltText(h, insideMs(rows));
    out = out.map((f) => (f === inside ? { ...f, ...text, skill: skillOf(text.how), evidence: [counts, ...f.evidence] } : f));
  }

  const order: Record<Statement["type"], number> = { habit: 0, pace: 1, waste: 2, stuck: 3, choice: 3, case: 4 };
  for (const s of [...report.statements].sort((a, b) => order[a.type] - order[b.type])) {
    const ms = costOf(s) * perTurn;
    const { line, counts } = statementText(s);
    if (s.type === "habit") {
      const h = s.habit;
      const x = { n: h.n + h.restN, of: "pairs", p: h.p };
      // the coach has the same in seconds
      const same = h.kind === "turned" ? "rotations" : h.kind === "order" && h.order === 1 ? "first-pair" : null;
      if (same && find(same)) {
        join(same, counts);
        drop("part:f2l_wait");
        continue;
      }
      // "the back slots take 0.4 s longer" and "pairs at the back come late" are one weakness
      const twins = h.kind === "slot" || h.kind === "back" ? drop("slots:", "pair-") : h.kind === "order" ? drop(`pair-${h.order}`) : [];
      const effectMs = Math.max(ms, ...twins.map((f) => f.effectMs));
      if (effectMs < MIN_MS) continue;
      drop("part:f2l_wait");
      say(same ?? ["late", h.kind, h.slot ?? h.order ?? ""].join(":"), s, "f2l_wait", x, { effectMs, evidence: [counts, ...twins.map((f) => f.title)] });
    } else if (s.type === "pace") {
      // where the pauses begin; what they cost is what the coach measured in the solves
      const all = drop("part:f2l_wait")[0];
      if (all) say("late:pace", s, "f2l_wait", { n: s.pace.below.n + s.pace.above.n, of: "pairs", p: s.pace.p }, { effectMs: all.effectMs, evidence: [counts, all.title] });
    } else if (s.type === "waste") {
      if (find("mistakes")) join("mistakes", line);
      else if (ms >= MIN_MS) say("turns:waste", s, "mistakes", { n: s.waste.f2ls, of: "F2Ls", p: s.waste.p });
    } else if (s.type === "choice") {
      // the order of the pairs: no part of what good solutions of the same pairs, in the same order, take
      if (ms >= MIN_MS) say("choice", s, "f2l_turn", { n: s.choice.n, of: "pairs", p: s.choice.p });
    } else {
      if (s.type === "case" && (s.weak.why === "late" || s.weak.why === "wasted")) {
        // its way is a good one: this is about one wait, or one mistake, and says nothing of how many turns F2L takes
        if (ms >= MIN_CASE_MS) say(`case-${s.weak.why}:${s.weak.caseId}`, s, s.weak.why === "late" ? "f2l_wait" : "mistakes", { n: s.weak.n, of: "times seen", p: s.weak.p ?? 0 });
        continue;
      }
      const all = find("f2l-moves");
      const isCase = s.type === "case";
      if (isCase && find("cases:f2l")?.cases?.some((c) => report.weak.some((w) => w.caseId === c.name))) drop("cases:f2l");
      if (all && ms < all.effectMs * MAIN_SHARE) {
        join("f2l-moves", line);
        continue;
      }
      if (ms < (isCase ? MIN_CASE_MS : MIN_MS)) continue;
      drop("f2l-moves");
      if (s.type === "stuck") say("turns:stuck", s, "f2l_turn", { n: s.stuck.n, of: "pairs", p: s.stuck.p });
      else if (s.type === "case")
        say("turns:case", s, "f2l_turn", { n: s.weak.n, of: "times seen", p: s.weak.p ?? 0 }, { evidence: [counts, ...report.weak.filter((w) => w !== s.weak && (w.why === "long" || w.why === "many")).slice(0, 2).map(weakText)] });
    }
  }
  return once(out.sort((a, b) => b.effectMs - a.effectMs));
}

/** These name the part that costs most in bad or slow solves, whatever it is: a finding about that part itself says more. */
const GENERAL = ["disasters", "fast-or-slow"];
/** Two sentences answered by the same practice are one weakness: the dearer is said, the other is what it is based on. */
function once(found: readonly Finding[]): Finding[] {
  const by = new Map<string, Finding>();
  const general = (f: Finding) => GENERAL.includes(f.id);
  for (const f of [...found].sort((a, b) => Number(general(a)) - Number(general(b)))) {
    const key = f.how ? JSON.stringify(f.how) : f.id;
    const first = by.get(key);
    by.set(key, first ? { ...first, evidence: [...first.evidence, f.title] } : f);
  }
  return [...by.values()].sort((a, b) => b.effectMs - a.effectMs);
}
