/** "How to recognise it": closed at first, for any page that names an OLL or a PLL. */

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { frameForBottom } from "../../logic/trainerCatalog";
import { bottomColour } from "../../services/holdColour";
import { CaseCues } from "./CueCube";
import { LastTurnRule } from "./LastTurnShown";

/** `open`: at first. `alg`: the algorithm it is done with; a PLL shows its last turn in it before it starts. */
export function HowItLooks({ kind, name, alg, open = false }: { kind: "oll" | "pll"; name: string; alg?: string; open?: boolean }) {
  const frame = frameForBottom(bottomColour("ll"));
  const [shown, setShown] = useState(open);
  return (
    <details open={open} onToggle={(e) => setShown(e.currentTarget.open)}>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-[15px] text-gray-400 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="[[open]>summary>&]:rotate-90" aria-hidden />
        How to recognise {kind === "pll" ? `the ${name} perm` : name} from each side
      </summary>
      {shown && (
        <div className="flex flex-col gap-8 pb-2">
          <CaseCues kind={kind} name={name} frame={frame} />
          {kind === "pll" && alg && <LastTurnRule alg={alg} frame={frame} />}
        </div>
      )}
    </details>
  );
}
