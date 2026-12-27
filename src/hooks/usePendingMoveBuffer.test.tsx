/** Turns around the end of an attempt: none lost, none twice. */

import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import type { Phase } from "../types/session";
import { type PendingMoveBuffer, usePendingMoveBuffer } from "./usePendingMoveBuffer";

function bufferIn(phase: Phase): PendingMoveBuffer {
  let buffer: PendingMoveBuffer | undefined;
  const Page = () => ((buffer = usePendingMoveBuffer(phase)), null);
  renderToString(<Page />);
  return buffer!;
}
/** A page whose algorithm is R U R' and that has not been drawn again since the attempt began. */
function page() {
  const buffer = bufferIn("active");
  const attempts: string[][] = [[]];
  const feed = (m: string) => attempts.at(-1)!.push(m) === 3;
  const turn = (m: string) => {
    if (!buffer.capture(m, 0) && feed(m)) buffer.ended();
  };
  const next = () => {
    attempts.push([]);
    buffer.flush((m) => !feed(m));
  };
  return { buffer, attempts, turn, next };
}

test("turns that come before the page knows the attempt is over are the next one's", () => {
  const { attempts, turn, next } = page();
  "R U R' R U".split(" ").forEach(turn);
  expect(attempts).toEqual([["R", "U", "R'"]]);
  next();
  // still not drawn: this one belongs to the attempt just set up
  turn("R'");
  expect(attempts).toEqual([["R", "U", "R'"], ["R", "U", "R'"]]);
});
test("more than a whole attempt in between: the rest waits, in order", () => {
  const { attempts, turn, next } = page();
  "R U R' R U R' R".split(" ").forEach(turn);
  next();
  turn("U");
  next();
  turn("R'");
  expect(attempts).toEqual(Array(3).fill(["R", "U", "R'"]));
});
