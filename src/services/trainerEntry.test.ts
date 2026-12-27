import { beforeEach, describe, expect, it } from "bun:test";
import "../testSetup";
import { TRAINERS, trainerById } from "../logic/trainerCatalog";
import { readSettings } from "../logic/crossTraining/settings";
import { CROSS_TYPES, entryOf, leftAt, setTrainerEntry } from "./trainerEntry";

const kept = () => JSON.parse(localStorage.getItem("nact_trainers") ?? "null");

describe("trainerEntry", () => {
  beforeEach(() => localStorage.clear());

  it("lists the cross family but for the two that stand with the F2L", () => {
    expect([...CROSS_TYPES, "xxcross", "pair"].sort()).toEqual(TRAINERS.filter((t) => t.family === "cross").map((t) => t.id).sort());
    expect(entryOf("pair")).toBe("steps");
  });

  it("settings from before: a step that moved to the other entry is found there", () => {
    localStorage.setItem("nact_trainers", JSON.stringify({ type: "pair", lastByFamily: { cross: "pair" } }));
    setTrainerEntry("cross");
    expect(kept().type).toBe("cross");
    setTrainerEntry("steps");
    expect(kept().type).toBe("pair");
  });

  it("a step of the other entry does not change where Cross was left", () => {
    const last = { cross: "cross-pair", f2l: "f2l" } as const;
    expect(leftAt({ ...last }, trainerById("xxcross") as never)).toEqual(last);
    expect(leftAt({ ...last }, trainerById("cross-edge") as never)).toEqual({ cross: "cross-edge", f2l: "f2l" });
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
