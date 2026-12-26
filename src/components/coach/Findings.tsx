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
        <ul className="flex flex-col gap-1 text-[15px] text-gray-400">
          {f.evidence.map((e) => (
            <li key={e}>{e}</li>
          ))}
          <li>
            It costs you about {(f.effectMs / 1000).toFixed(f.effectMs < 100 ? 2 : 1)} s a solve. From {f.n} {f.of}, {f.sure === "clear" ? "well beyond chance" : "probably not chance"}.
            {f.thumb && " What is typical is a rule of thumb."}
          </li>
        </ul>
      </More>
    </li>
  );
}

export function Findings({ findings, plan, whys }: { findings: readonly Finding[]; plan: StoredPlan | null; whys: ReadonlyMap<string, string> }) {
  // what the plan already works on is not said twice on one page. Seeing the OLL and
  // seeing the PLL are one thing to it: the solves after either ask for both.
  const said = new Set(plan?.blocks.map((b) => whys.get(practiceKey(b)) ?? b.why));
  const one = (id: string | undefined) => (id === "oll-see" || id === "pll-see" ? "see" : id);
  const trained = new Set(plan?.blocks.map((b) => one(howOf(b)?.id)));
  const others = findings.filter((f) => !said.has(f.title) && !(f.how && !f.how.name && trained.has(one(f.how.id))));
  if (!others.length) return null;
  return (
    <More label="What else costs you time">
      <ul className="flex flex-col gap-7 pt-1">
        {others.map((f) => (
          <One key={f.id} f={f} />
        ))}
      </ul>
    </More>
  );
}
