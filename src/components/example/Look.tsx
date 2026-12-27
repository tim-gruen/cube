/**
 * The ways into looking at a solve together (LookDialog). Light: the dialog
 * and the cube are loaded, and anything worked out, only after the click.
 *
 *   <LookTogether weakness={block} />   today's subject in up to three of the newest
 *                                       solves; nothing where it has no moment
 *   <LookAtSolve record={r} />          this one, beginning with its takeaway
 *   <LookAtChoices examples={…} />      pairs passed over
 *   <Moments moments={…} />             for a page that asked services/exampleSolve
 *                                       `momentsFor` itself: the list, dearest thing first
 *   <GoodSolve />                       what went well lately and why, or nothing
 */

import { Suspense, lazy, useEffect, useRef, useState } from "react";
import type { SolveRecord } from "../../types/solve";
import type { ChoiceHabit } from "../../logic/example/choiceHabit";
import { hasMoments } from "../../logic/example/wanted";
import type { Takeaway } from "../../logic/insights/takeaway";
import { solveTitle } from "../../logic/example/words";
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
  const { got, ask, close } = useAsked<Moment[]>();
  if (!weakness || !hasMoments(weakness)) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <button className={className} disabled={got.is === "busy"} onClick={() =>
          ask(async (signal) => {
            const list = await (await service()).momentsFor(weakness, { signal });
            return list.length ? list : null;
          })
        }
      >
        {got.is === "busy" ? "Going through your solves" : "Go through it in your solves"}
      </button>
      {got.is === "none" && <span className="text-[15px] text-gray-300">Your newest solves do not show it clearly.</span>}
      {got.is === "open" && (
        <Suspense fallback={null}>
          <MomentsDialog moments={got.value} onClose={close} />
        </Suspense>
      )}
    </div>
  );
}

/** `takeaway`: what the page says about the solve. It is the first moment. */
export function LookAtSolve({ record, takeaway = null, className = QUIET }: { record: SolveRecord; takeaway?: Takeaway | null; className?: string }) {
  const [open, setOpen] = useState(false);
  const [look, setLook] = useState<Look | null>(null);
  useEffect(() => {
    if (!open) return;
    let on = true;
    setLook(null);
    service()
      .then((s) => s.lookAt(record, takeaway))
      .catch((): Look => ({ record, stops: [] }))
      .then((l) => on && setLook(l));
    return () => {
      on = false;
    };
  // what it opened with stays, also when the page has read more meanwhile
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        Go through F2Ls of yours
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
        {moments.length > 1 ? "Go through them" : "Go through it"}
      </button>
      {open && (
        <Suspense fallback={null}>
          <MomentsDialog moments={moments} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}

/** Now and then: what went well in one of the newest solves, and why. Looked for when it is shown; nothing found, nothing said. */
export function GoodSolve() {
  const [good, setGood] = useState<Moment | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const call = new AbortController();
    service()
      .then((s) => s.goodSolve(call.signal))
      .then(
        (m) => !call.signal.aborted && setGood(m),
        () => undefined
      );
    return () => call.abort();
  }, []);
  if (!good) return null;
  return (
    <section className="flex flex-col gap-1" data-testid="good-solve">
      <h2 className="text-[22px] font-semibold leading-snug text-white">This went well</h2>
      <p className="max-w-prose text-[18px] leading-snug text-pretty text-gray-200">
        {good.title} {good.text}
      </p>
      {good.timeMs !== null && <p className="text-[15px] text-gray-400">{solveTitle(good.at, good.timeMs)}</p>}
      <button className={`${QUIET} -ml-3 self-start`} onClick={() => setOpen(true)}>
        Go through it
      </button>
      {open && (
        <Suspense fallback={null}>
          <MomentsDialog moments={[good]} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </section>
  );
}
