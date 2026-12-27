/** What stands out over many tries (logic/crossTraining/habits): each with the way to practise it. */

import type { Habit } from "../../logic/crossTraining/habits";
import { howTo } from "../../logic/practice/howTo";
import { Named } from "../practice/Named";
import { HowTo } from "../practice/HowTo";

export function Habits({ habits, tries }: { habits: readonly Habit[]; tries?: number }) {
  return (
    <section aria-label="What stands out" data-testid="habits" className="flex flex-col gap-4">
      <h2 className="text-[18px] font-semibold text-white">{tries ? `What stands out in your last ${tries} tries` : "What stands out in your last tries"}</h2>
      {habits.map((h) => (
        <div key={h.id} className="max-w-[52ch]">
          <p className="text-[18px] leading-snug text-gray-200"><Named>{h.text}</Named></p>
          <p className="text-[18px] leading-snug text-gray-200 mt-1"><Named>{howTo(h.how).cue}</Named></p>
          <HowTo how={h.how} planned />
        </div>
      ))}
    </section>
  );
}
