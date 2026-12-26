/**
 * Three short sounds for someone who looks at the cube, not the screen: ready
 * (one tone), passed (going up), not passed (going down). Web Audio, no files.
 */

export type TrainerSound = "ready" | "passed" | "missed";

/** Frequency and start (s) of each tone. */
const TONES: Record<TrainerSound, readonly (readonly [number, number])[]> = {
  ready: [[660, 0]],
  passed: [[660, 0], [990, 0.11]],
  missed: [[330, 0], [247, 0.13]],
};

let audio: AudioContext | null = null;

export function playTrainerSound(sound: TrainerSound): void {
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => undefined);
    for (const [frequency, at] of TONES[sound]) {
      const start = audio.currentTime + at;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.01);
      gain.gain.linearRampToValueAtTime(0, start + 0.12);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start + 0.13);
    }
  } catch {
    // No sound here; nothing depends on it.
  }
}
