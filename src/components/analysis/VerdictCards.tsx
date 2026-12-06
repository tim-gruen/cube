/**
 * VerdictCards — the verdict at the top of the solve analysis: the
 * headline, the ✓ rows with their evidence, and a card per ✗ with its
 * evidence, a streak chip for a repeat, "▶ Show me" (the replay loops that
 * moment) and "Train · …" (the matching trainer or drill). Items the caps
 * cut are behind "Show n more"; the Session focus item, if any, comes last.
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
    <div className="flex flex-col py-1">
      <div className="flex items-center gap-2 text-sm">
        <span className="w-4 shrink-0 text-center font-bold" style={{ color: "var(--insight-fast)" }}>
          ✓
        </span>
        <span className="flex-1 min-w-0 text-gray-200">{item.title}</span>
        <span className="font-mono tabular-nums" style={{ color: "var(--insight-fast)" }}>
          {MINUS}
          {sec(item.ms)} s
        </span>
      </div>
      <p className="pl-6 text-xs text-gray-400">{item.evidence}</p>
    </div>
  );
}

function BadCard({
  item,
  n,
  neutral,
  muted = false,
  selected,
  onShow,
  train,
}: {
  item: VerdictItem;
  n: number | null;
  /** The "Next:" label (a PB's first ✗ only). */
  neutral: boolean;
  /** Gray, no orange (a PB's other ✗ cards). */
  muted?: boolean;
  selected: boolean;
  onShow: (item: VerdictItem) => void;
  train: { label: string; onClick: () => void; disabled?: boolean } | null;
}) {
  return (
    <div
      className="rounded-xl border border-white/10 p-3 flex flex-col gap-1.5"
      style={selected ? { borderColor: "var(--insight-slow)" } : undefined}
    >
      <div className="flex items-center gap-2 text-sm">
        {neutral ? (
          <span className="shrink-0 text-gray-400">Next:</span>
        ) : n !== null ? (
          <span className="size-4 shrink-0 rounded-full grid place-items-center text-[10px] font-bold font-mono text-gray-950" style={{ background: "var(--insight-slow)" }}>
            {n}
          </span>
        ) : null}
        <span className="flex-1 min-w-0 font-semibold text-white">{item.title}</span>
        <span className={`font-mono tabular-nums ${neutral || muted ? "text-gray-400" : ""}`} style={neutral || muted ? undefined : { color: "var(--insight-slow)" }}>
          +{sec(item.ms)} s
        </span>
      </div>
      <p className="text-sm text-gray-300">{item.evidence}</p>
      {item.streak > 1 && !item.id.startsWith("mistake:broken") && (
        <span className="self-start text-[10px] font-semibold rounded-md px-1.5 py-0.5 bg-white/[0.06] text-gray-300">{ordinal(item.streak)} solve in a row</span>
      )}
      {(item.replay || train) && (
        <div className="flex flex-wrap gap-2 mt-0.5">
          {item.replay && (
            <button onClick={() => onShow(item)} className="btn-secondary">
              <Play size={11} fill="currentColor" /> Show me
            </button>
          )}
          {train && (
            <button onClick={train.onClick} disabled={train.disabled} className="btn-secondary" title={train.disabled ? "Working out this cross's optimal length…" : undefined}>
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
  const focus = readOnly ? null : (rest?.focus ?? null);
  const train = (item: VerdictItem) => (readOnly ? null : trainFor(item));

  return (
    <div className="flex flex-col gap-2">
      {readOnly ? (
        <p className="text-xs text-gray-400">Shared solve — no comparison with your own solves.</p>
      ) : pending && verdict.state !== "broken" && verdict.state !== "dnf" ? (
        <p className="text-lg font-semibold text-gray-400 animate-pulse">Comparing with your earlier solves…</p>
      ) : (
        <p className={`text-lg font-semibold text-balance ${pb ? "" : "text-white"}`} style={pb ? { color: "var(--insight-fast)" } : undefined}>
          {verdict.headline}
        </p>
      )}
      {goods.length > 0 && (
        <div className="flex flex-col">
          {goods.map((item) => (
            <GoodRow key={item.id} item={item} />
          ))}
        </div>
      )}
      {bads.map((item, i) => (
        // the cards past the caps have no pin on the timeline: no number (N3); a PB's ✗ is a neutral "Next:" (S11)
        <BadCard key={item.id} item={item} n={i < verdict.bad.length && !pb ? i + 1 : null} neutral={pb && i === 0} muted={pb} selected={item.id === selectedId} onShow={onShow} train={train(item)} />
      ))}
      {!waiting &&
        // late items: no number, no pin, never "Next:" (gray on a PB) — as on the Solve page
        lateBad.map((item) => <BadCard key={item.id} item={item} n={null} neutral={false} muted={pb} selected={item.id === selectedId} onShow={onShow} train={train(item)} />)}
      {extra > 0 && !readOnly && !waiting && (
        <button onClick={() => setShowMore((v) => !v)} className="self-start text-xs text-gray-400 hover:text-white transition-colors">
          {showMore ? "Show less" : `Show ${extra} more`}
        </button>
      )}
      {focus && (
        <div className="flex flex-col gap-1.5 mt-1">
          <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "var(--insight-slow)" }}>
            Session focus
          </span>
          <BadCard item={focus} n={null} neutral={false} selected={focus.id === selectedId} onShow={onShow} train={train(focus)} />
        </div>
      )}
    </div>
  );
}
