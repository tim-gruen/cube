/** What is set once on the algorithm page and left alone, behind its one "Options". */

import type { ReactNode } from "react";
import type { Face } from "@wodzik/cubecore/core";
import type { CaseViewPrefs } from "../../hooks/useCaseViewPrefs";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { CaseViewToggles } from "../CaseViewToggles";
import { CubeTools } from "../CubeTools";
import { OverlayModal } from "../OverlayModal";
import { QUIET, SECONDARY, choice } from "../crossTraining/ui";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="grid sm:grid-cols-[11rem_1fr] gap-x-6 gap-y-1.5 items-start">
      <p className="text-[15px] text-gray-400 sm:pt-2">{label}</p>
      <div className="flex flex-wrap items-center gap-1">{children}</div>
    </div>
  );
}

interface Props {
  /** Null: this page has no say in it. */
  bottom: Face | null;
  onBottom: (face: Face) => void;
  /** Null: the page decides what is seen of the cube. */
  viewPrefs: CaseViewPrefs | null;
  /** Following centres that algorithms with slices leave turned; undefined: not on this page. */
  centres?: { on: boolean; toggle: () => void; reset: () => void };
  /** Scrambled on the cube, or on the screen only; undefined: there is no choice. */
  onCube?: { on: boolean; set: (on: boolean) => void };
  cubeName: string | null;
  onDisconnect: () => void;
  onClose: () => void;
}

export function DrillOptions({ bottom, onBottom, viewPrefs, centres, onCube, cubeName, onDisconnect, onClose }: Props) {
  return (
    <OverlayModal onClose={onClose} header={<h2 className="text-[22px] font-semibold text-white">Options</h2>} className="w-[min(100%,46rem)]" bodyClassName="px-5 pb-6 overflow-y-auto">
      <div className="flex flex-col gap-6">
        {onCube && (
          <Row label="Cases">
            {([false, true] as const).map((v) => (
              <button key={String(v)} aria-pressed={onCube.on === v} onClick={() => onCube.set(v)} className={choice(onCube.on === v)}>
                {v ? "Scrambled on my cube" : "On the screen only"}
              </button>
            ))}
          </Row>
        )}
        {bottom && (
          <Row label="Colour on the bottom">
            {BOTTOM_COLOURS.map(([face, name, colour]) => (
              <button key={face} aria-pressed={bottom === face} onClick={() => onBottom(face)} className={choice(bottom === face)}>
                <span className="size-4 rounded-sm border border-black/25" style={{ background: colour }} /> {name}
              </button>
            ))}
          </Row>
        )}
        {centres && (
          <Row label="Turned centres">
            <button aria-pressed={centres.on} onClick={centres.toggle} className={choice(centres.on)}>
              Follow them
            </button>
            {centres.on && (
              <button className={SECONDARY} onClick={centres.reset}>
                They are back in place
              </button>
            )}
            <p className="basis-full text-[15px] text-gray-400 max-w-[52ch]">For algorithms with M, E or S that leave the centres turned: the next one is then read from where they are.</p>
          </Row>
        )}
        <Row label="Cube on screen">
          <div className="flex flex-wrap items-center gap-1 [&_button]:min-h-10 [&_button]:gap-2 [&_button]:rounded-lg [&_button]:px-3 [&_button]:text-[15px] [&_button]:font-medium [&_svg]:size-4">
            {viewPrefs && <CaseViewToggles {...viewPrefs} flat={!onCube} />}
            <CubeTools />
          </div>
        </Row>
        {cubeName !== null && (
          <Row label="Connected cube">
            <span className="text-[15px] text-gray-200 px-3">{cubeName}</span>
            <button className={QUIET} onClick={onDisconnect}>
              Disconnect
            </button>
          </Row>
        )}
      </div>
    </OverlayModal>
  );
}
