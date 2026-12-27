/** Works out example solves away from the page (logic/example/solver). */

import { type ExampleAsked, type ExampleFound, workOut } from "../logic/example/solver";

export type ExampleAnswer = { id: number; found: ExampleFound } | { id: number; error: string };

const post = (a: ExampleAnswer) => (self as unknown as { postMessage: (m: ExampleAnswer) => void }).postMessage(a);
self.onmessage = (e: MessageEvent<ExampleAsked & { id: number }>) => {
  const { id, ...asked } = e.data;
  workOut(asked).then(
    (found) => post({ id, found }),
    (err) => post({ id, error: String(err) })
  );
};
