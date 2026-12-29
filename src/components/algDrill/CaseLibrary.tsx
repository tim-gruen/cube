/**
 * The list behind the algorithm page: which cases are practised, their
 * algorithms, groups of one's own. Opened from the page, and what it shows when
 * nothing is chosen. Nothing of the drill runs while it is open.
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft } from "lucide-react";
import type { Frame } from "@wodzik/cubecore/core";
import { PaintedFor } from "../../hooks/useCubeLook";
import type { AlgGroup, AlgGroupMeta, AlgSubgroup, AlgorithmCase } from "../../types/algorithm";
import { addCase, deleteCase, isBuiltInGroup, setCaseHidden, setCaseSelected, setLearningStatus, setSelectedBatch, updateCase } from "../../services/algorithmStore";
import {
  addSubgroupCase,
  deleteSubgroupCase,
  isBuiltInSubgroup,
  resolveDisplayConfig,
  setSubgroupCaseHidden,
  setSubgroupCaseSelected,
  setSubgroupLearningStatus,
  setSubgroupSelectedBatch,
  updateSubgroupCase,
} from "../../services/algGroupRegistry";
import { AlgorithmListView } from "../AlgorithmListView";
import { CaseAddModal } from "../CaseAddModal";
import { CaseEdit } from "../CaseEdit";
import { GroupTabs } from "../GroupTabs";
import { SubgroupGrid } from "../SubgroupGrid";
import { PRIMARY, QUIET } from "../crossTraining/ui";

interface Props {
  group: AlgGroup;
  meta: AlgGroupMeta | undefined;
  /** The cases are drawn as seen in this hold. */
  hold: Frame;
  /** The open folder, in a group that has some. */
  subgroup: AlgSubgroup | undefined;
  cases: AlgorithmCase[];
  /** Cases ticked for practice. */
  ticked: number;
  onGoTo: (group: AlgGroup, subgroup: string | null) => void;
  /** Something was changed in the store. */
  onChanged: () => void;
  onPractise: (caseName: string) => void;
  /** Practise what is ticked. */
  onStart: () => void;
}

