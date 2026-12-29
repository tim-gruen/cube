/**
 * "My algorithms", the first view of My cases: for every F2L, OLL and PLL case
 * the algorithm the user's solves show (services/myAlgs), how often it was
 * used, what else they did, and the cases that never came. A pair has a line
 * for each slot, as the cube was held.
 *
 * Per case also what it costs (logic/myAlgs/costs): the usual time, a fair one
 * and how often it went wrong, a pair's slots together. The three dearest stand
 * on top, a sentence and a button each.
 */

import { type ReactNode, useMemo, useState } from "react";
import { Dumbbell } from "lucide-react";
import { useMyAlgs } from "../../hooks/useMyAlgs";
import { getDefaultVariant } from "../../logic/algGroupConfig";
import { type AlgCost, costId } from "../../logic/myAlgs/costs";
import { type LearnedCase, type Way, setOf } from "../../logic/myAlgs/learn";
import { type CostCells, FILTER_WORDS, type Filter, TABS, type TabId, costCells, costSentence, countsOf, dearest, goesWrong, lineOfCost, linesOf, settledWords, slotWords, unseenOf, wayNote } from "../../logic/myAlgs/view";
import { getSubgroupCases } from "../../services/algGroupRegistry";
import { algorithmsVersion } from "../../services/algOverlayStore";
import { loadAlgGroup } from "../../services/algorithmStore";
import { openDrill } from "../../services/drillNav";
import { setChoosing, useWhatSolvesShow, variantOfWay } from "../../services/myAlgs";
import { openTab } from "../../services/tabNav";
import type { AlgorithmCase } from "../../types/algorithm";
import { CasePicture } from "../CasePicture";
import { QUIET, SECONDARY, SELECT, choice } from "../crossTraining/ui";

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
      {c.messy > 0 && <span title="Turns that came only once: found on the spot, or a slip">{c.messy}× {others.length || c.main || c.wrong ? "something else" : "each time something else"}</span>}
    </div>
  );
}

