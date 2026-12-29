/**
 * AlgorithmListView — filterable, selectable grid/list of algorithm cases.
 *
 * Filter by how well a case is known and by kind (both can be ticked as a
 * whole), and a grid/list view toggle:
 *   - Grid: CaseCard auto-fill columns (min 148px wide) with a live cube preview.
 *   - List: CaseListItem horizontal rows.
 *
 * All mutations propagate up via callbacks — the parent (TrainingPage) is
 * responsible for persisting to algorithmStore.
 *
 * statsSource is hardcoded to "training" below — this component is only
 * ever used from TrainingPage; Attack renders its queue directly with
 * CaseListItem (see AttackPage.tsx) and passes "attack" there instead.
 */

import { useState, useMemo } from "react";
import { CheckSquare, ChevronRight, Square, LayoutGrid, List, Minus, Bookmark, CheckCircle2, Plus } from "lucide-react";
import type { AlgGroup, AlgorithmCase, DisplayConfig, LearningStatus } from "../types/algorithm";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { getGroupMeta, resolveDisplayConfig } from "../services/algGroupRegistry";
import { useMyAlgs } from "../hooks/useMyAlgs";
import { shownInSolves } from "../services/myAlgs";
import { CaseCard } from "./CaseCard";
import { CaseListItem } from "./CaseListItem";
import { QUIET, SELECT } from "./crossTraining/ui";

type StatusFilter = "all" | LearningStatus;
type ViewMode = "grid" | "list";

export interface AlgorithmListViewProps {
  group: AlgGroup;
  /** The folder it lies in, for F2L the slot. */
  subgroup?: string;
  cases: AlgorithmCase[];
  onStatusChange: (caseName: string, variantId: string, status: LearningStatus) => void;
  onSelectedChange: (caseName: string, selected: boolean) => void;
  /** Select/deselect a batch; if caseNames is omitted -> all filtered visible. */
  onSelectAll: (selected: boolean, caseNames?: string[]) => void;
  onEdit: (case_: AlgorithmCase) => void;
  /** Jump straight to practicing a case now (play button / clicking its name). */
  onPractice?: (case_: AlgorithmCase) => void;
  /** Add a brand-new case to this group (groups of your own — built-in sets are fixed). */
  onAddCase?: () => void;
  /** Hidden built-in cases: how many, whether the list shows them (instead of the others), and the switch. */
  hiddenCount?: number;
  showingHidden?: boolean;
  onToggleHidden?: () => void;
  /** A subgroup's own override, layered on top of the group's display config (undefined when not scoped to a subgroup). */
  displayConfigOverride?: Partial<DisplayConfig>;
}

const STATUS_LABELS: Record<StatusFilter, string> = {
  all: "All cases",
  "not-started": "Not started",
  learning: "Learning",
  learned: "Learned",
};

const STATUS_ICON: Record<LearningStatus, React.ReactNode> = {
  "not-started": <Minus size={16} />,
  learning: <Bookmark size={16} />,
  learned: <CheckCircle2 size={16} />,
};

const STATUS_NEXT: Record<LearningStatus, LearningStatus> = {
  "not-started": "learning",
  learning: "learned",
  learned: "not-started",
};

const STATUS_COLOR: Record<LearningStatus, string> = {
  "not-started": "text-gray-500 hover:text-gray-300",
  learning: "text-amber-400 hover:text-amber-300",
  learned: "text-emerald-400 hover:text-emerald-300",
};

