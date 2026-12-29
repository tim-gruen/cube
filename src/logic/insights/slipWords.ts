/**
 * Where an algorithm was left (AlgSlip) in words: which turns were made and
 * which are right. A number alone ("turn 4") has to be counted out; the turns
 * before it are what the hands know, so the place is said by them.
 *
 * Pure.
 */

import { tokensOf } from "../algDrill/turns";
import type { AlgSlip } from "./types";

type Turned = Pick<AlgSlip, "right" | "made" | "leftOut" | "back">;

/** More turns than this before the place are not read, only counted. */
const MOST_BEFORE = 7;
const KEPT_BEFORE = 4;

/** "after r U r'"; "" at the first turn. */
export function placeWords(s: Pick<AlgSlip, "alg" | "token">): string {
  const before = tokensOf(s.alg).slice(0, s.token);
  if (!before.length) return "";
  return `after ${before.length > MOST_BEFORE ? `… ${before.slice(-KEPT_BEFORE).join(" ")}` : before.join(" ")}`;
}

/** What was done there, from "you" on; `where`: put in behind the turns it is about. "you turned U R U' R'. It is R U R' U'" */
export function slipWords(s: Turned, where = ""): string {
  const at = where && ` ${where}`;
  if (s.leftOut) return `you left out the ${s.right}${at}`;
  if (s.back) return `you turned the ${s.made}${at} and took it back`;
  return `you turned ${s.made}${at}. It is ${s.right}`;
}
