/**
 * What hundreds of solves show besides the weakness of today's plan: what
 * happens, one button that practises it, and how, on request. Closed at first:
 * the plan is what to do now, and a second list of advice beside it would ask
 * to be done as well.
 */

import type { Finding } from "../../logic/coach/findings";
import type { StoredPlan } from "../../logic/coach/types";
import { howOf, practiceKey } from "../../logic/practice/howTo";
import { HowTo, PracticeButton } from "../practice/HowTo";
import { More } from "./parts";

/** To be read in passing: what was seen, what it costs, how sure that is. */
function basis(f: Finding): string {
  const cost = f.effectMs < 50 ? "less than 0.1 s" : `about ${(f.effectMs / 1000).toFixed(1)} s`;
  const chance = f.sure === "clear" ? "hardly" : "probably not";
  // (how often a case came up is in what was seen)
  const from = f.of === "times seen" ? `and is ${chance} chance.` : `a solve. This comes from ${f.n} ${f.of} and is ${chance} chance.`;
  return [...f.evidence, f.of === "times seen" ? `It costs you ${cost} a solve ${from}` : `It costs you ${cost} ${from}`, ...(f.thumb ? ["What is typical is a rule of thumb."] : [])].join(" ");
}

function One({ f }: { f: Finding }) {
  return (
    <li className="flex max-w-prose flex-col gap-1">
      <span className="text-lg leading-snug text-gray-100">{f.title}</span>
      {f.skill && f.how && (
        <div className="mt-1">
          <PracticeButton how={f.how} why={f.title} part={f.part} />
        </div>
      )}
      {f.how && <HowTo how={f.how} />}
      <More label="What this is based on">
        <p className="text-[15px] leading-normal text-gray-400">{basis(f)}</p>
      </More>
    </li>
  );
}

export const FindingList = ({ findings }: { findings: readonly Finding[] }) => (
  <ul className="flex flex-col gap-7 pt-1">
    {findings.map((f) => (
      <One key={f.id} f={f} />
    ))}
  </ul>
);

/** Nothing left to add is worth saying too: more advice would not help. */
export function Findings({ findings, plan, whys }: { findings: readonly Finding[]; plan: StoredPlan | null; whys: ReadonlyMap<string, string> }) {
  // what the plan already works on is not said twice on one page. Seeing the OLL and
  // seeing the PLL are one thing to it: the solves after either ask for both.
  const said = new Set(plan?.blocks.map((b) => whys.get(practiceKey(b)) ?? b.why));
  const one = (id: string | undefined) => (id === "oll-see" || id === "pll-see" || id === "oll-before" || id === "pll-before" ? "see" : id);
  const trained = new Set(plan?.blocks.map((b) => one(howOf(b)?.id)));
  const others = findings.filter((f) => !said.has(f.title) && !(f.how && (!f.how.name || one(f.how.id) === "see") && trained.has(one(f.how.id))));
  if (!others.length) return plan ? <p className="py-2 text-[15px] text-gray-400">Nothing else costs you much. Stay with today's plan.</p> : null;
  return (
    <More label="What else costs you time">
      <FindingList findings={others} />
    </More>
  );
}
