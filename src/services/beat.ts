/**
 * The beat of the lookahead drill, and its few signals. One looped buffer
 * exactly a beat long: the audio clock keeps the time, no timer and no React
 * render has a part in it, and nothing runs on the main thread while a try is
 * on. The light on the page follows with the delay `start` returns.
 *
 * Browsers let a page sound only after a click: `unlock` belongs in the
 * handler of one. `close` when the page is left; nothing may go on ticking.
 */

import { beatMs } from "../logic/lookahead/pace";

export type Signal = "pair" | "passed" | "failed" | "lost";
/** Hz and seconds from the start of each note. One, two up, one low, two down: told apart without looking. */
const NOTES: Record<Signal, readonly (readonly [number, number])[]> = {
  pair: [[523, 0]],
  passed: [[660, 0], [990, 0.11]],
  failed: [[262, 0]],
  lost: [[392, 0], [196, 0.16]],
};
/** Until the first tick: enough for the sound to be ready. */
const LEAD_S = 0.08;

export class Beat {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private volume = 0;
  private unlocked = false;

  /** In a click. No sound on this machine: the light goes on alone. */
  unlock(): void {
    this.unlocked = true;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.out = this.ctx.createGain();
        this.out.gain.value = this.volume;
        this.out.connect(this.ctx.destination);
      }
      void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  /** 0 (silent) to 1. */
  setVolume(volume: number): void {
    this.volume = volume;
    if (this.ctx) this.out?.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.01);
  }

  /** Starts ticking; returns the ms until the first tick is heard. */
  start(pace: number): number {
    this.stop();
    if (!this.ctx && this.unlocked) this.unlock();
    const { ctx, out } = this;
    if (!ctx || !out || ctx.state === "closed") return 0;
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.round((beatMs(pace) / 1000) * rate), rate);
    const data = buffer.getChannelData(0);
    // a short dry knock, 40 ms: low enough not to tire
    for (let i = 0; i < Math.min(data.length, rate * 0.04); i++) {
      const t = i / rate;
      data[i] = 0.7 * Math.min(1, t / 0.001) * Math.exp(-t / 0.008) * Math.sin(2 * Math.PI * 880 * t);
    }
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.source.connect(out);
    this.source.start(ctx.currentTime + LEAD_S);
    return (LEAD_S + (ctx.outputLatency || ctx.baseLatency || 0)) * 1000;
  }

  stop(): void {
    this.source?.stop();
    this.source?.disconnect();
    this.source = null;
  }

  get ticking(): boolean {
    return this.source !== null;
  }

  signal(kind: Signal): void {
    const { ctx, out } = this;
    if (!ctx || !out || ctx.state !== "running") return;
    for (const [hz, at] of NOTES[kind]) {
      const from = ctx.currentTime + 0.02 + at;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.frequency.value = hz;
      env.gain.setValueAtTime(0, from);
      env.gain.linearRampToValueAtTime(0.5, from + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, from + 0.22);
      osc.connect(env).connect(out);
      osc.start(from);
      osc.stop(from + 0.24);
    }
  }

  close(): void {
    this.stop();
    const ctx = this.ctx;
    this.ctx = this.out = null;
    void ctx?.close().catch(() => undefined);
  }
}
