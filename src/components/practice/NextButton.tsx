/**
 * The page's one button for the hands on the cube: what it says is what four
 * turns of the bottom do now, and the line beside it is the only place where
 * that is explained. Whoever shows it hands the same action to the gesture
 * (logic/crossTraining/retryGesture), so the two never part.
 *
 * The words are the same everywhere: "Skip" before or during a try, "Help" for
 * the way, "Again" to begin the running one anew. After a result the button
 * says which one it brings: the one just done, or another one instead of it.
 */

import type { ReactNode } from "react";
import type { Face } from "@wodzik/cubecore/core";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { PRIMARY, SECONDARY } from "../crossTraining/ui";
import { TurnRound } from "./FourTimes";

export const sideName = (face: Face | string) => (BOTTOM_COLOURS.find(([f]) => f === face)?.[1] ?? "bottom").toLowerCase();

/** After a result, where the next scramble is there by itself. */
export const SAME = "Same scramble again";
export const ANOTHER = "Another scramble";
export const SAME_CASE = "Same case again";
export const ANOTHER_CASE = "Another case";

interface Props {
  label: string;
  onClick: () => void;
  /** The side at the bottom, as the cube names it; null: no cube, or the gesture is not heard now. */
  bottom: Face | string | null;
  /** It is what the page is for now; else it only stands ready. */
  main?: boolean;
  disabled?: boolean;
  /** One turn of the top does it as well. */
  top?: boolean;
  /** Smaller ones beside it. */
  children?: ReactNode;
}

export function NextButton({ label, onClick, bottom, main = false, disabled, top = false, children }: Props) {
  return (
    <div className="flex flex-col items-start gap-2" data-testid="next" data-now="next" data-does={label}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button className={main ? PRIMARY : `${SECONDARY} h-12! px-6!`} onClick={onClick} disabled={disabled}>
          {label}
        </button>
        {children}
      </div>
      {bottom && (
        <p className="text-[15px] text-gray-400">
          <TurnRound side={bottom} />
          Or turn {top ? "the top once, or " : ""}the {sideName(bottom)} side four times.
        </p>
      )}
    </div>
  );
}
