/**
 * What a measurement of the cube's connection says (services/turnProbe
 * collects it): how long a turn takes to get on the screen, and which part of
 * that is the cube and the radio, and which the app. Written for one question:
 * "the first turn of the scramble comes late".
 *
 * Two clocks are involved. From the message's arrival on everything is timed by
 * the page. Before that there is only the cube's own clock, whose zero is
 * unknown: the fastest message seen counts as 0, so "later than the fastest" is
 * all that can be said. A cube that needs a moment to notice a turn stamps it
 * after that moment, and neither clock shows it.
 */

/** One turn, times in ms. */
export interface TurnSample {
  /** The message reached the page. */
  arrived: number;
  /** The cube's own time for the turn; null: it sends none, or sent the turn again. */
  cube: number | null;
  /** The page had taken it in. */
  handled: number | null;
  /** The frame showing it was drawn. */
  painted: number | null;
  /** Sent again after it was lost. */
  again: boolean;
}

export interface Measurement {
  turns: TurnSample[];
  /** Gyro messages. */
  gyro: number;
  /** The cube's own report differed from the turns received. */
  corrected: number;
  /** Turns taken from the cube's report because they never came. */
  filledIn: number;
  disconnects: number;
  /** ms the page was busy at a stretch, each over 50. */
  busy: number[];
  /** ms from one frame to the next, the usual. */
  frame: number | null;
  forMs: number;
}

/** The hands were still for this long before a turn: the first of a new scramble. */
export const PAUSE_MS = 2000;
/** Two messages this close together were kept back and came in one go, if the turns were not. */
const TOGETHER_MS = 3;
const TURNS_APART_MS = 30;

export interface Spread {
  n: number;
  median: number;
  /** Nine in ten are no slower. Not the worst one: the last turn of a scramble has nothing left to change and waits for the next. */
  most: number;
}

export function spread(values: readonly number[]): Spread | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return { n: s.length, median: s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2, most: s[Math.ceil(s.length * 0.9) - 1] };
}

/** ms the cube's clock gains per ms of the page's (0.001: 0.1 % fast); null: too short to say. */
export function clockDrift(turns: readonly TurnSample[]): number | null {
  // The quickest message of every 10 seconds, and a line through those.
  const best = new Map<number, { x: number; y: number }>();
  for (const t of turns) {
    if (t.cube === null) continue;
    const y = t.cube - t.arrived;
    const k = Math.floor(t.arrived / 10_000);
    const b = best.get(k);
    if (!b || y > b.y) best.set(k, { x: t.arrived, y });
  }
  const p = [...best.values()];
  if (p.length < 3 || p[p.length - 1].x - p[0].x < 30_000) return null;
  const mx = p.reduce((a, b) => a + b.x, 0) / p.length;
  const my = p.reduce((a, b) => a + b.y, 0) / p.length;
  return p.reduce((a, b) => a + (b.x - mx) * (b.y - my), 0) / p.reduce((a, b) => a + (b.x - mx) ** 2, 0);
}

export interface TurnReport {
  turns: number;
  first: { shown: Spread | null; air: Spread | null };
  later: { shown: Spread | null; air: Spread | null };
  handled: Spread | null;
  drift: number | null;
  /** Turns that were kept back and came together with the next. */
  together: number;
  again: number;
}

export function turnReport(m: Measurement): TurnReport {
  const drift = clockDrift(m.turns);
  const way = (t: TurnSample) => (t.cube === null ? null : t.arrived - t.cube + (drift ?? 0) * t.arrived);
  const fastest = Math.min(...m.turns.map(way).filter((x) => x !== null));
  const groups = { first: [] as TurnSample[], later: [] as TurnSample[] };
  let together = 0;
  m.turns.forEach((t, i) => {
    const before = m.turns[i - 1];
    if (t.again) return;
    groups[!before || t.arrived - before.arrived >= PAUSE_MS ? "first" : "later"].push(t);
    if (before && before.cube !== null && t.cube !== null && t.arrived - before.arrived < TOGETHER_MS && t.cube - before.cube > TURNS_APART_MS) together++;
  });
  const of = (list: TurnSample[]) => ({
    shown: spread(list.filter((t) => t.painted !== null).map((t) => t.painted! - t.arrived)),
    air: spread(list.map(way).filter((x) => x !== null).map((x) => x - fastest)),
  });
  return {
    turns: m.turns.length,
    first: of(groups.first),
    later: of(groups.later),
    handled: spread(m.turns.filter((t) => t.handled !== null).map((t) => t.handled! - t.arrived)),
    drift,
    together,
    again: m.turns.filter((t) => t.again).length,
  };
}

