/** What hundreds of solves show: at most three sentences, each with what to do. The numbers open on request. */

import type { Finding } from "../../logic/coach/findings";
import type { StoredPlan } from "../../logic/coach/types";
import { More, Section } from "./parts";

const SHOWN = 3;

function One({ f }: { f: Finding }) {
  return (
    <li className="flex max-w-prose flex-col gap-1">
      <span className="text-lg leading-snug text-gray-100">{f.title}</span>
      <span className="text-[15px] text-gray-300">{f.action}</span>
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

export function Findings({ findings, plan, whys, solves }: { findings: readonly Finding[]; plan: StoredPlan | null; whys: ReadonlyMap<string, string>; solves: number }) {
  // what the plan already gives as its reason is not said twice on one page
  const said = new Set(plan?.blocks.map((b) => whys.get(b.skill) ?? b.why));
  const fresh = findings.filter((f) => !said.has(f.title));
  const top = fresh.slice(0, SHOWN);
  const rest = findings.filter((f) => !top.includes(f));
  return (
    <Section title="What stands out">
      {findings.length === 0 ? (
        <p className="max-w-prose text-[15px] text-gray-300">
          {solves < 40 ? "From 40 solves on, the coach looks for habits that cost you time." : `No single habit stands out in your last ${solves} solves. The plan goes by the seconds over your goal.`}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {top.map((f) => (
            <One key={f.id} f={f} />
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <More label={fresh.length > SHOWN ? `Show ${rest.length} more` : rest.length === 1 ? "Show the one today's plan already covers" : `Show the ${rest.length} today's plan already covers`}>
          <ul className="flex flex-col gap-4">
            {rest.map((f) => (
              <One key={f.id} f={f} />
            ))}
          </ul>
        </More>
      )}
    </Section>
  );
}
