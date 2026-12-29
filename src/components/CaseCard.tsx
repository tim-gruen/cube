/**
 * CaseCard — compact grid card for a single algorithm case.
 *
 * The picture is the button (practise this one now), the tick puts the case
 * into the round. Best time, Ao5 and the algorithm's text are in the list view
 * and in the editor: they were too small to read here.
 */

import { Minus, Bookmark, CheckCircle2, Pencil } from "lucide-react";
import type { AlgorithmCase, AttemptSource, DisplayConfig, LearningStatus } from "../types/algorithm";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";
import { QUIET } from "./crossTraining/ui";
import { UsedMark } from "./myAlgs/UsedMark";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { resolveStickeringProps } from "../services/algGroupRegistry";
import { formatTime, computeVariantStatsForSource } from "../logic/statistics";

interface StatusMeta {
  icon: React.ReactNode;
  label: string;
  color: string;
  next: LearningStatus;
}

const STATUS_META: Record<LearningStatus, StatusMeta> = {
  "not-started": { icon: <Minus size={16} />, label: "Not started", color: "text-gray-400 hover:text-gray-100", next: "learning" },
  learning: { icon: <Bookmark size={16} />, label: "Learning", color: "text-amber-400 hover:text-amber-300", next: "learned" },
  learned: { icon: <CheckCircle2 size={16} />, label: "Learned", color: "text-emerald-400 hover:text-emerald-300", next: "not-started" },
};

export interface CaseCardProps {
  case_: AlgorithmCase;
  /** The group's (or subgroup's) resolved display config — merged here with the case's own Advanced override, if any. */
  groupDisplayConfig: DisplayConfig;
  /** The solves show that its algorithm is the one the user does: how often. */
  used?: { uses: number; seen: number } | null;
  /** Training and Attack track stats separately — which one's PB/Avg/Ao5 to show. */
  statsSource: AttemptSource;
  onStatusChange: (status: LearningStatus) => void;
  onSelectedChange: (selected: boolean) => void;
  onEdit: () => void;
  /** Jump straight to practicing this case now. */
  onSelect?: () => void;
}

export function CaseCard({ case_, used, groupDisplayConfig, statsSource, onStatusChange, onSelectedChange, onEdit, onSelect }: CaseCardProps) {
  const defaultVariant = getDefaultVariant(case_);
  const cleanAlg = defaultVariant?.alg.replace(/[()]/g, "").replace(/\s+/g, " ").trim() ?? "";
  const mean = defaultVariant ? computeVariantStatsForSource(defaultVariant.times, statsSource)?.mean : null;
  const displayConfig: DisplayConfig = { ...groupDisplayConfig, ...case_.displayConfigOverride };
  const meta = STATUS_META[defaultVariant?.learningStatus ?? "not-started"];
  const small = `${QUIET} w-10 px-0`;

  return (
    <div className={`flex flex-col rounded-xl select-none ${case_.selected ? "bg-white/[0.08]" : ""}`}>
      <label className="flex min-h-10 items-center justify-between gap-2 pl-3 pr-3 cursor-pointer">
        <span className="text-[15px] font-semibold text-gray-100 truncate">{case_.name}</span>
        <input type="checkbox" checked={!!case_.selected} onChange={(e) => onSelectedChange(e.target.checked)} className="shrink-0 size-5 cursor-pointer" style={{ accentColor: "var(--accent)" }} />
      </label>

      <button className="mx-2 aspect-square rounded-lg cursor-pointer hover:bg-white/[0.06]" onClick={onSelect ?? onEdit} aria-label={`${onSelect ? "Practise" : "Edit"} ${case_.name}`}>
        <AlgCaseVisualisation
          alg={cleanAlg}
          visualization={displayConfig.cardVisualization}
          cameraLatitude={displayConfig.cameraLatitude}
          cameraLongitude={displayConfig.cameraLongitude}
          {...resolveStickeringProps(displayConfig.stickering)}
          className="size-full pointer-events-none"
        />
      </button>

      <div className="flex min-h-10 items-center pl-3 pr-1">
        <span className="mr-auto text-[15px] text-gray-300 tabular-nums" title="Average">
          {mean != null ? `${formatTime(mean)} s` : ""}
        </span>
        <UsedMark used={used} />
        <button onClick={() => onStatusChange(meta.next)} title={`${meta.label}. Press to change.`} aria-label={`${meta.label}. Press to change.`} className={`${small} ${meta.color}`}>
          {meta.icon}
        </button>
        <button onClick={onEdit} title="Algorithms and settings" aria-label={`Algorithms and settings of ${case_.name}`} className={small}>
          <Pencil size={16} />
        </button>
      </div>
    </div>
  );
}
