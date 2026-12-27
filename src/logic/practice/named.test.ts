import { expect, test } from "bun:test";
import { named } from "./named";

/** What is marked, in short: "blue-red=BR", "back left=BL", "PLLs=PLL". */
const marks = (s: string) =>
  named(s).flatMap((p) => (p.kind === "plain" ? [] : [`${p.text}=${p.kind === "colours" ? p.faces.join("") : p.kind === "place" ? p.corners.join("+") : p.stage}`]));

test("colours, places and stages, and the sentence stays as it was", () => {
  for (const [sentence, found] of [
    ["Blue-red comes after this one", ["Blue-red=BR"]],
    ["You stopped 0.8 s before green-orange. Its edge was in the back left slot.", ["green-orange=FL", "back left=BL"]],
    ["Or turn the white side four times.", ["white=U"]],
    ["Yellow on top, green in front", ["Yellow=D", "green=F"]],
    ["The white-green-red corner", ["white-green-red=UFR"]],
    ["Before a pair goes in, check what is in the back slots.", ["back slots=BL+BR"]],
    ["As the OLL ends, look for PLLs. Your F2L and the cross were fine.", ["OLL=OLL", "PLLs=PLL", "F2L=F2L", "cross=Cross"]],
    ["The cross colour is on the side", []],
    ["Say what the edges on top will be: dot, line, L or cross.", []],
    ["A tired, covered, red-hot greenish crossing at the front of the back", []],
    ["Pair 2, green–red, front-left", ["green–red=FR", "front-left=FL"]],
    ["", []],
  ] as [string, string[]][]) {
    expect(marks(sentence)).toEqual(found);
    expect(named(sentence).map((p) => p.text).join("")).toBe(sentence);
  }
});
