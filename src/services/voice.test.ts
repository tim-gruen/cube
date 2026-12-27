import { afterEach, beforeEach, expect, test } from "bun:test";
import "../testSetup";
import { setAttemptRunning } from "./attemptState";
import { hush, pickVoice, say, setQuiet, setVoiceOn, spoken } from "./voice";

const voice = (name: string, lang: string, localService: boolean, isDefault = false) => ({ name, lang, localService, default: isDefault }) as SpeechSynthesisVoice;
const online = voice("Online", "en-US", false, true);
const own = voice("Own", "en-GB", true);
let said: { text: string; voice: string }[] = [];
let voices: SpeechSynthesisVoice[] = [];
let cancelled = 0;
const g = globalThis as unknown as Record<string, unknown>;
const later = () => new Promise((r) => setTimeout(r, 120));
const over = () => new Promise((r) => setTimeout(r, 350));

beforeEach(() => {
  said = [];
  cancelled = 0;
  voices = [online, own];
  g.SpeechSynthesisUtterance = class {
    voice!: SpeechSynthesisVoice;
    constructor(public text: string) {}
  };
  g.speechSynthesis = { getVoices: () => voices, speak: (u: { text: string; voice: SpeechSynthesisVoice }) => said.push({ text: u.text, voice: u.voice.name }), cancel: () => cancelled++ };
  setVoiceOn(true);
});
afterEach(() => {
  setVoiceOn(false);
  delete g.speechSynthesis;
  delete g.SpeechSynthesisUtterance;
});

test("only a voice on this computer, only an English one", () => {
  expect(pickVoice([online, voice("Hedda", "de-DE", true, true)])).toBeNull();
  expect(pickVoice([online, own])?.name).toBe("Own");
});

test("silent until switched on, and never through an online voice", async () => {
  say("Passed.");
  await later();
  expect(said).toEqual([{ text: "Passed.", voice: "Own" }]);
  voices = [online];
  say("Passed.");
  setVoiceOn(false);
  say("Passed.");
  await later();
  expect(said).toHaveLength(1);
});

test("never into a solve or its planning: cut off, held back, and not said late", async () => {
  const me = {};
  say("You stopped before the second pair.");
  setQuiet(me, true);
  expect(cancelled).toBeGreaterThan(0);
  await later();
  say("Passed.");
  await later();
  setQuiet(me, false);
  await later();
  expect(said).toEqual([]);
  // over the page a waiting case is nobody's, a running clock still is
  setQuiet(me, true);
  say("Next: 15 timed solves.", undefined, true);
  await over();
  expect(said).toHaveLength(1);
  setAttemptRunning(me, true);
  say("Next.", undefined, true);
  await over();
  setAttemptRunning(me, false);
  setQuiet(me, false);
  expect(said).toHaveLength(1);
  hush();
});

test("a drill that only says its clock runs cuts it off too; what lies over the page waits for the page's own", async () => {
  const me = {};
  say("Passed.");
  await later();
  const before = cancelled;
  setAttemptRunning(me, true);
  setAttemptRunning(me, false);
  expect(cancelled).toBe(before + 1);
  say("What stopped you most?", undefined, true);
  await new Promise((r) => setTimeout(r, 40));
  say("You stopped 2.3 s.");
  await over();
  expect(said.map((s) => s.text)).toEqual(["Passed.", "You stopped 2.3 seconds.", "What stopped you most?"]);
});

test("as it is read out: seconds are words, and a long text to the sentences that fit", () => {
  expect(spoken("You stopped 0.9\u00a0s before the second pair.")).toBe("You stopped 0.9 seconds before the second pair.");
  expect(spoken(`14.3. You waited 1.2 s. ${"Look for the next corner. ".repeat(8)}`)).toBe(`14.3. You waited 1.2 seconds. ${"Look for the next corner. ".repeat(6).trim()}`);
  // the time alone would hide that it was missed
  expect(spoken("16.1. Missed. Wait before the first pair 3.4 s, the mark is 1.3 s. Pick the first corner before you start, and watch it while the cross goes in.")).toBe("16.1. Missed. Wait before the first pair 3.4 seconds, the mark is 1.3 seconds. Pick the first corner before you start, and watch it while the cross goes in.");
});
