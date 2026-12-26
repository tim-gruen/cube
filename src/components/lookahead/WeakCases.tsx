/**
 * The cases without a good solution yet: a picture of one own try, the usual
 * way against a better one, and the drill for it. A case number says nothing
 * to anybody, so the picture comes first.
 */

import { useMemo, useState } from "react";
import { applyMoves, checks } from "@wodzik/cubecore/core";
import { sharedPictures } from "@wodzik/cubecore/render";
import { useCubeLook } from "../../hooks/useCubeLook";
import { SLOT_WORDS } from "../../logic/f2lPatterns/held";
import type { WeakCase } from "../../logic/f2lPatterns/patterns";
import { type Practice, caseName, weakCounts } from "../../logic/f2lPatterns/words";
import { focusMask } from "../../logic/stepFocus";
import { exampleFor } from "../../services/f2lPatterns";
import { QUIET, More } from "../coach/parts";
import { StepPlayer } from "../player/StepPlayer";

const FIRST = 3;
const pageTheme = () => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

export function WeakCases({ weak, onPractise }: { weak: readonly WeakCase[]; onPractise: (p: Practice) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const one = (w: WeakCase) => <Weak key={w.caseId} weak={w} open={open === w.caseId} onOpen={() => setOpen(open === w.caseId ? null : w.caseId)} onPractise={onPractise} />;
  return (
    <>
      <ul className="flex flex-col gap-8">{weak.slice(0, FIRST).map(one)}</ul>
      {weak.length > FIRST && (
        <More label={`${weak.length - FIRST} more`}>
          <ul className="flex flex-col gap-8 pt-3">{weak.slice(FIRST).map(one)}</ul>
        </More>
      )}
    </>
  );
}

function Weak({ weak: w, open, onOpen, onPractise }: { weak: WeakCase; open: boolean; onOpen: () => void; onPractise: (p: Practice) => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ex = useMemo(() => exampleFor(w.example, w.caseId), [w.example.id, w.example.slot, w.caseId]);
  const { skin } = useCubeLook();
  const left = (ex?.slot ?? w.slot)[1] === "L";
  const back = (ex?.slot ?? w.slot)[0] === "B";
  const camera = useMemo(() => ({ latitude: back ? 42 : 28, longitude: left ? -32 : 32 }), [back, left]);
  const mask = useMemo(() => ex && focusMask("pair", ex.frame, ex.slot ?? w.example.slot, checks.solvedPairs(ex.setup)), [ex, w.example.slot]);
  const picture = useMemo(() => {
    if (!ex) return null;
    // as it is recognised: the U turn before it done, or its pieces may be out of sight
    const seen = ex.better[0][0] === "U" ? applyMoves(ex.setup, ex.better[0]) : ex.setup;
    try {
      return sharedPictures().draw({ state: seen, mask, skin, theme: pageTheme(), camera, orientation: null }, `pattern|${w.example.id}|${w.example.slot}|${pageTheme()}|${left}`);
    } catch {
      return null;
    }
  }, [ex, mask, skin, camera, left, w.example.id, w.example.slot]);
  const way = (label: string, tokens: readonly string[], strong: boolean, written = tokens.join(" ")) => (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[15px] text-gray-400">
        {label}, {tokens.length} turns
      </dt>
      <dd className={`text-[18px] leading-snug ${strong ? "font-semibold text-gray-100" : "text-gray-300"}`}>{written}</dd>
    </div>
  );
  return (
    <li className="flex flex-col gap-4">
      <div className="grid grid-cols-[5.5rem_1fr] gap-x-4 sm:grid-cols-[7rem_1fr] sm:gap-x-6">
        <div className="aspect-square">{picture && <img src={picture} alt="" draggable={false} className="size-full select-none object-contain" />}</div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-[18px] font-semibold text-gray-100">
              {caseName(w.caseId)}, {SLOT_WORDS[w.slot]}
            </h3>
            <p className="text-[15px] text-gray-400">{weakCounts(w)}</p>
          </div>
          {ex && (
            <dl className="flex flex-col gap-3">
              {way(w.usual ? "Your usual way" : "One of your tries", ex.own, false)}
              {way("A better way", ex.better, true, ex.written)}
            </dl>
          )}
          <div className="-ml-3 flex flex-wrap gap-x-2">
            <button className={QUIET} onClick={() => onPractise({ type: "case", caseId: w.caseId, slot: w.slot, variantId: ex?.variantId })}>
              Practise this case
            </button>
            {ex && (
              <button className={QUIET} onClick={onOpen} aria-expanded={open}>
                {open ? "Close the cube" : "Show the better way"}
              </button>
            )}
          </div>
        </div>
      </div>
      {open && ex && <StepPlayer setup={ex.setup} tokens={ex.better} mask={mask} camera={camera} />}
    </li>
  );
}
