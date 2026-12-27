import { expect, test } from "bun:test";
import { FACES, FRAMES, IDENTITY_FRAME } from "@wodzik/cubecore/core";
import { frameForBottom } from "../trainerCatalog";
import { SIDE_AT, turnBetween } from "./holdTurn";

const turned = (v: readonly number[], [x, y, z]: readonly number[], deg: number) => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const dot = v[0] * x + v[1] * y + v[2] * z;
  const cross = [y * v[2] - z * v[1], z * v[0] - x * v[2], x * v[1] - y * v[0]];
  return v.map((a, i) => Math.round(a * c + cross[i] * s + [x, y, z][i] * dot * (1 - c)));
};

test("the turn brings every colour from where it was to where it has to be", () => {
  for (const from of FRAMES)
    for (const to of FRAMES) {
      const { axis, deg } = turnBetween(from, to);
      expect(deg === 0).toBe(from.id === to.id);
      for (const f of FACES) {
        const at = FACES.find((g) => to.face[g] === from.face[f])!;
        expect(turned(SIDE_AT[f], axis, deg).map((x) => x + 0)).toEqual([...SIDE_AT[at]].map((x) => x + 0));
      }
    }
});
test("white on top to yellow on top, green staying in front, is half a turn sideways", () => {
  expect(turnBetween(IDENTITY_FRAME, frameForBottom("U"))).toEqual({ axis: [0, 0, 1], deg: 180 });
});
