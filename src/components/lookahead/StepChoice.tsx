/** The three steps of the drill, always to be chosen by hand. `small`: beside the scramble, names only. */

import { STEPS, type Step, STEP_NAME } from "../../logic/lookahead/steps";
import { STEP_LINE } from "../../logic/lookahead/words";

export function StepChoice({ step, onStep, small = false }: { step: Step; onStep: (step: Step) => void; small?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Step" className={small ? "-mx-3 flex flex-wrap" : "-mx-3 flex flex-col gap-1"}>
      {STEPS.map((s) => {
        const on = s === step;
        return (
          <button
            key={s}
            role="radio"
            aria-checked={on}
            onClick={() => !on && onStep(s)}
            className={small ? `min-h-10 rounded-lg px-3 text-[15px] ${on ? "bg-white/10 font-semibold text-white" : "text-gray-400 hover:text-white"}` : `flex max-w-xl items-baseline gap-4 rounded-lg px-3 py-2 text-left ${on ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"}`}
          >
            {small ? (
              STEP_NAME[s]
            ) : (
              <>
                <span aria-hidden className={`size-4 shrink-0 translate-y-0.5 rounded-full border-2 ${on ? "border-gray-100 bg-gray-100 shadow-[inset_0_0_0_2px_var(--color-gray-900)]" : "border-gray-500"}`} />
                <span className="flex flex-col">
                  <span className={`text-[22px] leading-snug ${on ? "font-semibold text-white" : "text-gray-200"}`}>{STEP_NAME[s]}</span>
                  {on && <span className="text-[15px] text-gray-400">{STEP_LINE[s]}</span>}
                </span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