function Mine({ c, kase }: { c: LearnedCase; kase?: AlgorithmCase }) {
  const w: Way | null = c.main;
  const words = [w && wayNote(w), settledWords(c)].filter(Boolean).join(". ");
  const other = kase?.byHand && c.chosen ? kase.algList.find((v) => v.isDefault && v.id !== variantOfWay(c.name, c.chosen!)) : undefined;
  const right = goesWrong(c) && kase ? getDefaultVariant(kase)?.alg : undefined;
  return (
    <>
      <span className={`font-mono text-[15px] ${c.confidence === "sure" ? "text-gray-100 font-semibold" : "text-gray-300"}`}>{w ? plain(w.alg) : right ? plain(right) : "–"}</span>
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

const slowColour = { color: "var(--insight-slow)" };
/** A number, and in colour with a word under it when there is something to do about it. */
function Marked({ text, word, on }: { text: string; word: string; on: boolean }) {
  return on ? (
    <span className="font-semibold" style={slowColour}>
      {text}
      <span className="block text-[13px]">{word}</span>
    </span>
  ) : (
    <>{text}</>
  );
}
/** On a phone, under the algorithm. */
function CostLine({ cells }: { cells: CostCells | null }) {
  if (!cells || !(cells.usual || cells.wrong || cells.late)) return null;
  return (
    <span className="block text-[13px] text-gray-300 tabular-nums md:hidden">
      {cells.usual && (
        <>
          <span style={cells.slow ? slowColour : undefined}>{cells.usual}{cells.slow && ", slow"}</span>, fair {cells.fair}.{" "}
        </>
      )}
      {cells.late && <span style={slowColour}>{cells.late[0].toUpperCase() + cells.late.slice(1)}. </span>}
      {cells.wrong && <span style={cells.failing ? slowColour : undefined}>Went wrong {cells.wrong}.</span>}
    </span>
  );
}

const TH = "px-2 py-2 text-left text-[13px] font-medium text-gray-400";

/** `lead`: the switch to the page's other views, which stands in the same row. */
export function MyAlgsView({ lead }: { lead: ReactNode }) {
  const { ready, done, total, cases, unplaced, choosing, costs, costsDone } = useMyAlgs();
  const [byCost, setByCost] = useState(true);
  const [tab, setTab] = useState<TabId>("f2l");
  const [filter, setFilter] = useState<Filter>("all");
  const sets = useSets();
  const names = useMemo(() => [...sets(tab, tab === "f2l" ? "front-right" : undefined).keys()], [sets, tab]);
  const list = useMemo(() => [...cases.values()], [cases]);
  const counts = useMemo(() => countsOf(list, tab, names, unplaced), [list, tab, names, unplaced]);
  const rows = useMemo(() => linesOf(list, tab, filter, byCost ? costs : null), [list, tab, filter, byCost, costs]);
  const unseen = filter === "unseen" ? unseenOf(list, tab, names, unplaced) : [];
  const pairs = tab === "f2l";
  const lost = [...unplaced.values()].reduce((a, b) => a + b, 0);

  const drill = (c: LearnedCase, kase?: AlgorithmCase) => {
    const id = c.main && variantOfWay(c.name, c.main);
    openDrill({ ...setOf(c), caseName: c.name, variantId: kase?.algList.some((v) => v.id === id) ? id! : undefined });
  };

  /** The dearest cases, with the algorithm that is practised for each. */
  const top = (costs ? dearest(costs) : []).flatMap((cost: AlgCost) => {
    const c = lineOfCost(cases, cost);
    if (!c) return [];
    const { group, subgroup } = setOf(c);
    const kase = sets(group, subgroup).get(c.name);
    const id = c.main && variantOfWay(c.name, c.main);
    const variant = kase && (kase.algList.find((v) => v.id === id) ?? getDefaultVariant(kase));
    if (!variant) return [];
    const { text, at } = costSentence(cost, variant.alg);
    const open = () => openDrill({ group, subgroup, caseName: c.name, variantId: variant.id, ...(at !== undefined && { exercise: "part" as const, at }) });
    return [{ id: costId(cost), group, subgroup, kase, text, open }];
  });

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {lead}
      </div>
      {list.length > 0 && (top.length > 0 || !costs) && (
        <section aria-label="What costs you the most">
          <h2 className="text-[15px] font-semibold text-gray-100">What costs you the most</h2>
          {top.length ? (
            <ul className="mt-2 grid gap-2 md:grid-cols-3">
              {top.map((t) => (
                <li key={t.id} className="flex items-center gap-3 rounded-lg bg-white/[0.04] p-2 pr-3">
                  <CasePicture group={t.group} subgroup={t.subgroup} kase={t.kase} />
                  <p className="min-w-0 flex-1 text-[15px] leading-snug text-gray-200">{t.text}</p>
                  <button onClick={t.open} className={`${SECONDARY} shrink-0 !px-3`}>
                    Practise
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[15px] text-gray-400 tabular-nums">{costsDone < total ? `${costsDone} of ${total} solves read for it.` : "Almost there."}</p>
          )}
        </section>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
            {filter !== "unseen" && costs && (
              <select value={byCost ? "cost" : "case"} onChange={(e) => setByCost(e.target.value === "cost")} aria-label="Order" className={SELECT}>
                <option value="cost">Costs you most first</option>
                <option value="case">In the order of the cases</option>
              </select>
            )}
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
                  <th className={`${TH} hidden md:table-cell !text-right`} title="From the first turn to the last, the middle one of your times">Usual time</th>
                  <th className={`${TH} hidden md:table-cell !text-right`} title="What these turns would take you if they went like those of your other algorithms: an estimate">Fair time</th>
                  <th className={`${TH} hidden md:table-cell !text-right`} title={pairs ? "Turns taken back, or a pair put in wrong; all four slots together" : "Taken back, begun again, or another algorithm first"}>Went wrong</th>
                  <th className={`${TH} hidden md:table-cell md:pl-8`}>Also</th>
                  <th className={TH} />
                </tr>
              </thead>
              {rows.map((r) => {
                const first = setOf(r.lines[0]);
                const cells = costCells(costs?.get(`${r.kind}|${r.name}`), r.lines[0].main);
                const cost = "hidden md:table-cell px-2 py-2.5 text-right text-[15px] text-gray-300 tabular-nums whitespace-nowrap";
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
                            {i === 0 && <CostLine cells={cells} />}
                            <div className="md:hidden">
                              <Others c={c} />
                            </div>
                          </td>
                          <td className="px-2 py-2.5 text-right text-[15px] text-gray-300 tabular-nums whitespace-nowrap">
                            {c.main?.uses ?? 0} of {c.seen}
                          </td>
                          {i === 0 && (
                            <>
                              <td rowSpan={r.lines.length} className={cost}>{cells && <Marked text={cells.usual} word="slow" on={cells.slow} />}{cells?.late && <span className="block text-[13px] font-semibold" style={slowColour}>{cells.late}</span>}</td>
                              <td rowSpan={r.lines.length} className={`${cost} !text-gray-400`}>{cells?.fair}</td>
                              <td rowSpan={r.lines.length} className={cost}>{cells && <Marked text={cells.wrong} word="often" on={cells.failing} />}</td>
                            </>
                          )}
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
