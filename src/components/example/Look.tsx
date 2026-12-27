/**
 * The ways into looking at a solve together (LookDialog). Light: the dialog
 * and the cube are loaded, and anything worked out, only after the click.
 *
 *   <LookTogether weakness={block} />   the coach picks the solve
 *   <LookAtSolve record={r} />          this one
 *   <LookAtChoices examples={…} />      pairs passed over
 *   <Moments moments={…} />             for a page that asked services/exampleSolve
 *                                       `momentsFor` itself: the list, dearest thing first
 */

import { Suspense, lazy, useEffect, useRef, useState } from "react";
import type { SolveRecord } from "../../types/solve";
import type { ChoiceHabit } from "../../logic/example/choiceHabit";
import type { Look, Moment, Weakness } from "../../services/exampleSolve";
import { QUIET } from "../coach/parts";

const load = () => import("./LookDialog");
const LookDialog = lazy(() => load().then((m) => ({ default: m.LookDialog })));
const MomentsDialog = lazy(() => load().then((m) => ({ default: m.MomentsDialog })));
const service = () => import("../../services/exampleSolve");

/** What a click asked for, dropped when the page goes or the dialog closes meanwhile. */
function useAsked<T>() {
  const [got, setGot] = useState<{ is: "" | "busy" | "none" } | { is: "open"; value: T }>({ is: "" });
  const call = useRef<AbortController | null>(null);
  useEffect(() => () => call.current?.abort(), []);
  const ask = (work: (signal: AbortSignal) => Promise<T | null>) => {
    call.current?.abort();
    const mine = (call.current = new AbortController());
    setGot({ is: "busy" });
    work(mine.signal).then(
      (value) => !mine.signal.aborted && setGot(value === null ? { is: "none" } : { is: "open", value }),
      () => !mine.signal.aborted && setGot({ is: "none" })
    );
  };
  return { got, ask, close: () => setGot({ is: "" }) };
}

export function LookTogether({ weakness, className = QUIET }: { weakness: Weakness | null; className?: string }) {
  const { got, ask, close } = useAsked<Look>();
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <button className={className} disabled={got.is === "busy"} onClick={() => ask(async (signal) => (await service()).solveToLookAt(weakness, signal))}>
        {got.is === "busy" ? "Picking a solve" : "Look at one of your solves together"}
      </button>
      {got.is === "none" && <span className="text-[15px] text-gray-300">None of your newest solves has two moments worth stopping at.</span>}
      {got.is === "open" && (
        <Suspense fallback={null}>
          <LookDialog record={got.value.record} look={got.value} onClose={close} />
        </Suspense>
      )}
    </div>
  );
}

export function LookAtSolve({ record, className = QUIET }: { record: SolveRecord; className?: string }) {
  const [open, setOpen] = useState(false);
  const [look, setLook] = useState<Look | null>(null);
  useEffect(() => {
    if (!open) return;
    let on = true;
    setLook(null);
    service()
      .then((s) => s.lookAt(record))
      .catch((): Look => ({ record, stops: [] }))
      .then((l) => on && setLook(l));
    return () => {
      on = false;
    };
  }, [open, record]);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        Go through this solve
      </button>
      {open && (
        <Suspense fallback={null}>
          <LookDialog record={record} look={look} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

export function LookAtChoices({ examples, className = QUIET }: { examples: ChoiceHabit["examples"]; className?: string }) {
  const { got, ask, close } = useAsked<Moment[]>();
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <button
        className={className}
        disabled={got.is === "busy"}
        onClick={() =>
          ask(async () => {
            const list = await (await service()).choiceMoments(examples);
            return list.length ? list : null;
          })
        }
      >
        See it in your own F2Ls
      </button>
      {got.is === "none" && <span className="text-[15px] text-gray-300">Those F2Ls are no longer stored.</span>}
      {got.is === "open" && (
        <Suspense fallback={null}>
          <MomentsDialog moments={got.value} onClose={close} />
        </Suspense>
      )}
    </div>
  );
}

/** "Here you took front right. Back left was ready.", one line a solve, and one button that shows them. */
export function Moments({ moments, className = QUIET }: { moments: readonly Moment[]; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!moments.length) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="moments">
      <ul className="flex max-w-prose flex-col gap-2 text-[18px] leading-snug text-gray-200">
        {moments.map((m) => (
          <li key={m.solveId}>{m.title}</li>
        ))}
      </ul>
      <button className={`${className} self-start ${className === QUIET ? "-ml-3" : ""}`} onClick={() => setOpen(true)}>
        {moments.length > 1 ? "Look at them on the cube" : "Look at it on the cube"}
      </button>
      {open && (
        <Suspense fallback={null}>
          <MomentsDialog moments={moments} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
