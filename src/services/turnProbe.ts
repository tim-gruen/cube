/**
 * Measures the way of a turn from the cube's message to the picture, on the
 * real cube and the real page (Settings menu, "Check the cube"). Off unless
 * started there; the connection then only tests one variable per message
 * (services/turnGuard, hooks/useSmartCube). What it says: logic/turnReport.
 */

import type { Measurement, TurnSample } from "../logic/turnReport";
import { graphics } from "./graphics";

const MAX_TURNS = 3000;
const NO_CHANGE_MS = 400;

interface CubeMessage {
  type: string;
  timestamp: number;
  localTimestamp?: number | null;
  cubeTimestamp?: number | null;
}

class TurnProbe {
  readonly data: Measurement = { turns: [], gyro: 0, corrected: 0, filledIn: 0, disconnects: 0, busy: [], frame: null, forMs: 0, software: graphics().software };
  private readonly started = performance.now();
  private readonly long: PerformanceObserver | null = null;
  /** Turns taken in and not on the screen yet. */
  private waiting: TurnSample[] = [];

  constructor() {
    try {
      this.long = new PerformanceObserver((l) => l.getEntries().forEach((e) => this.data.busy.push({ at: e.startTime, ms: e.duration })));
      this.long.observe({ type: "longtask" });
    } catch {
      // Not in this browser.
    }
    const frames: number[] = [];
    const frame = (at: number) => {
      frames.push(at);
      if (frames.length < 40) return void requestAnimationFrame(frame);
      const gaps = frames.slice(1).map((t, i) => t - frames[i]);
      this.data.frame = gaps.sort((a, b) => a - b)[gaps.length >> 1];
    };
    requestAnimationFrame(frame);
  }

  /** Every message of the cube, before anything is done with it; `pass` does it. */
  message(e: CubeMessage, pass: () => void): void {
    if (e.type === "GYRO") this.data.gyro++;
    if (e.type === "DISCONNECT") this.data.disconnects++;
    if (e.type !== "MOVE" || this.data.turns.length >= MAX_TURNS) return pass();
    const again = e.localTimestamp === null;
    const turn: TurnSample = { arrived: e.localTimestamp ?? e.timestamp, cube: again ? null : (e.cubeTimestamp ?? null), handled: null, painted: null, again };
    this.data.turns.push(turn);
    pass();
    turn.handled = performance.now();
    this.waiting.push(turn);
    if (this.waiting.length === 1) this.awaitPicture();
  }

  /** React draws in a task of its own: the frame after that one shows the turn. */
  private awaitPicture(): void {
    const drawn = () => {
      requestAnimationFrame(() => {
        const after = new MessageChannel();
        after.port1.onmessage = () => {
          const now = performance.now();
          for (const t of this.waiting) t.painted = now;
          this.waiting = [];
        };
        after.port2.postMessage(0);
      });
    };
    // The row of moves if there is one: it is what the eyes wait for.
    const bar = document.querySelector("cube-scramble")?.shadowRoot;
    if (!bar) return void setTimeout(drawn);
    let done = false;
    const finish = (changed: boolean) => {
      if (done) return;
      done = true;
      seen.disconnect();
      clearTimeout(timer);
      if (changed) drawn();
      else this.waiting = [];
    };
    const seen = new MutationObserver(() => finish(true));
    seen.observe(bar, { subtree: true, childList: true });
    // A solve's turns don't change the row: nothing to time.
    const timer = setTimeout(() => finish(false), NO_CHANGE_MS);
  }

  result(): Measurement {
    return { ...this.data, turns: [...this.data.turns], forMs: performance.now() - this.started };
  }
  stop(): void {
    this.data.forMs = performance.now() - this.started;
    this.long?.disconnect();
  }
}

let active: TurnProbe | null = null;
let last: Measurement | null = null;

/** The running measurement, or null. */
export const turnProbe = (): TurnProbe | null => active;
/** The finished one, until the page is loaded again. */
export const lastMeasurement = (): Measurement | null => last;

export function startMeasuring(): void {
  active?.stop();
  active = new TurnProbe();
  last = null;
}
export function stopMeasuring(): void {
  if (!active) return;
  active.stop();
  last = active.result();
  active = null;
}
