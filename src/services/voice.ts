/**
 * What the coach says out loud, so that the eyes can stay on the cube. One
 * module for the whole site:
 *
 *   say("Passed.")                  between attempts: one short sentence
 *   say("14.3 s. …", "missed")      the sound for a computer without a voice
 *   hush()                          stop at once
 *   useVoice()                      { on, set, hasVoice } for the one switch (hooks/useVoice)
 *
 * Off until it is switched on (`nact_voice`): the first session asks, once. It only uses voices that run on
 * this computer (`localService`): the browser's online voices would send the
 * text away. Where there is none, a sound of its own stands in: good, missed,
 * something new. English voices only: the sentences are English.
 *
 * Never while someone plans or solves: every session reports when a case is
 * there to be looked at or its clock runs (`setQuiet`, state/sessionContext),
 * and that ends what is being said and keeps the next sentence back for good.
 * A sentence that comes late is worse than none.
 *
 * Saying the result after every try is no harm by what is known, but not
 * proven to help either; the cue comes only after a miss
 * (docs/coach/13-session.md).
 */

import { attemptRunning, onAttemptStart } from "./attemptState";
import { type TrainerSound, playTrainerSound } from "./trainerSounds";

export const VOICE_KEY = "nact_voice";
/** Longer than this it would run into the next attempt: only the sentences that fit, always the first. */
const LONGEST = 190;

const listeners = new Set<() => void>();
export function onVoiceChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function voiceOn(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) === "1";
  } catch {
    return false;
  }
}
/** Somebody has said yes or no. */
export function voiceAsked(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) !== null;
  } catch {
    return true;
  }
}
export function setVoiceOn(on: boolean): void {
  try {
    localStorage.setItem(VOICE_KEY, on ? "1" : "0");
  } catch {
    // not kept
  }
  if (!on) hush();
  for (const l of [...listeners]) l();
}

const synth = () => (typeof speechSynthesis === "undefined" ? null : speechSynthesis);

/** The voice to use; null: none on this computer speaks English. `voices`: speechSynthesis.getVoices(). */
export function pickVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const own = voices.filter((v) => v.localService && /^en\b/i.test(v.lang));
  return own.find((v) => v.default) ?? own.find((v) => /^en[-_](US|GB)/i.test(v.lang)) ?? own[0] ?? null;
}
export const hasVoice = (): boolean => pickVoice(synth()?.getVoices() ?? []) !== null;
// the list arrives a moment after the first question for it
if (synth()) {
  synth()!.getVoices();
  synth()!.addEventListener?.("voiceschanged", () => {
    for (const l of [...listeners]) l();
  });
}

/** As it is read out: "0.9 s" is seconds, and no space that a voice reads as a pause. */
export function spoken(sentence: string): string {
  const text = sentence.replace(/\u00a0/g, " ").replace(/(\d) s\b/g, "$1 seconds").replace(/\bmin\b/g, "minutes").trim();
  if (text.length <= LONGEST) return text;
  // a point between digits ends nothing
  const [first, ...rest] = text.split(/(?<=[.?!])\s+/);
  let out = first;
  for (const s of rest) {
    if (out.length + 1 + s.length > LONGEST) break;
    out += ` ${s}`;
  }
  return out;
}

const quiet = new Set<object>();
/** `who` (a session) has a case to be looked at, or its clock running. */
export function setQuiet(who: object, on: boolean): void {
  if (!on) return void quiet.delete(who);
  quiet.add(who);
  hush();
}
export const isQuiet = (): boolean => quiet.size > 0 || attemptRunning();

let waiting: ReturnType<typeof setTimeout>[] = [];
/** About to be said: the same sentence twice at once (an effect run twice) is one. */
const due = new Set<string>();
/**
 * Says it, if the voice is on and nobody is planning or solving. `sound`: what
 * is played where there is no voice. `over`: from something that lies over the
 * page and has the cube, so a case waiting below is nobody's yet.
 */
export function say(sentence: string, sound?: TrainerSound, over = false): void {
  if (!sentence || !voiceOn() || due.has(sentence)) return;
  due.add(sentence);
  // a moment later: whoever says it at the last turn is, for one more render, still solving
  waiting.push(
    setTimeout(() => {
      due.delete(sentence);
      if (over ? !attemptRunning() : !isQuiet()) speak(sentence, sound);
    }, over ? OVER_MS : AFTER_MS)
  );
}
const AFTER_MS = 80;
/** What the page says of the last try comes first, however late it is drawn. */
const OVER_MS = 250;
function speak(sentence: string, sound?: TrainerSound): void {
  const s = synth();
  const voice = s && pickVoice(s.getVoices());
  if (!s || !voice) {
    if (sound) playTrainerSound(sound);
    return;
  }
  const u = new SpeechSynthesisUtterance(spoken(sentence));
  u.voice = voice;
  u.lang = voice.lang;
  s.speak(u);
}

export function hush(): void {
  waiting.forEach(clearTimeout);
  waiting = [];
  due.clear();
  synth()?.cancel();
}
// the drills without a session of their own only say that their clock runs
onAttemptStart(hush);
