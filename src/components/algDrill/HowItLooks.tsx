/** "How to recognise it": closed at first, for any page that names an OLL or a PLL. */

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { frameForBottom } from "../../logic/trainerCatalog";
import { bottomColour } from "../../services/holdColour";
import { CaseCues } from "./CueCube";

export function HowItLooks({ kind, name }: { kind: "oll" | "pll"; name: string }) {
  const [shown, setShown] = useState(false);
  return (
    <details onToggle={(e) => setShown(e.currentTarget.open)}>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-[15px] text-gray-400 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="[[open]>summary>&]:rotate-90" aria-hidden />
        How to recognise {kind === "pll" ? `the ${name} perm` : name} from each side
      </summary>
      {shown && <CaseCues kind={kind} name={name} frame={frameForBottom(bottomColour("ll"))} />}
    </details>
  );
}
