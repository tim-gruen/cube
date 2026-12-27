/**
 * The whole solve beside an example for the same scramble: two short lists of
 * steps, a sentence with the difference that matters, and any step on the
 * cube. The turns themselves are only shown for the step one looks at.
 */

import type { Step } from "../../logic/example/side";
import { difference } from "../../logic/example/side";
import type { Sides } from "../../services/exampleSolve";
import { PairSwatch } from "./StopView";
import { Named } from "../practice/Named";

export interface Chosen {
  side: "own" | "example";
  i: number;
}

const total = (steps: readonly Step[]) => steps.reduce((a, s) => a + s.turns, 0);

function Steps({ title, steps, onOpen }: { title: string; steps: readonly Step[]; onOpen: (i: number) => void }) {
  return (
    <section className="min-w-0">
      <h4 className="flex items-baseline justify-between gap-4 pb-1 text-[18px] font-semibold text-gray-100">
        {title}
        <span className="tabular-nums">{total(steps)} turns</span>
      </h4>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <button onClick={() => onOpen(i)} className="-mx-3 flex min-h-11 w-[calc(100%+1.5rem)] flex-col justify-center rounded-lg px-3 py-1.5 text-left hover:bg-white/[0.06]">
              <span className="flex w-full items-center gap-2 text-[18px] leading-snug text-gray-200">
                <span className="flex w-9 shrink-0">{s.faces && <PairSwatch faces={s.faces} />}</span>
                {s.name}
                <span className="ml-auto tabular-nums text-gray-400">{s.turns}</span>
              </span>
              {s.reason && s.kind === "pair" && <span className="pl-11 text-[15px] leading-snug text-gray-400"><Named>{s.reason}</Named></span>}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function WholeSolve({ sides, onOpen }: { sides: Sides; onOpen: (c: Chosen) => void }) {
  return (
    <div className="flex flex-col gap-6" data-testid="whole-solve">
      <h3 className="max-w-prose text-[22px] font-semibold leading-snug text-balance text-white">{difference(sides.own, sides.example)}</h3>
      <div className="grid gap-x-14 gap-y-8 sm:grid-cols-2">
        <Steps title="Your solve" steps={sides.own} onOpen={(i) => onOpen({ side: "own", i })} />
        <Steps title="An example" steps={sides.example} onOpen={(i) => onOpen({ side: "example", i })} />
      </div>
    </div>
  );
}