export function CaseLibrary({ group, meta, hold, subgroup, cases, ticked, onGoTo, onChanged, onPractise, onStart }: Props) {
  const [editing, setEditing] = useState<AlgorithmCase | null>(null);
  const [adding, setAdding] = useState(false);
  // Hidden built-in cases stay out of the list; it can show them, to bring one back.
  const [showHidden, setShowHidden] = useState(false);
  const hiddenCount = useMemo(() => cases.filter((c) => c.hidden).length, [cases]);
  const listed = useMemo(() => cases.filter((c) => (showHidden ? c.hidden : !c.hidden)), [cases, showHidden]);
  useEffect(() => {
    if (showHidden && hiddenCount === 0) setShowHidden(false);
  }, [showHidden, hiddenCount]);

  const folder = subgroup?.id ?? null;
  const choosingFolder = Boolean(meta?.hasSubgroups) && !subgroup;
  // Built-in sets are fixed: new cases go into groups of one's own.
  const builtIn = folder ? isBuiltInSubgroup(group, folder) : isBuiltInGroup(group);
  const at = editing ? listed.findIndex((c) => c.name === editing.name) : -1;
  const save = (c: AlgorithmCase) => {
    if (folder) updateSubgroupCase(group, folder, c);
    else updateCase(group, c);
    onChanged();
  };

  return (
    <PaintedFor hold={hold}>
      <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-8 pt-4 pb-16" data-testid="case-library">
        <header className="flex flex-wrap items-center gap-x-6 gap-y-3 min-h-12">
          <h1 className="text-[28px] font-semibold leading-tight">{choosingFolder ? "Choose a folder" : "Choose what to practise"}</h1>
          {!choosingFolder && (
            <button className={`${PRIMARY} sm:ml-auto`} onClick={onStart} disabled={ticked === 0}>
              {ticked === 0 ? "No case ticked yet" : `Practise ${ticked === 1 ? "one case" : `${ticked} cases`}`}
            </button>
          )}
        </header>
        {!choosingFolder && <p className="mt-1 text-[15px] text-gray-400 max-w-[60ch]">The ticked cases come one after another. Press a picture to practise that case right away.</p>}

          <div className="mt-6 overflow-x-auto pb-2">
            <GroupTabs activeId={group} onSelect={(g) => g !== group && onGoTo(g, null)} managementEnabled />
            {meta?.hasSubgroups && subgroup && (
              <div className="mt-2 flex items-center gap-1">
                <button className={QUIET} onClick={() => onGoTo(group, null)}>
                  <ChevronLeft size={16} /> Folders
                </button>
                {meta.subgroups?.map((s) => (
                  <button key={s.id} aria-pressed={s.id === folder} onClick={() => onGoTo(group, s.id)} className={`${QUIET} shrink-0 ${s.id === folder ? "bg-white/[0.08] text-white" : ""}`}>
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mt-4 -mx-4 sm:-mx-6">
            {choosingFolder ? (
              <SubgroupGrid groupId={group} groupDisplayConfig={resolveDisplayConfig(meta)} subgroups={meta?.subgroups ?? []} onOpen={(id) => onGoTo(group, id)} onChange={onChanged} />
            ) : (
              <AlgorithmListView
                group={group}
                subgroup={subgroup?.id}
                cases={listed}
                hiddenCount={hiddenCount}
                showingHidden={showHidden}
                onToggleHidden={() => setShowHidden((v) => !v)}
                displayConfigOverride={subgroup?.displayConfig}
                onStatusChange={(name, variantId, status) => {
                  if (folder) setSubgroupLearningStatus(group, folder, name, variantId, status);
                  else setLearningStatus(group, name, variantId, status);
                  onChanged();
                }}
                onSelectedChange={(name, selected) => {
                  if (folder) setSubgroupCaseSelected(group, folder, name, selected);
                  else setCaseSelected(group, name, selected);
                  onChanged();
                }}
                onSelectAll={(selected, names) => {
                  if (folder) setSubgroupSelectedBatch(group, folder, selected, names);
                  else setSelectedBatch(group, selected, names);
                  onChanged();
                }}
                onEdit={setEditing}
                onPractice={(c) => onPractise(c.name)}
                onAddCase={builtIn ? undefined : () => setAdding(true)}
              />
            )}
          </div>

        {adding && (
          <CaseAddModal
            groupId={group}
            existingCategories={Array.from(new Set(cases.map((c) => c.category)))}
            onSave={(c) => {
              if (!(folder ? addSubgroupCase(group, folder, c) : addCase(group, c))) return;
              onChanged();
              setAdding(false);
              setEditing(c);
            }}
            onClose={() => setAdding(false)}
          />
        )}
        {editing && (
          <CaseEdit
            // its draft is taken from the case once: another case, another editor
            key={editing.name}
            case_={editing}
            group={group}
            subgroup={subgroup?.id}
            groupDisplayConfig={resolveDisplayConfig(meta, subgroup?.displayConfig)}
            onSave={(c) => {
              save(c);
              setEditing(null);
            }}
            onAutoSave={save}
            onClose={() => setEditing(null)}
            onDelete={() => {
              if (folder) deleteSubgroupCase(group, folder, editing.name);
              else deleteCase(group, editing.name);
              setEditing(null);
              onChanged();
            }}
            onShow={() => {
              if (folder) setSubgroupCaseHidden(group, folder, editing.name, false);
              else setCaseHidden(group, editing.name, false);
              setEditing(null);
              onChanged();
            }}
            position={at >= 0 ? { index: at, total: listed.length } : undefined}
            onPrev={at > 0 ? () => setEditing(listed[at - 1]) : undefined}
            onNext={at >= 0 && at < listed.length - 1 ? () => setEditing(listed[at + 1]) : undefined}
          />
        )}
      </div>
    </PaintedFor>
  );
}
