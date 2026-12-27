/**
 * What a check-up found, to be understood in ten seconds: a sentence, the four
 * skills against the goal in one drawing, one thing to practise and its button.
 */

import { type Checkup, type Estimate, SKILLS } from "../../logic/checkup/types";
import { AGAIN_DAYS, comparedWith, over } from "../../logic/checkup/verdict";
import { SKILL_LABEL, because, changeText, headline, reason } from "../../logic/checkup/words";
import { howTo } from "../../logic/practice/howTo";
import { openTab } from "../../services/tabNav";
import { More, PRIMARY, QUIET } from "../coach/parts";
import { PracticeButton } from "../practice/HowTo";
import { Named } from "../practice/Named";

const s1 = (ms: number) => (ms / 1000).toFixed(1);
const dateText = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
/** 95 % of chance. */
const CHANCE = 1.96;

function overText(e: Estimate): string {
  const d = Math.round(over(e) / 100) / 10;
  return d === 0 ? "at the goal" : `${Math.abs(d).toFixed(1)} s ${d > 0 ? "over" : "under"}`;
}

/** Seconds over (right of the goal) or under it, all on one scale; the thin line is how far chance may be off. */
function Skills({ c }: { c: Checkup }) {
  const ends = SKILLS.flatMap((s) => [-1, 1].map((sign) => over(c.skills[s]) + sign * CHANCE * c.skills[s].se));
  const lo = Math.min(0, ...ends);
  const span = Math.max(1000, ...ends) - lo;
  const part = (ms: number) => `${(ms / span) * 100}%`;
  return (
    <figure className="flex flex-col gap-3" data-testid="skills">
      <ul className="flex flex-col gap-3">
        {SKILLS.map((s) => {
          const e = c.skills[s];
          const o = over(e);
          const on = c.limit === s || (c.limit === "eyes" && s !== "hands" && o > 0);
          const ink = on ? "font-semibold text-white" : "text-gray-300";
          return (
            <li key={s} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 text-[18px] tabular-nums sm:grid-cols-[12rem_1fr_7rem]">
              <span className={ink}>{SKILL_LABEL[s]}</span>
              <span className={`text-right sm:order-3 ${ink}`}>{overText(e)}</span>
              <span className="relative col-span-2 h-7 sm:order-2 sm:col-span-1" aria-hidden>
                <span
                  className={`absolute inset-y-1.5 ${o > 0 ? "rounded-r" : "rounded-l"} ${on ? "" : "bg-gray-600"}`}
                  style={{ left: part(Math.min(0, o) - lo), width: part(Math.abs(o)), background: on ? "var(--insight-slow)" : undefined }}
                />
                <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-gray-300" style={{ left: part(o - CHANCE * e.se - lo), width: part(2 * CHANCE * e.se) }} />
                <span className="absolute -inset-y-1.5 w-0.5 bg-gray-100" style={{ left: part(-lo) }} />
              </span>
            </li>
          );
        })}
      </ul>
      <figcaption className="max-w-prose text-[15px] text-gray-400">
        Seconds in a solve. The upright line is what sub-{c.level} allows. The thin lines show how far chance may be off.
      </figcaption>
    </figure>
  );
}

export function Outcome({ c, before, onAgain }: { c: Checkup; before: Checkup | null; onAgain: () => void }) {
  const why = reason(c);
  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 pt-4 pb-10 sm:px-8" data-testid="outcome" data-limit={String(c.limit)}>
      <div className="flex flex-col gap-3">
        <h1 className="text-[28px] font-semibold leading-tight text-white"><Named>{headline(c)}</Named></h1>
        <p className="max-w-prose text-[22px] leading-snug text-gray-200"><Named>{because(c)}</Named></p>
        {why && <p className="max-w-prose text-[18px] text-gray-300"><Named>{why}</Named></p>}
      </div>
      <div className="flex flex-col items-start gap-3">
        {c.how ? (
          <>
            <p className="max-w-prose text-[18px] text-gray-200"><Named>{howTo(c.how).cue}</Named></p>
            <PracticeButton how={c.how} why={headline(c)} className={PRIMARY} />
          </>
        ) : (
          <button className={PRIMARY} onClick={() => openTab("coach")}>
            Go on with today's plan
          </button>
        )}
      </div>
      <Skills c={c} />
      {before && <p className="max-w-prose text-[18px] text-gray-200">{changeText(comparedWith(c, before), dateText(before.at))}</p>}
      <div className="flex flex-col gap-1">
        <More label="How this was measured">
          <p className="max-w-prose text-[15px] text-gray-300">
            What your hands can do comes from crosses planned without a clock and F2Ls you knew by heart, and from how fast you turn OLL and PLL in solves. What a solve takes comes from your {c.solves}{" "}
            newest solves. The difference is seeing. What sub-{c.level} allows is a rule of thumb.
          </p>
          <ul className="text-[15px] tabular-nums text-gray-300">
            {SKILLS.map((s) => (
              <li key={s}>
                {SKILL_LABEL[s]}: {s1(c.skills[s].ms)} s, sub-{c.level} allows {s1(c.skills[s].goalMs)} s
              </li>
            ))}
          </ul>
        </More>
        <p className="text-[15px] text-gray-400">
          Done on {dateText(c.at)}. Do it again from {dateText(c.at + AGAIN_DAYS * 86_400_000)} on, to see what practice has changed.
        </p>
        <button className={`${QUIET} -ml-3 self-start font-normal`} onClick={onAgain}>
          Do it again now
        </button>
      </div>
    </main>
  );
}
