/**
 * "My algorithms", the first view of My cases: for every F2L, OLL and PLL case
 * the algorithm the user's solves show (services/myAlgs), how often it was
 * used, what else they did, and the cases that never came. A pair has a line
 * for each slot, as the cube was held.
 *
 * The rows are a table with room at the right: per line its own time, a fair
 * time and the mistakes are to follow there.
 */

import { type ReactNode, useMemo, useState } from "react";
import { Dumbbell } from "lucide-react";
import { useMyAlgs } from "../../hooks/useMyAlgs";
import { type LearnedCase, type Way, setOf } from "../../logic/myAlgs/learn";
import { FILTER_WORDS, type Filter, TABS, type TabId, countsOf, linesOf, settledWords, slotWords, unseenOf, wayNote } from "../../logic/myAlgs/view";
import { getSubgroupCases } from "../../services/algGroupRegistry";
import { algorithmsVersion } from "../../services/algOverlayStore";
import { loadAlgGroup } from "../../services/algorithmStore";
import { openDrill } from "../../services/drillNav";
import { setChoosing, useWhatSolvesShow, variantOfWay } from "../../services/myAlgs";
import { openTab } from "../../services/tabNav";
import type { AlgorithmCase } from "../../types/algorithm";
import { CasePicture } from "../CasePicture";
import { QUIET, SECONDARY, choice } from "../crossTraining/ui";

const FILTERS: readonly Filter[] = ["all", "same", "open", "unseen"];

