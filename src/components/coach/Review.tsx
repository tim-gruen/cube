/**
 * Looking back. `Week`, always there: the week in a sentence or two, and
 * whether the latest practice shows in the solves, once that can be said. On
 * request (`LookBack`): each thing practised with its before and after, and
 * the average over all solves. A difference the noise explains is called that.
 *
 * One statement about progress: the week against the four before it. The pace
 * over sixty days is another question with another number (seconds a week),
 * and side by side the two read as a contradiction; it speaks only when the
 * week has too few solves to say anything.
 */

import type { Progress } from "../../logic/coach/goal";
import { MIN_SIDE, type Practised, type Week as WeekData } from "../../logic/coach/review";
import { PART_PHRASE } from "../../logic/coach/types";
import { AverageChart } from "./AverageChart";
import { More, Section } from "./parts";

const s1 = (ms: number) => `${Math.abs(ms / 1000).toFixed(1)} s`;
const s2 = (ms: number) => `${Math.abs(ms / 1000).toFixed(2)} s`;
const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

function weekText(w: WeekData): string {
  if (!w.total) {
    if (w.solves >= 20) return `${w.solves} solves. In a week there is something to compare them with.`;
    return `${w.solves} ${w.solves === 1 ? "solve" : "solves"}. From 20 a week on, this says what got better.`;
  }
  const { diff, lo, hi } = w.total;
  const than = "than in the four weeks before";
  const head = hi < 0 ? `You were ${s1(diff)} faster ${than}, over ${w.solves} solves.` : lo > 0 ? `You were ${s1(diff)} slower ${than}, over ${w.solves} solves.` : `${w.solves} solves, about as fast as in the four weeks before. The difference is within the noise.`;
  const better = w.better.length ? ` Better: ${list(w.better.slice(0, 3).map((p) => PART_PHRASE[p.id]))}.` : "";
  const worse = w.worse.length ? ` Slower: ${list(w.worse.slice(0, 3).map((p) => PART_PHRASE[p.id]))}.` : "";
  return head + better + worse;
}

function practisedText(p: Practised): string {
  if (p.verdict === "wait") {
    if (p.nBefore < MIN_SIDE) return "There are not enough solves with it from before to compare with.";
    const more = MIN_SIDE - p.nAfter;
    return `${more} more timed ${more === 1 ? "solve" : "solves"} with it, then you see here whether it helped.`;
  }
  const numbers = `${s2(p.before!)} before, ${s2(p.after!)} since, in ${p.nBefore} and ${p.nAfter} timed solves.`;
  if (p.verdict === "noise") return `${numbers} The difference is within the noise.`;
  return `${numbers} ${p.verdict === "faster" ? "Faster" : "Slower"} by ${s1(p.change!.diff)}, beyond the noise.`;
}

function paceText(progress: Progress): string {
  const p = progress.pace;
  if (p.kind === "unknown") return "";
  const range = `between ${s2(Math.min(Math.abs(p.lo), Math.abs(p.hi)))} and ${s2(Math.max(Math.abs(p.lo), Math.abs(p.hi)))} a week`;
  if (p.kind === "faster") return `You are getting faster, by ${range}.`;
  if (p.kind === "slower") return `You are getting slower, by ${range}.`;
  return "Over the last weeks there is no clear direction.";
}

export function Week({ week, practised }: { week: WeekData; practised: readonly Practised[] }) {
  const told = practised.find((p) => p.verdict !== "wait");
  return (
    <Section title="Last seven days">
      <div className="flex max-w-prose flex-col gap-1 text-[15px] text-gray-300">
        <p>{weekText(week)}</p>
        {told && (
          <p className="tabular-nums">
            What you practised: {told.name[0].toLowerCase() + told.name.slice(1)}. {practisedText(told)}
          </p>
        )}
      </div>
    </Section>
  );
}

export function LookBack({ week, practised, progress, times, level, overMs }: { week: WeekData | null; practised: readonly Practised[]; progress: Progress; times: readonly { at: number; ms: number }[]; level: number; overMs: number }) {
  const best = [
    ["Average of 5", progress.ao5],
    ["Average of 12", progress.ao12],
    ["Average of 100", progress.ao100],
  ] as const;
  const pace = week?.total ? "" : paceText(progress);
  return (
    <>
      {practised.length > 0 && (
        <More label="Did practice help?">
          <ul className="flex max-w-prose flex-col gap-4">
            {practised.slice(0, 4).map((p) => (
              <li key={p.skill} className="flex flex-col gap-0.5">
                <span className="text-lg text-gray-100">{p.name}</span>
                <span className="text-[15px] tabular-nums text-gray-300">{practisedText(p)}</span>
                {p.restMs !== null && p.verdict !== "noise" && (
                  <span className="text-[15px] tabular-nums text-gray-400">
                    {Math.abs(p.restMs) < 50 ? "The rest of the solve stayed the same." : `The rest of the solve got ${s1(p.restMs)} ${p.restMs < 0 ? "faster" : "slower"} meanwhile.`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </More>
      )}
      {times.length >= 25 && (
        <More label="Your average over time">
          <AverageChart times={times} goalMs={level * 1000} overMs={overMs} />
          {pace && <p className="text-[15px] text-gray-300">{pace}</p>}
          <table className="self-start text-[13px] tabular-nums text-gray-300">
            <thead>
              <tr className="text-right text-gray-400">
                <th className="py-1 pr-6 text-left font-normal">Seconds</th>
                <th className="px-3 py-1 font-normal">Best</th>
                <th className="px-3 py-1 font-normal">Now</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-1 pr-6">Single</td>
                <td className="px-3 py-1 text-right">{progress.single === null ? "" : (progress.single / 1000).toFixed(2)}</td>
                <td />
              </tr>
              {best
                .filter(([, a]) => a.best !== null)
                .map(([label, a]) => (
                  <tr key={label}>
                    <td className="py-1 pr-6">{label}</td>
                    <td className="px-3 py-1 text-right">{(a.best! / 1000).toFixed(2)}</td>
                    <td className="px-3 py-1 text-right">{(a.now! / 1000).toFixed(2)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </More>
      )}
    </>
  );
}
