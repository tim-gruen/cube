/**
 * VerdictCards — the solve against the user's own earlier ones, under the
 * takeaway (which says what to do): the headline only when there is no row, the ✓ rows with their evidence, and a card per ✗ with its
 * evidence, a streak chip for a repeat, "▶ Show me" (the replay loops that
 * moment) and "Train · …" (the matching trainer or drill). Items the caps
 * cut are behind "Show n more".
 *
 * Read-only (a shared solve): no headline and no Train — only what the
 * solve shows by itself (mistakes) and Show me.
 */

import { useState } from "react";
import { Play } from "lucide-react";
import type { Verdict, VerdictItem } from "../../logic/insights/types";
import { type VerdictRest, ordinal, sec } from "../../logic/insights/verdict";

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
  /** Items that arrive after the verdict (the solver's pair move counts): appended, unnumbered. */
  lateBad?: readonly VerdictItem[];
}

const MINUS = "−";

function GoodRow({ item }: { item: VerdictItem }) {
  return (
    <div className="py-2 text-[15px]">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 font-semibold text-gray-100">{item.title}</span>
        <span className="tabular-nums" style={{ color: "var(--insight-fast)" }}>
          {MINUS}
          {sec(item.ms)} s
        </span>
      </div>
      <p className="text-gray-400">{item.evidence}</p>
    </div>
  );
}

function BadRow({
  item,
  n,
  muted,
  selected,
  onShow,
  train,
}: {
  item: VerdictItem;
  /** Its number on the timeline; null: none there. */
  n: number | null;
  /** Gray, no orange (a personal best). */
  muted: boolean;
  selected: boolean;
  onShow: (item: VerdictItem) => void;
  train: { label: string; onClick: () => void; disabled?: boolean } | null;
}) {
  return (
    <div className={`-mx-2 rounded-md px-2 py-2 ${selected ? "bg-white/[0.06]" : ""}`}>
      <div className="flex items-baseline gap-2 text-[15px]">
        {n !== null && (
          <span className="grid size-5 shrink-0 place-items-center self-center rounded-full text-[13px] font-semibold text-gray-950" style={{ background: "var(--insight-slow)" }}>
            {n}
          </span>
        )}
        <span className="min-w-0 flex-1 font-semibold text-gray-100">{item.title}</span>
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
            <button onClick={() => onShow(item)} className="btn-secondary min-h-10 text-[15px]">
              <Play size={13} fill="currentColor" /> Show me
            </button>
          )}
          {train && (
            <button onClick={train.onClick} disabled={train.disabled} className="btn-secondary min-h-10 text-[15px]" title={train.disabled ? "Working out this cross's optimal length…" : undefined}>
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
      {bads.map((item, i) => (
        // the rows past the caps have no pin on the timeline: no number (N3); a PB's have none either
        <BadRow key={item.id} item={item} n={i < verdict.bad.length && !pb ? i + 1 : null} muted={pb} selected={item.id === selectedId} onShow={onShow} train={train(item)} />
      ))}
      {!waiting && lateBad.map((item) => <BadRow key={item.id} item={item} n={null} muted={pb} selected={item.id === selectedId} onShow={onShow} train={train(item)} />)}
      {extra > 0 && !readOnly && !waiting && (
        <button onClick={() => setShowMore((v) => !v)} className="min-h-10 self-start text-[15px] text-gray-400 underline decoration-gray-600 underline-offset-4 hover:text-white">
          {showMore ? "Show less" : `Show ${extra} more`}
        </button>
      )}
    </section>
  );
}
