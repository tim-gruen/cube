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
 * after that moment, and neither clock shows it. Connected again, the clock may
 * have started anew: each stretch of it has a fastest message of its own.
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
  /** The page was busy at a stretch, each over 50 ms: from when, and for how long. */
  busy: { at: number; ms: number }[];
  /** ms from one frame to the next, the usual. */
  frame: number | null;
  forMs: number;
  /** The browser draws without the graphics card (services/graphics); null: it does not say. */
  software: boolean | null;
}

/** The hands were still for this long before a turn: the first of a new scramble. */
export const PAUSE_MS = 2000;
/** Two messages this close together were kept back and came in one go, if the turns were not. */
const TOGETHER_MS = 3;
const TURNS_APART_MS = 30;
/** What piled up while the page was busy is taken in this soon after. */
const AFTER_BUSY_MS = 30;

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

/** The cube's clock jumped by more than this: another connection, not a late message. */
const CLOCK_JUMP_MS = 5000;
/** Fewer turns on one clock don't tell what its fastest message is. */
const ENOUGH_ON_CLOCK = 10;

/** The turns with a time of the cube's, a list for each time its clock ran through. */
function clocks(turns: readonly TurnSample[]): TurnSample[][] {
  const out: TurnSample[][] = [];
  let before: TurnSample | null = null;
  for (const t of turns) {
    if (t.cube === null) continue;
    const page = before ? t.arrived - before.arrived : 0;
    // No cube's clock is off by more than a hundredth.
    if (!before || Math.abs(t.cube - before.cube! - page) > CLOCK_JUMP_MS + page / 100) out.push([]);
    out[out.length - 1].push(t);
    before = t;
  }
  return out;
}

/** How much later each turn came than the fastest on the same clock. */
function onTheWay(turns: readonly TurnSample[], drift: number | null): Map<TurnSample, number> {
  const out = new Map<TurnSample, number>();
  for (const list of clocks(turns)) {
    if (list.length < ENOUGH_ON_CLOCK) continue;
    const way = list.map((t) => t.arrived - t.cube! + (drift ?? 0) * t.arrived);
    const fastest = way.reduce((a, b) => Math.min(a, b));
    list.forEach((t, i) => out.set(t, way[i] - fastest));
  }
  return out;
}

const lasted = (list: readonly TurnSample[]) => (list.length ? list[list.length - 1].arrived - list[0].arrived : 0);

/** ms the cube's clock gains per ms of the page's (0.001: 0.1 % fast); null: too short to say. */
export function clockDrift(all: readonly TurnSample[]): number | null {
  const turns = clocks(all).reduce((a, b) => (lasted(b) > lasted(a) ? b : a), [] as TurnSample[]);
  // The quickest message of every 10 seconds, and a line through those.
  const best = new Map<number, { x: number; y: number }>();
  for (const t of turns) {
    const y = t.cube! - t.arrived;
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
  const late = onTheWay(m.turns, drift);
  // A message that came while the page was busy waited for the page, not in the air.
  const waited = (t: TurnSample) => m.busy.some((b) => t.arrived >= b.at && t.arrived <= b.at + b.ms + AFTER_BUSY_MS);
  const groups = { first: [] as TurnSample[], later: [] as TurnSample[] };
  let together = 0;
  m.turns.forEach((t, i) => {
    const before = m.turns[i - 1];
    if (t.again) return;
    groups[!before || t.arrived - before.arrived >= PAUSE_MS ? "first" : "later"].push(t);
    if (before && before.cube !== null && t.cube !== null && !waited(t) && t.arrived - before.arrived < TOGETHER_MS && t.cube - before.cube > TURNS_APART_MS) together++;
  });
  const of = (list: TurnSample[]) => ({
    shown: spread(list.filter((t) => t.painted !== null).map((t) => t.painted! - t.arrived)),
    air: spread(list.filter((t) => late.has(t) && !waited(t)).map((t) => late.get(t)!)),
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

/** From the cube's message to the picture: more is seen as late. */
const SLOW_MS = 60;
const TURN_ON_GRAPHICS =
  'In Chrome open Settings, then System, in Edge Settings, then System and performance. Turn on "Use graphics acceleration when available" and restart the browser. If it is on already, update the graphics driver.';
/** One or two messages lost in a few scrambles happen with any cube. */
const MANY_LOST = 3;
/** Fewer say nothing: some first turns after a pause, and some others. */
export const ENOUGH = { first: 4, later: 20 };
const enough = (r: TurnReport) => (r.first.shown?.n ?? 0) >= ENOUGH.first && (r.later.shown?.n ?? 0) >= ENOUGH.later;

/** The answer, for the user. */
export function verdict(m: Measurement, r = turnReport(m)): string {
  if (!enough(r)) return `Not enough turns yet. ${ENOUGH.first} pauses of a few seconds are needed, with ${ENOUGH.later} turns between them.`;
  const app = r.first.shown!.median;
  const drawing = Math.max(app, r.later.shown!.median);
  if (m.software && drawing > SLOW_MS)
    return `Your browser draws without the graphics card: a turn is on the screen ${Math.round(drawing)} ms after the cube's message. ${TURN_ON_GRAPHICS}`;
  // One long wait in between is not how this cube wakes: here too some pauses are needed.
  const air = r.first.air && r.later.air && r.first.air.n >= ENOUGH.first ? r.first.air.median - r.later.air.median : 0;
  if (app > SLOW_MS) return `The app is slow here: ${Math.round(app)} ms from the cube's message to the picture.`;
  if (air > 60) return `The cube is slow to wake: after a pause its first message comes ${Math.round(air)} ms later than the others. The app then shows it within ${Math.round(app)} ms.`;
  // A turn taken from the cube's report is often sent again as well: that is one lost, not two.
  const lost = Math.max(r.again, m.filledIn) + r.together + m.corrected;
  if (lost >= MANY_LOST && lost > m.turns.length / 50) return "Some of the cube's messages get lost or come late. That is the radio: bring the cube closer, or plug the Bluetooth adapter in elsewhere.";
  if (m.busy.length >= 5 && r.first.shown!.most > 100)
    return `The app is quick, but the computer was busy ${m.busy.length} times, for up to ${Math.round(Math.max(...m.busy.map((b) => b.ms)))} ms. Turns made then show up late. Close what else is running.`;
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
    `Graphics card: ${m.software === null ? "not told" : m.software ? "no" : "yes"}`,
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
    `Page busy for over 50 ms: ${m.busy.length} times${m.busy.length ? `, longest ${Math.round(Math.max(...m.busy.map((b) => b.ms)))} ms` : ""}`,
    "",
    "The first turns after a pause, ms",
    "  pause | turn to message | message to picture",
    ...firstTurns(m, r.drift),
  ].join("\n");
}

function firstTurns(m: Measurement, drift: number | null): string[] {
  const late = onTheWay(m.turns, drift);
  return m.turns
    .flatMap((t, i) => {
      const pause = i ? t.arrived - m.turns[i - 1].arrived : 0;
      if (pause < PAUSE_MS || t.again) return [];
      const w = late.get(t);
      return [`  ${Math.round(pause)} | ${w === undefined ? "?" : Math.round(w)} | ${t.painted === null ? "?" : Math.round(t.painted - t.arrived)}`];
    })
    .slice(-20);
}