export function AlgorithmListView({
  group,
  subgroup,
  cases,
  onStatusChange,
  onSelectedChange,
  onSelectAll,
  onEdit,
  onPractice,
  onAddCase,
  hiddenCount = 0,
  showingHidden = false,
  onToggleHidden,
  displayConfigOverride,
}: AlgorithmListViewProps) {
  const allCategories = useMemo(() => Array.from(new Set(cases.map((c) => c.category))), [cases]);
  useMyAlgs();
  const used = (c: AlgorithmCase) => shownInSolves(group, subgroup, c.name, getDefaultVariant(c)?.id);
  const groupDisplayConfig = useMemo(
    () => resolveDisplayConfig(getGroupMeta(group), displayConfigOverride),
    [group, displayConfigOverride]
  );

  const [hiddenCategories, setHiddenCategories] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (hiddenCategories.has(c.category)) return false;
      if (statusFilter !== "all") {
        const v = getDefaultVariant(c);
        if (v?.learningStatus !== statusFilter) return false;
      }
      return true;
    });
  }, [cases, hiddenCategories, statusFilter]);

  const filteredNames = useMemo(() => filteredCases.map((c) => c.name), [filteredCases]);

  const allSelected = filteredCases.length > 0 && filteredCases.every((c) => c.selected);

  const toggleCategoryVisibility = (cat: string) => {
    setHiddenCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const isCategoryFullySelected = (cat: string) => {
    const categoryCases = filteredCases.filter((c) => c.category === cat);
    return categoryCases.length > 0 && categoryCases.every((c) => c.selected);
  };

  const toggleCategorySelection = (cat: string) => {
    const categoryCases = filteredCases.filter((c) => c.category === cat);
    onSelectAll(!isCategoryFullySelected(cat), categoryCases.map((c) => c.name));
  };

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of cases) map[c.category] = (map[c.category] ?? 0) + 1;
    return map;
  }, [cases]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 px-4 sm:px-6 py-3 bg-gray-950 sticky top-0 z-20">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Which cases" className={SELECT} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
            {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <button onClick={() => onSelectAll(!allSelected, filteredNames)} className={QUIET} disabled={!filteredCases.length}>
            {allSelected ? <Square size={16} /> : <CheckSquare size={16} />}
            {allSelected ? "Untick all" : "Tick all"}
          </button>
          {onAddCase && (
            <button onClick={onAddCase} className={QUIET}>
              <Plus size={16} /> New case
            </button>
          )}
          {onToggleHidden && (hiddenCount > 0 || showingHidden) && (
            <button onClick={onToggleHidden} className={QUIET} title={showingHidden ? "Back to the cases in the list" : "Cases you hid. Open one and press Show case to bring it back."}>
              {showingHidden ? "Back to the list" : `Hidden cases (${hiddenCount})`}
            </button>
          )}
          <div className="ml-auto flex items-center gap-1">
            {(["grid", "list"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                aria-pressed={viewMode === mode}
                aria-label={mode === "grid" ? "Pictures" : "List"}
                title={mode === "grid" ? "Pictures" : "List"}
                className={`${QUIET} ${viewMode === mode ? "bg-white/[0.08] text-white" : ""}`}
              >
                {mode === "grid" ? <LayoutGrid size={18} /> : <List size={18} />}
              </button>
            ))}
          </div>
        </div>

        {allCategories.length > 1 && (
          <details>
            <summary className={`${QUIET} -ml-3 list-none [&::-webkit-details-marker]:hidden`}>
              <ChevronRight size={16} className="[[open]>summary>&]:rotate-90" aria-hidden />
              Kinds of cases{hiddenCategories.size > 0 ? `, ${allCategories.length - hiddenCategories.size} of ${allCategories.length} shown` : ""}
            </summary>
            <ul className="mt-1 max-h-[40vh] overflow-y-auto grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {allCategories.map((cat) => {
                const visible = !hiddenCategories.has(cat);
                const allSel = isCategoryFullySelected(cat);
                return (
                  <li key={cat} className="flex min-h-10 items-center text-[15px]">
                    <span className={`min-w-0 flex-1 truncate ${visible ? "text-gray-200" : "text-gray-500"}`}>
                      {cat} <span className="text-gray-400 tabular-nums">{categoryCounts[cat] ?? 0}</span>
                    </span>
                    {visible && (
                      <button onClick={() => toggleCategorySelection(cat)} className={QUIET}>
                        {allSel ? "Untick" : "Tick"}
                      </button>
                    )}
                    <button onClick={() => toggleCategoryVisibility(cat)} className={QUIET}>
                      {visible ? "Hide" : "Show"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>

      {filteredCases.length === 0 ? (
        <div className="flex items-center h-48 px-4 sm:px-6 text-[18px] text-gray-300">No case here. Choose "All cases" above, or show more kinds.</div>
      ) : viewMode === "grid" ? (
        <div className="px-4 sm:px-6 pb-10">
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(148px, 1fr))" }}>
            {filteredCases.map((c) => (
              <CaseCard
                key={c.name}
                case_={c}
                used={used(c)}
                groupDisplayConfig={groupDisplayConfig}
                statsSource="training"
                onStatusChange={(status) => {
                  const v = getDefaultVariant(c);
                  if (v) onStatusChange(c.name, v.id, status);
                }}
                onSelectedChange={(selected) => onSelectedChange(c.name, selected)}
                onEdit={() => onEdit(c)}
                onSelect={onPractice ? () => onPractice(c) : undefined}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="pb-10 divide-y divide-white/[0.04]">
          {filteredCases.map((c) => {
            const defV = getDefaultVariant(c);
            const status: LearningStatus = defV?.learningStatus ?? "not-started";
            return (
              <CaseListItem
                key={c.name}
                case_={c}
                used={used(c)}
                groupDisplayConfig={groupDisplayConfig}
                statsSource="training"
                onEdit={() => onEdit(c)}
                onSelect={onPractice ? () => onPractice(c) : undefined}
                left={
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (defV) onStatusChange(c.name, defV.id, STATUS_NEXT[status]);
                    }}
                    title={`Status: ${status} (click to advance)`}
                    className={`p-3 rounded-lg cursor-pointer shrink-0 ${STATUS_COLOR[status]}`}
                  >
                    {STATUS_ICON[status]}
                  </button>
                }
                right={
                  <input
                    type="checkbox"
                    checked={!!c.selected}
                    onChange={(e) => onSelectedChange(c.name, e.target.checked)}
                    onClick={(e) => e.stopPropagation()}
                    className="shrink-0 size-5 cursor-pointer"
                    style={{ accentColor: "var(--accent)" }}
                  />
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
