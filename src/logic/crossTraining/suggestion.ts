/**
 * One better way to look at after an attempt: the shortest solution that
 * starts like yours, so it shows where the ways part.
 *
 * (Wave 2: services/crossCoach picks the one that is easiest to turn and says
 * why. TrainerSummary takes that as `coached`, in this one's place.)
 */

export interface Suggestion {
  tokens: string[];
  alg: string;
  /** Your first moves it shares. */
  shared: number;
}

const split = (alg: string) => alg.trim().split(/\s+/).filter(Boolean);

export function suggest(yours: readonly string[], optimal: readonly string[]): Suggestion | null {
  let best: Suggestion | null = null;
  for (const alg of optimal) {
    const tokens = split(alg);
    let shared = 0;
    // Half turns the other way round are the same move.
    while (shared < tokens.length && tokens[shared] === yours[shared]?.replace("2'", "2")) shared++;
    if (tokens.length && (!best || shared > best.shared)) best = { tokens, alg, shared };
  }
  return best;
}
