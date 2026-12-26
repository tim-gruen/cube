/**
 * An F2L case to look at: its picture and the way to do it, for the slot as
 * the solver holds it. Wherever the site names a weak F2L case this stands
 * beside the name. A good way is always shown. The solver's own is set
 * against it only where another one is clearly better; where the own way is
 * a good one it says so, and shows that.
 */

import { type ReactNode, useMemo, useState } from "react";
import { applyMoves, checks } from "@wodzik/cubecore/core";
import { sharedPictures } from "@wodzik/cubecore/render";
import { useCubeLook } from "../../hooks/useCubeLook";
import type { WeakCase } from "../../logic/f2lPatterns/patterns";
import type { PairSlot } from "../../logic/lookahead/turns";
import { focusMask } from "../../logic/stepFocus";
import { caseShown, weakCase } from "../../services/f2lPatterns";
import { StepPlayer } from "../player/StepPlayer";

const QUIET = "inline-flex min-h-10 items-center rounded-lg px-3 text-[15px] font-semibold text-gray-300 hover:bg-white/[0.06] hover:text-white";
const pageTheme = () => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

/** `weak`: what the patterns know of it, where the caller has it. `head`, `action`: above the way, and beside its button. */
export function F2lWay({ caseId, slot, weak: given, head, action }: { caseId: string; slot: PairSlot; weak?: WeakCase; head?: ReactNode; action?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const w = given ?? weakCase(caseId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ex = useMemo(() => caseShown(caseId, slot, w), [caseId, slot, w?.example.id, w?.example.slot]);
  const { skin } = useCubeLook();
  const at = ex?.slot ?? w?.slot ?? slot;
  const [back, left] = [at[0] === "B", at[1] === "L"];
  const camera = useMemo(() => ({ latitude: back ? 42 : 28, longitude: left ? -32 : 32 }), [back, left]);
  // (without a grip the example is seen in the cross frame, and its slot is the one by colours)
  const pair = ex?.slot ?? w?.example.slot ?? slot;
  const mask = useMemo(() => ex && focusMask("pair", ex.frame, pair, checks.solvedPairs(ex.setup)), [ex, pair]);
  const picture = useMemo(() => {
    if (!ex) return null;
    // as it is recognised: the U turn before it done, or its pieces may be out of sight
    const seen = ex.better[0]?.[0] === "U" ? applyMoves(ex.setup, ex.better[0]) : ex.setup;
    try {
      return sharedPictures().draw({ state: seen, mask, skin, theme: pageTheme(), camera, orientation: null }, `f2l|${w?.example.id ?? ""}|${caseId}|${pair}|${pageTheme()}`);
    } catch {
      return null;
    }
  }, [ex, mask, skin, camera, caseId, pair, w?.example.id]);
  if (!ex) return head || action ? <div className="flex flex-col gap-3">{head}{action}</div> : null;

  const ownGood = !!w?.usual && w.clean && ex.ownFine;
  const ownWorse = !!w?.clean && ex.own.length > 0 && !ex.ownFine;
  const way = (label: string, turns: number, text: string, strong: boolean) => (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[15px] text-gray-400">
        {label}, {turns} turns
      </dt>
      <dd className={`text-[18px] leading-snug ${strong ? "font-semibold text-gray-100" : "text-gray-300"}`}>{text}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-4" data-testid="f2l-way">
      <div className="grid grid-cols-[5.5rem_1fr] gap-x-4 sm:grid-cols-[7rem_1fr] sm:gap-x-6">
        <div className="aspect-square">{picture && <img src={picture} alt="" draggable={false} className="size-full select-none object-contain" />}</div>
        <div className="flex min-w-0 flex-col gap-3">
          {head}
          <dl className="flex flex-col gap-3">
            {ownWorse && way(w!.usual ? "Your usual way" : "One of your tries", ex.own.length, ex.own.join(" "), false)}
            {ownGood ? way("Your usual way is a good one", ex.own.length, ex.own.join(" "), true) : way(ownWorse ? "A better way" : "A good way", ex.better.length, ex.written, true)}
          </dl>
          <div className={`flex flex-wrap items-center gap-2 ${action ? "" : "-ml-3"}`}>
            {action}
            <button className={QUIET} onClick={() => setOpen(!open)} aria-expanded={open}>
              {open ? "Close the cube" : "Show it on the cube"}
            </button>
          </div>
        </div>
      </div>
      {open && <StepPlayer setup={ex.setup} tokens={ownGood ? ex.own : ex.better} mask={mask} camera={camera} />}
    </div>
  );
}
