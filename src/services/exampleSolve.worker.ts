/** Works out example solves away from the page (logic/example/solver). */

import { type ExampleAsked, type ExampleFound, type PairsAsked, workOut, workOutPairs } from "../logic/example/solver";

export type ExampleAnswer = { id: number; found: ExampleFound | ReturnType<typeof workOutPairs> } | { id: number; error: string };

const post = (a: ExampleAnswer) => (self as unknown as { postMessage: (m: ExampleAnswer) => void }).postMessage(a);
self.onmessage = (e: MessageEvent<(ExampleAsked | PairsAsked) & { id: number }>) => {
  const { id, ...asked } = e.data;
  (async () => ("pairsIn" in asked ? workOutPairs(asked) : workOut(asked)))().then(
    (found) => post({ id, found }),
    (err) => post({ id, error: String(err) })
  );
};