/** Fewer say nothing: some first turns after a pause, and some others. */
export const ENOUGH = { first: 4, later: 20 };
const enough = (r: TurnReport) => (r.first.shown?.n ?? 0) >= ENOUGH.first && (r.later.shown?.n ?? 0) >= ENOUGH.later;

/** The answer, for the user. */
export function verdict(m: Measurement, r = turnReport(m)): string {
  if (!enough(r)) return `Not enough turns yet. ${ENOUGH.first} pauses of a few seconds are needed, with ${ENOUGH.later} turns between them.`;
  const app = r.first.shown!.median;
  const air = r.first.air && r.later.air ? r.first.air.median - r.later.air.median : 0;
  if (app > 60) return `The app is slow here: ${Math.round(app)} ms from the cube's message to the picture.`;
  if (air > 60) return `The cube is slow to wake: after a pause its first message comes ${Math.round(air)} ms later than the others. The app then shows it within ${Math.round(app)} ms.`;
  if (r.again + r.together + m.corrected + m.filledIn > m.turns.length / 50) return "Some of the cube's messages get lost or come late. That is the radio: bring the cube closer, or plug the Bluetooth adapter in elsewhere.";
  if (m.busy.length >= 5 && r.first.shown!.most > 100)
    return `The app is quick, but the computer was busy ${m.busy.length} times, for up to ${Math.round(Math.max(...m.busy))} ms. Turns made then show up late. Close what else is running.`;
  return `Nothing is slow: the first turn after a pause is on the screen ${Math.round(app)} ms after the cube's message, like the others.`;
}

/** `cube`, `browser`: what they are, without a name or address. */
export function reportText(m: Measurement, about: { cube: string; battery: number | null; browser: string; version: string }): string {
  const r = turnReport(m);
  const ms = (s: Spread | null) => (s ? `median ${s.median.toFixed(0)} ms, 9 in 10 within ${s.most.toFixed(0)} ms (${s.n} turns)` : "not known");
  return [
    "Cube check",
    `App: ${about.version}`,
    `Cube: ${about.cube}, battery ${about.battery === null ? "not known" : `${about.battery} %`}`,
    `Browser: ${about.browser}`,
    `Measured: ${Math.round(m.forMs / 1000)} s, ${r.turns} turns`,
    "",
    verdict(m, r),
    "",
    "Message to picture",
    `  first turn after a pause: ${ms(r.first.shown)}`,
    `  other turns: ${ms(r.later.shown)}`,
    `  of that until taken in: ${ms(r.handled)}`,
    "Turn to message, later than the fastest one",
    `  first turn after a pause: ${ms(r.first.air)}`,
    `  other turns: ${ms(r.later.air)}`,
    `Cube's clock: ${r.drift === null ? "not known" : `${Math.abs(r.drift * 100).toFixed(2)} % ${r.drift < 0 ? "slow" : "fast"}`}`,
    `Turns sent again: ${r.again}, kept back: ${r.together}, taken from the cube's report: ${m.filledIn}`,
    `Corrected by the cube's report: ${m.corrected}, connection lost: ${m.disconnects}`,
    `Gyro messages: ${(m.gyro / Math.max(1, m.forMs / 1000)).toFixed(0)} per second`,
    `One frame: ${m.frame === null ? "not known" : `${m.frame.toFixed(1)} ms`}`,
    `Page busy for over 50 ms: ${m.busy.length} times${m.busy.length ? `, longest ${Math.round(Math.max(...m.busy))} ms` : ""}`,
    "",
    "The first turns after a pause, ms",
    "  pause | turn to message | message to picture",
    ...firstTurns(m, r.drift),
  ].join("\n");
}

function firstTurns(m: Measurement, drift: number | null): string[] {
  const way = (t: TurnSample) => (t.cube === null ? null : t.arrived - t.cube + (drift ?? 0) * t.arrived);
  const fastest = Math.min(...m.turns.map(way).filter((x) => x !== null));
  return m.turns
    .flatMap((t, i) => {
      const pause = i ? t.arrived - m.turns[i - 1].arrived : 0;
      if (pause < PAUSE_MS || t.again) return [];
      const w = way(t);
      return [`  ${Math.round(pause)} | ${w === null ? "?" : Math.round(w - fastest)} | ${t.painted === null ? "?" : Math.round(t.painted - t.arrived)}`];
    })
    .slice(-20);
}