/** The sets as they are now, each read once a drawing. */
function useSets() {
  const version = algorithmsVersion();
  return useMemo(() => {
    const sets = new Map<string, Map<string, AlgorithmCase>>();
    return (group: string, subgroup?: string) => {
      const id = `${group}|${subgroup ?? ""}`;
      let set = sets.get(id);
      if (!set) sets.set(id, (set = new Map((subgroup ? getSubgroupCases(group, subgroup) : loadAlgGroup(group)).map((c) => [c.name, c]))));
      return set;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

const plain = (alg: string) => alg.replace(/[()]/g, "").replace(/\s+/g, " ").trim();

function Others({ c }: { c: LearnedCase }) {
  const [all, setAll] = useState(false);
  const others = c.ways.filter((w) => w !== c.main);
  const shown = all ? others : others.slice(0, 2);
  return (
    <div className="flex flex-col gap-0.5 text-[15px] text-gray-400">
      {shown.map((w) => (
        <span key={w.key} title={wayNote(w)}>
          <span className="tabular-nums">{w.uses}×</span> <span className="font-mono">{plain(w.alg)}</span>
        </span>
      ))}
      {others.length > shown.length && (
        <button onClick={() => setAll(true)} className="self-start min-h-8 underline underline-offset-4 hover:text-white">
          {others.length - shown.length} more
        </button>
      )}
      {c.messy > 0 && <span title="Turns that came only once: found on the spot, or a slip">{c.messy}× {others.length || c.main ? "something else" : "each time something else"}</span>}
    </div>
  );
}

function Mine({ c, kase }: { c: LearnedCase; kase?: AlgorithmCase }) {
  const w: Way | null = c.main;
  const words = [w && wayNote(w), settledWords(c)].filter(Boolean).join(". ");
  const other = kase?.byHand && c.chosen ? kase.algList.find((v) => v.isDefault && v.id !== variantOfWay(c.name, c.chosen!)) : undefined;
  return (
    <>
      <span className={`font-mono text-[15px] ${c.confidence === "sure" ? "text-gray-100 font-semibold" : "text-gray-300"}`}>{w ? plain(w.alg) : "–"}</span>
      {words && <span className="block text-[13px] text-gray-400">{words}</span>}
      {other && (
        <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-gray-400">
          You chose <span className="font-mono">{plain(other.alg)}</span> yourself.
          <button onClick={() => useWhatSolvesShow(c)} className="min-h-8 font-semibold text-gray-100 underline underline-offset-4">
            Use this one
          </button>
        </span>
      )}
    </>
  );
}

const TH = "px-2 py-2 text-left text-[13px] font-medium text-gray-400";

/** `lead`: the switch to the page's other views, which stands in the same row. */
export function MyAlgsView({ lead }: { lead: ReactNode }) {
  const { ready, done, total, cases, unplaced, choosing } = useMyAlgs();
  const [tab, setTab] = useState<TabId>("f2l");
  const [filter, setFilter] = useState<Filter>("all");
  const sets = useSets();
  const names = useMemo(() => [...sets(tab, tab === "f2l" ? "front-right" : undefined).keys()], [sets, tab]);
  const list = useMemo(() => [...cases.values()], [cases]);
  const counts = useMemo(() => countsOf(list, tab, names, unplaced), [list, tab, names, unplaced]);
  const rows = useMemo(() => linesOf(list, tab, filter), [list, tab, filter]);
  const unseen = filter === "unseen" ? unseenOf(list, tab, names, unplaced) : [];
  const pairs = tab === "f2l";
  const lost = [...unplaced.values()].reduce((a, b) => a + b, 0);

  const drill = (c: LearnedCase, kase?: AlgorithmCase) => {
    const id = c.main && variantOfWay(c.name, c.main);
    openDrill({ ...setOf(c), caseName: c.name, variantId: kase?.algList.some((v) => v.id === id) ? id! : undefined });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {lead}
        <div className="flex gap-1">
          {TABS.map((t) => (
            <button key={t.id} aria-pressed={tab === t.id} onClick={() => setTab(t.id)} className={choice(tab === t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <label className="flex min-h-10 items-center gap-2 text-[15px] text-gray-300 cursor-pointer sm:ml-auto" title="Drills, hints and the algorithms list then show the one you use. A choice of your own always stays.">
          <input type="checkbox" checked={choosing} onChange={(e) => setChoosing(e.target.checked)} className="size-5 cursor-pointer" style={{ accentColor: "var(--accent)" }} />
          Use mine everywhere in the app
        </label>
      </div>

      {!list.length ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-[18px] text-gray-300 tabular-nums">{!ready ? (total ? `${done} of ${total} solves read.` : "") : total ? "No algorithm could be made out in your solves yet." : "Your algorithms are read from your solves. There are none yet."}</p>
          {ready && (
            <button onClick={() => openTab("solve")} className={SECONDARY}>
              Go to Solve
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
            {FILTERS.map((f) => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={`${QUIET} ${filter === f ? "!text-white bg-white/[0.08]" : ""}`}>
                {FILTER_WORDS[f]} <span className="tabular-nums text-gray-400">{counts[f]}</span>
              </button>
            ))}
            <span className="px-3 text-[13px] text-gray-400 tabular-nums sm:ml-auto">
              {ready ? `From ${total} solves` : `${done} of ${total} solves read`}
              {pairs && lost > 0 && `. ${lost} pairs were solved without the gyroscope: their slot is not known`}
            </span>
          </div>

          {filter === "unseen" ? (
            unseen.length ? (
              <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))" }}>
                {unseen.map((name) => (
                  <button key={name} onClick={() => openDrill({ group: tab, subgroup: pairs ? "front-right" : undefined, caseName: name })} className="flex flex-col items-center gap-1 rounded-lg p-2 text-[15px] text-gray-300 hover:bg-white/[0.06] cursor-pointer" title="Practise it">
                    <CasePicture group={tab} subgroup={pairs ? "front-right" : undefined} kase={sets(tab, pairs ? "front-right" : undefined).get(name)} className="size-16" />
                    {name}
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-10 text-center text-[18px] text-gray-300">Every case has come up.</p>
            )
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-[18px] text-gray-300">No case here.</p>
          ) : (
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH} colSpan={2}>Case</th>
                  {pairs && <th className={`${TH} hidden sm:table-cell`}>Slot</th>}
                  <th className={TH}>What you do</th>
                  <th className={`${TH} text-right`}>Used</th>
                  <th className={`${TH} hidden md:table-cell md:pl-8`}>Also</th>
                  <th className={TH} />
                </tr>
              </thead>
              {rows.map((r) => {
                const first = setOf(r.lines[0]);
                return (
                  <tbody key={`${r.kind}|${r.name}`} className="border-t border-white/[0.06]">
                    {r.lines.map((c, i) => {
                      const { group, subgroup } = setOf(c);
                      const kase = sets(group, subgroup).get(c.name);
                      return (
                        <tr key={c.id} className="align-top">
                          {i === 0 && (
                            <>
                              <td rowSpan={r.lines.length} className="w-14 py-1.5 pl-1">
                                <CasePicture {...first} kase={sets(first.group, first.subgroup).get(r.name)} />
                              </td>
                              <td rowSpan={r.lines.length} className="px-2 py-2.5 text-[15px] font-semibold text-gray-100 sm:whitespace-nowrap">
                                {r.name}
                              </td>
                            </>
                          )}
                          {pairs && <td className="hidden sm:table-cell px-2 py-2.5 text-[15px] text-gray-400 whitespace-nowrap">{slotWords(c)}</td>}
                          <td className="px-2 py-2.5">
                            {pairs && <span className="block text-[13px] text-gray-400 sm:hidden">{slotWords(c)}</span>}
                            <Mine c={c} kase={kase} />
                            <div className="md:hidden">
                              <Others c={c} />
                            </div>
                          </td>
                          <td className="px-2 py-2.5 text-right text-[15px] text-gray-300 tabular-nums whitespace-nowrap">
                            {c.main?.uses ?? 0} of {c.seen}
                          </td>
                          <td className="hidden md:table-cell px-2 py-2.5 md:pl-8">
                            <Others c={c} />
                          </td>
                          <td className="w-10 py-0.5">
                            <button onClick={() => drill(c, kase)} className={`${QUIET} w-10 px-0`} title="Practise it" aria-label={`Practise ${c.name} ${slotWords(c)}`}>
                              <Dumbbell size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          )}
        </>
      )}
    </>
  );
}
