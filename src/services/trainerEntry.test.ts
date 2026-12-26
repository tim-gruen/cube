import { beforeEach, describe, expect, it } from "bun:test";
import "../testSetup";
import { TRAINERS } from "../logic/trainerCatalog";
import { readSettings } from "../logic/crossTraining/settings";
import { CROSS_TYPES, setTrainerEntry } from "./trainerEntry";

const kept = () => JSON.parse(localStorage.getItem("nact_trainers") ?? "null");

describe("trainerEntry", () => {
  beforeEach(() => localStorage.clear());

  it("knows the cross family", () => {
    expect([...CROSS_TYPES].sort()).toEqual(TRAINERS.filter((t) => t.family === "cross").map((t) => t.id).sort());
  });

  it("first visit: cross as it is, another step for the other entry", () => {
    setTrainerEntry("cross");
    expect(kept()).toBeNull();
    setTrainerEntry("steps");
    expect(readSettings(kept(), false).type).toBe("f2l");
  });

  it("goes back to the step each entry was left on, and keeps every other setting", () => {
    localStorage.setItem("nact_trainers", JSON.stringify({ type: "oll", grip: "x", lastByFamily: { cross: "xcross", ll: "oll" } }));
    setTrainerEntry("steps");
    expect(kept().type).toBe("oll");
    setTrainerEntry("cross");
    expect(kept()).toEqual({ type: "xcross", grip: "x", lastByFamily: { cross: "xcross", ll: "oll" } });
    // the module knows nothing of its own: this is what is there after a reload, too
    expect(localStorage.getItem("nact_trainers_step")).toBe("oll");
    setTrainerEntry("steps");
    expect(kept().type).toBe("oll");
    localStorage.setItem("nact_trainers", JSON.stringify({ type: "cross" }));
    localStorage.setItem("nact_trainers_step", "cmll");
    setTrainerEntry("steps");
    expect(kept().type).toBe("cmll");
  });
});
