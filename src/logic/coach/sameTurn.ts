/**
 * An OLL or PLL that goes wrong at the same turn again and again: that turn is
 * remembered wrongly. It needs no speed and no hundred solves to show, and it
 * does not go away by solving: the same wrong turns are practised each time.
 *
 * Told only when it was so MIN_TIMES times, in at least half of the last LAST
 * times the case came up, and in one of the newest two: a turn learned since is
 * no advice. Three equal slips out of six are no matter of luck with some ten
 * turns to go wrong at, so no question of chance is asked; the limits are rules
 * of thumb. What it costs a solve is little, since each case is rare: it is
 * worth telling because it is so cheap to put right.
 *
 * Pure.
 */

import type { AlgSlip } from "../insights/types";
import { placeWords, slipWords } from "../insights/slipWords";
import { caseText, skillOf } from "../practice/howTo";
import { caseInfo } from "./cases";
import type { Finding } from "./findings";
import type { CoachRow } from "./types";

export const MIN_TIMES = 3;
export const LAST = 10;
const SHARE = 0.5;
/** In one of so many of the newest. */
const STILL = 2;

export interface SameTurn {
  kind: "oll" | "pll";
  name: string;
  /** The newest of them, with the turns made most often there. */
  slip: AlgSlip;
  /** The turns made were the same more often than not. */
  alike: boolean;
  times: number;
  /** Times the case was seen, at most LAST. */
  of: number;
  /** Lost by it each time it happens, and spread over all solves. */
  eachMs: number;
  costMs: number;
  /** The newest solve it happened in. */
  lastAt: number;
}

const place = (s: AlgSlip) => `${s.alg}|${s.token}`;

/** `rows`: newest first. */
export function sameTurns(rows: readonly CoachRow[]): SameTurn[] {
  const seen = new Map<string, CoachRow[]>();
  for (const r of rows)
    for (const kind of ["oll", "pll"] as const) {
      const name = r[kind].case;
      if (!name) continue;
      const key = `${kind}:${name}`;
      const list = seen.get(key);
      if (!list) seen.set(key, [r]);
      else if (list.length < LAST) list.push(r);
    }
  const out: SameTurn[] = [];
  for (const [key, list] of seen) {
    const kind = key.slice(0, 3) as "oll" | "pll";
    const name = key.slice(4);
    const places = new Map<string, { slips: AlgSlip[]; ms: number; newest: number }>();
    list.forEach((r, i) => {
      const here = new Set<string>(); // twice in one solve is once
      for (const s of r.slips) {
        if (s.stage !== kind || s.case !== name || !s.at) continue;
        const k = place(s.at);
        const p = places.get(k) ?? { slips: [], ms: 0, newest: i };
        p.ms += s.ms;
        if (!here.has(k)) p.slips.push(s.at);
        here.add(k);
        places.set(k, p);
      }
    });
    const worst = [...places.values()].sort((a, b) => b.slips.length - a.slips.length)[0];
    if (!worst || worst.slips.length < MIN_TIMES || worst.slips.length < list.length * SHARE || worst.newest >= STILL) continue;
    const made = new Map<string, AlgSlip[]>();
    for (const s of worst.slips) made.set(slipWords(s), [...(made.get(slipWords(s)) ?? []), s]);
    const most = [...made.values()].sort((a, b) => b.length - a.length)[0];
    const times = worst.slips.length;
    const eachMs = worst.ms / times;
    out.push({ kind, name, slip: most[0], alike: most.length * 2 > times, times, of: list.length, eachMs, costMs: (worst.ms / list.length) * (caseInfo(kind, name)?.chance ?? 0), lastAt: list[worst.newest].at });
  }
  return out.sort((a, b) => b.costMs - a.costMs);
}

const up = (s: string) => s[0].toUpperCase() + s.slice(1);

export function sameTurnFindings(rows: readonly CoachRow[]): Finding[] {
  return sameTurns(rows).map((x): Finding => {
    const how = { id: "alg-wrong" as const, kind: x.kind, name: x.name };
    const where = placeWords(x.slip);
    const what = x.alike ? slipWords(x.slip, where) : `it broke at the ${x.slip.right.split(" ")[0]}${where && ` ${where}`}`;
    return {
      id: `same-turn:${x.kind}:${x.name}`,
      part: "mistakes",
      title: `${up(caseText(x.kind, x.name))} goes wrong at the same place: ${x.times === x.of ? `all ${x.of} times` : `${x.times} of the last ${x.of} times`} ${what}.`,
      how,
      effectMs: x.costMs,
      n: x.of,
      of: "times seen",
      p: 0,
      sure: "clear",
      evidence: [`Your algorithm is ${x.slip.alg}.`, `Each time it cost you about ${(x.eachMs / 1000).toFixed(1)} s.`],
      skill: skillOf(how),
      lastAt: x.lastAt,
    };
  });
}
