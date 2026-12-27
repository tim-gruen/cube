/**
 * "See it without the stops": an F2L of the user's at their own speed, the
 * next pair in colour as soon as the one before only has to go in (DemoDialog,
 * loaded on the click).
 *
 *   <WithoutStops of={record or try} />   the button, and the dialog it opens
 *   useWithoutStops()                     for a dialog that makes way for it
 */

import { type ReactNode, Suspense, lazy, useEffect, useRef } from "react";
import type { Shown } from "../../services/exampleSolve";
import type { SolveRecord } from "../../types/solve";
import type { TrainerAttempt } from "../../types/trainer";
import { QUIET } from "../coach/parts";
import { useAsked } from "./useAsked";

const DemoDialog = lazy(() => import("./DemoDialog").then((m) => ({ default: m.DemoDialog })));

/** A solve, a try of the lookahead drill, or the id of one of them. */
export type AnF2l = SolveRecord | TrainerAttempt | { solveId: string };

export function useWithoutStops(): { dialog: ReactNode; is: "" | "busy" | "none" | "open"; open: (of: AnF2l) => void } {
  const { got, ask, close } = useAsked<Shown>();
  return {
    is: got.is,
    open: (of) => ask(async () => (await import("../../services/exampleSolve")).demoFor(of)),
    dialog: got.is === "open" && (
      <Suspense fallback={null}>
        <DemoDialog shown={got.value} onClose={close} />
      </Suspense>
    ),
  };
}

export function WithoutStopsButton({ is, onClick, className = QUIET }: { is: string; onClick: () => void; className?: string }) {
  return (
    <>
      <button className={className} disabled={is === "busy"} onClick={onClick}>
        {is === "busy" ? "Working it out" : "See it without the stops"}
      </button>
      {is === "none" && <span className="text-[15px] text-gray-300">This F2L cannot be shown.</span>}
    </>
  );
}

/** `asked`: counts up when it is asked for with the cube. */
export function WithoutStops({ of, asked = 0, className }: { of: AnF2l; asked?: number; className?: string }) {
  const demo = useWithoutStops();
  const open = useRef(() => {});
  open.current = () => demo.is !== "open" && demo.is !== "busy" && demo.open(of);
  const seen = useRef(asked);
  useEffect(() => {
    if (seen.current !== asked) open.current();
    seen.current = asked;
  }, [asked]);
  return (
    <>
      <WithoutStopsButton is={demo.is} onClick={() => open.current()} className={className} />
      {demo.dialog}
    </>
  );
}
