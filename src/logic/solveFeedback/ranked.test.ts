import "../../testSetup";
import { describe, expect, test } from "bun:test";
import { rankedOf, topicsOf } from "./ranked";

describe("the coach's subject on the Solve page", () => {
  test("goes by its topic's name, with the exercise of the plan", () => {
    expect(rankedOf({ skill: "first-pair", part: "f2l_wait", why: "You wait.", how: { id: "first-pair" } })).toEqual({ id: "first_pair", what: "You wait.", how: { id: "first-pair" }, goal: "first_pair", topics: ["first_pair"] });
    expect(topicsOf({ skill: "recog:pll", part: "pll_recog" })).toEqual(["pll_look", "oll_look"]);
    // turns taken back are trained by many drills, and stay one topic
    expect(topicsOf({ skill: "lookahead", part: "mistakes" })).toEqual(["mistake"]);
  });
  test("a subject the page has no question for has a name of its own", () => {
    const r = rankedOf({ skill: "lookahead", part: "f2l_wait", why: "", how: { id: "slot-unseen", slots: ["BL"] } })!;
    expect(r.topics).toEqual([]);
    expect(r.id).toBe("coach:lookahead|slot-unseen|BL");
  });
});
