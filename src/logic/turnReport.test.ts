import { describe, expect, it } from "bun:test";
import { type Measurement, type TurnSample, clockDrift, reportText, spread, turnReport, verdict } from "./turnReport";

/** `scrambles` of ten turns with a pause before each; the way is 20 ms, `wake` more for the first turn. */
function measured({ scrambles = 8, wake = 0, paint = 20, firstPaint = 20, drift = 0, clock = true } = {}): Measurement {
  const turns: TurnSample[] = [];
  let at = 5000;
  for (let s = 0; s < scrambles; s++) {
    at += 6000;
    for (let i = 0; i < 10; i++) {
      at += 150;
      const arrived = at + 20 + (i % 3) + (i ? 0 : wake);
      turns.push({ arrived, cube: clock ? at * (1 + drift) + 987_654 : null, handled: arrived + 2, painted: arrived + (i ? paint : firstPaint), again: false });
    }
  }
  return { turns, gyro: 3000, corrected: 0, filledIn: 0, disconnects: 0, busy: [], frame: 16.7, forMs: at, software: false };
}

describe("turnReport", () => {
  it("spread", () => {
    expect(spread([])).toBeNull();
    expect(spread([3, 1, 2, 10])).toEqual({ n: 4, median: 2.5, most: 10 });
    expect(spread([1, 2, 3, 4, 5, 6, 7, 8, 9, 400])!.most).toBe(9);
  });

  it("nothing slow", () => {
    const r = turnReport(measured());
    expect(r.first.shown).toEqual({ n: 8, median: 20, most: 20 });
    expect(r.later.air!.most).toBeCloseTo(2, 5);
    expect(verdict(measured())).toStartWith("Nothing is slow");
  });

  it("the cube wakes slowly: seen in its clock, whatever that clock's speed", () => {
    for (const drift of [0, 0.004, -0.004]) {
      const m = measured({ wake: 120, drift });
      expect(clockDrift(m.turns)!).toBeCloseTo(drift, 4);
      expect(turnReport(m).first.air!.median).toBeGreaterThan(110);
      expect(turnReport(m).later.air!.median).toBeLessThan(10);
      expect(verdict(m)).toStartWith("The cube is slow to wake");
    }
  });

  it("the app is slow", () => {
    expect(verdict(measured({ firstPaint: 140 }))).toBe("The app is slow here: 140 ms from the cube's message to the picture.");
  });

  it("drawn without the graphics card: the cause only if it is slow", () => {
    for (const slow of [{ firstPaint: 300 }, { paint: 300 }]) {
      expect(verdict({ ...measured(slow), software: true })).toMatch(/^Your browser draws without the graphics card: .* 300 ms .*Chrome.*Edge/);
      expect(verdict({ ...measured(slow), software: null })).not.toContain("graphics card");
    }
    expect(verdict({ ...measured(), software: true })).toStartWith("Nothing is slow");
    const line = (software: boolean | null) => reportText({ ...measured(), software }, { cube: "x", battery: null, browser: "x", version: "x" }).match(/Graphics card: .*/)![0];
    expect([true, false, null].map(line)).toEqual(["Graphics card: no", "Graphics card: yes", "Graphics card: not told"]);
  });

  it("the computer is busy now and then", () => {
    const m = measured();
    m.turns[0].painted = m.turns[0].arrived + 300;
    expect(verdict(m)).toStartWith("Nothing is slow");
    expect(verdict({ ...m, busy: [60, 60, 60, 60, 350].map((ms) => ({ at: 0, ms })) })).toStartWith("The app is quick, but the computer was busy 5 times, for up to 350 ms.");
  });

  it("messages lost or kept back", () => {
    const m = measured();
    m.turns[15].again = true;
    m.turns[15].cube = null;
    m.turns[25].arrived = m.turns[26].arrived - 1;
    m.corrected = 2;
    const r = turnReport(m);
    expect([r.again, r.together]).toEqual([1, 1]);
    expect(verdict(m)).toStartWith("Some of the cube's messages");
  });

  it("one or two lost turns are not the radio, and one filled in and sent again is one", () => {
    const m = measured({ scrambles: 4 });
    m.turns[15].again = m.turns[16].again = true;
    m.turns[15].cube = m.turns[16].cube = null;
    m.filledIn = 2;
    expect(verdict(m)).toStartWith("Nothing is slow");
    expect(verdict({ ...m, filledIn: 3 })).toStartWith("Some of the cube's messages");
  });

  it("connected again in between, the cube's clock starts anew", () => {
    for (const wake of [0, 120]) {
      const m = measured({ wake });
      for (const t of m.turns.slice(40)) t.cube! -= 987_000;
      const r = turnReport(m);
      expect(r.later.air!.most).toBeLessThan(10);
      expect(r.first.air!.median).toBeCloseTo(wake, -1);
      expect(verdict(m)).toStartWith(wake ? "The cube is slow to wake" : "Nothing is slow");
      expect(Math.abs(r.drift!)).toBeLessThan(0.001);
    }
  });

  it("turns that piled up while the page was busy are not the radio's", () => {
    const m = measured();
    const busy = [];
    for (let s = 0; s < 8; s++) {
      const [a, b] = [m.turns[s * 10], m.turns[s * 10 + 1]];
      busy.push({ at: a.arrived - 10, ms: 300 });
      a.arrived = a.handled = a.painted = b.arrived = b.handled = b.painted = a.arrived + 290;
    }
    expect(turnReport(m).together).toBe(8);
    expect(verdict(m)).toStartWith("The cube is slow to wake");
    expect(turnReport({ ...m, busy }).together).toBe(0);
    expect(verdict({ ...m, busy })).not.toMatch(/slow to wake|radio/);
  });

  it("a cube without a clock, and too few turns", () => {
    const r = turnReport(measured({ clock: false }));
    expect([r.first.air, r.drift]).toEqual([null, null]);
    expect(verdict(measured({ clock: false }))).toStartWith("Nothing is slow");
    expect(verdict(measured({ scrambles: 1 }))).toStartWith("Not enough");
    expect(verdict({ ...measured(), turns: [] })).toStartWith("Not enough");
  });

  it("the text", () => {
    const text = reportText(measured({ wake: 120 }), { cube: "GAN Gen4", battery: 76, browser: "Chrome 140, Windows", version: "x" });
    expect(text).toContain("battery 76 %");
    expect(text).toMatch(/first turn after a pause: median 1\d\d ms/);
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
    expect(reportText({ ...measured(), turns: [], forMs: 0 }, { cube: "none", battery: null, browser: "x", version: "x" })).not.toMatch(/NaN|Infinity|undefined/);
  });
});
