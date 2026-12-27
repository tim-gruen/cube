/**
 * VerdictCards — the solve against the user's own earlier ones, under the
 * takeaway (which says what to do): what went better, then what went worse,
 * each with its evidence, "Show me" (the replay plays that moment) and the
 * matching trainer. The headline only when there is no row. Items the caps
 * cut are behind "Show n more".
 *
 * Read-only (a shared solve): no headline and no Train — only what the
 * solve shows by itself (mistakes) and Show me.
 */

import { useState } from "react";
import { Play } from "lucide-react";
import type { Verdict, VerdictItem } from "../../logic/insights/types";
import { type VerdictRest, ordinal, sec } from "../../logic/insights/verdict";
import { Named } from "../practice/Named";

interface VerdictCardsProps {
  verdict: Verdict;
  /** The items the caps left out and the focus item (the analysis shows them all). */
  rest?: VerdictRest | null;
  selectedId: string | null;
  /** Show me. */
  onShow: (item: VerdictItem) => void;
  trainFor: (item: VerdictItem) => { label: string; onClick: () => void; disabled?: boolean } | null;
  /** Earlier solves are still being read: the headline waits. */
  pending?: boolean;
  /** A shared solve: no headline, no Train, no comparison. */
  readOnly?: boolean;
  /** Items that arrive after the verdict (the solver's pair move counts): added at the end. */
  lateBad?: readonly VerdictItem[];
}

const MINUS = "−";

function GoodRow({ item }: { item: VerdictItem }) {
  return (
    <div className="py-2 text-[15px]">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 font-semibold text-gray-100"><Named>{item.title}</Named></span>
        <span className="tabular-nums" style={{ color: "var(--insight-fast)" }}>
          {MINUS}
          {sec(item.ms)} s
        </span>
      </div>
      <p className="text-gray-400"><Named>{item.evidence}</Named></p>
    </div>
  );
}

function BadRow({
  item,
  muted,
  selected,
  onShow,
  train,
}: {
  item: VerdictItem;
  /** Gray, no orange (a personal best). */
  muted: boolean;
  selected: boolean;
  onShow: (item: VerdictItem) => void;
  train: { label: string; onClick: () => void; disabled?: boolean } | null;
}) {
  return (
    <div className={`-mx-2 rounded-md px-2 py-2 ${selected ? "bg-white/[0.06]" : ""}`}>
      <div className="flex items-baseline gap-2 text-[15px]">
        <span className="min-w-0 flex-1 font-semibold text-gray-100"><Named>{item.title}</Named></span>
        <span className={`tabular-nums ${muted ? "text-gray-400" : ""}`} style={muted ? undefined : { color: "var(--insight-slow)" }}>
          +{sec(item.ms)} s
        </span>
      </div>
      <p className="text-[15px] text-gray-400">
        {item.evidence}
        {item.streak > 1 && !item.id.startsWith("mistake:broken") && ` ${ordinal(item.streak)} solve in a row.`}
      </p>
      {(item.replay || train) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {item.replay && (
            <button onClick={() => onShow(item)} className="btn-secondary min-h-10 text-[15px]!">
              <Play size={13} fill="currentColor" /> Show me
            </button>
          )}
          {train && (
            <button onClick={train.onClick} disabled={train.disabled} className="btn-secondary min-h-10 text-[15px]!" title={train.disabled ? "Working out this cross's optimal length…" : undefined}>
              {train.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function VerdictCards({ verdict, rest, selectedId, onShow, trainFor, pending = false, readOnly = false, lateBad = [] }: VerdictCardsProps) {
  const [showMore, setShowMore] = useState(false);
  const pb = verdict.state === "pb";
  const extraGood = rest?.good ?? [];
  const extraBad = rest?.bad ?? [];
  const extra = extraGood.length + extraBad.length;
  const waiting = pending && !readOnly && verdict.state !== "broken" && verdict.state !== "dnf";
  const goods = readOnly || waiting ? [] : [...verdict.good, ...(showMore ? extraGood : [])];
  const bads = waiting ? [] : [...verdict.bad, ...(showMore ? extraBad : [])];
  const train = (item: VerdictItem) => (readOnly ? null : trainFor(item));

  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-[18px] font-semibold text-white">{readOnly ? "What went wrong" : "Against your own solves"}</h3>
      {waiting ? (
        <p className="text-[15px] text-gray-400">Reading your earlier solves…</p>
      ) : (
        !readOnly && (pb || goods.length + bads.length + lateBad.length === 0) && <p className="text-[15px] text-gray-300">{verdict.state === "no-baseline" ? "This compares solves once you have five." : verdict.headline}</p>
      )}
      {readOnly && bads.length + lateBad.length === 0 && <p className="text-[15px] text-gray-300">No mistake found in this solve.</p>}
      {goods.map((item) => (
        <GoodRow key={item.id} item={item} />
      ))}
      {bads.map((item) => (
        <BadRow key={item.id} item={item} muted={pb} selected={item.id === selectedId} onShow={onShow} train={train(item)} />
      ))}
      {!waiting && lateBad.map((item) => <BadRow key={item.id} item={item} muted={pb} selected={item.id === selectedId} onShow={onShow} train={train(item)} />)}
      {extra > 0 && !readOnly && !waiting && (
        <button onClick={() => setShowMore((v) => !v)} className="min-h-10 self-start text-[15px] text-gray-400 underline decoration-gray-600 underline-offset-4 hover:text-white">
          {showMore ? "Show less" : `Show ${extra} more`}
        </button>
      )}
    </section>
  );
}
