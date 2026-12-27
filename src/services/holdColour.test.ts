import { beforeEach, expect, test } from "bun:test";
import "../testSetup";
import { holdText } from "../logic/crossTraining/grip";
import { DEFAULT_SETTINGS, readSettings } from "../logic/crossTraining/settings";
import { gripChoice, holdOfBlock, scrambleHold, setGripChoice } from "./holdColour";

const KEY = "nact_trainers";
const WHITE = "White on top, green in front";
const YELLOW = "Yellow on top, green in front";
const holds = () => [scrambleHold(false), scrambleHold(true)].map(holdText);
beforeEach(() => localStorage.clear());

test("nothing chosen: free solves as scrambles are written, a session as one solves", () => {
  expect(holds()).toEqual([WHITE, YELLOW]);
  // written out with the other settings of Cross and Steps, and never picked
  localStorage.setItem(KEY, JSON.stringify({ ...DEFAULT_SETTINGS, sounds: false }));
  expect([gripChoice(), ...holds()]).toEqual([null, WHITE, YELLOW]);
  expect(holdText(holdOfBlock({ spec: { type: "solves", mark: "any", maxMs: 0 } }))).toBe(YELLOW);
});

test("chosen, it is so everywhere, and it can be taken back", () => {
  setGripChoice("solve");
  expect(holds()).toEqual([YELLOW, YELLOW]);
  // Cross and Steps read it and write everything out again
  localStorage.setItem(KEY, JSON.stringify(readSettings(JSON.parse(localStorage.getItem(KEY)!), false)));
  expect(gripChoice()).toBe("solve");
  setGripChoice("standard");
  expect(holds()).toEqual([WHITE, WHITE]);
  // chosen before there was a mark for it
  localStorage.setItem(KEY, JSON.stringify({ grip: "standard" }));
  expect(holds()).toEqual([WHITE, WHITE]);
  setGripChoice(null);
  expect(holds()).toEqual([WHITE, YELLOW]);
});
