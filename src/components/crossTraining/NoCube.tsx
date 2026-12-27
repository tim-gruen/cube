/** No cube: what to do about it, in the place where the scramble would be. */

import { Bluetooth } from "lucide-react";
import { PRIMARY } from "./ui";

/** What the cube was needed for when it went. */
export type Lost = "scramble" | "attempt" | "between" | "turns";

interface Props {
  /** It was connected, and went; null: there was none. */
  lost: Lost | null;
  /** Cases on the screen only. */
  virtual: boolean;
  /** Said while there was none, where there is no case to turn. */
  first?: string;
  error: string | null;
  onConnect: () => void;
}

const WHAT: Record<Lost, string> = {
  scramble: "Connect it again: this case is kept, and the scramble goes on from where the cube is then.",
  attempt: "Connect it again and you get the same case. It then counts as a repeat, because you have seen it.",
  between: "Connect it again for the next case.",
  turns: "Connect it again and turn on: what you have done is kept.",
};

export function NoCube({ lost, virtual, first, error, onConnect }: Props) {
  const reachable = "bluetooth" in navigator;
  return (
    <div data-testid="no-cube" data-now="no-cube" className="flex flex-col items-start gap-4">
      <p role="status" className="text-[22px] leading-snug text-white max-w-[48ch] text-pretty">
        {lost
          ? `The cube disconnected. ${WHAT[lost]}`
          : first
            ? first
            : virtual
            ? "Connect your smart cube to turn this case. You need not scramble it."
            : "Connect your smart cube. You then get a scramble here and see each turn as you make it."}
      </p>
      {reachable ? (
        <button className={PRIMARY} onClick={onConnect}>
          <Bluetooth size={18} /> Connect cube
        </button>
      ) : (
        <p className="text-[18px] text-gray-200 max-w-[48ch]">This browser cannot reach a cube. Open this page in Chrome or Edge.</p>
      )}
      {error && (
        <p role="alert" className="text-[18px] text-gray-200 max-w-[60ch]">
          It did not connect: {error}
        </p>
      )}
    </div>
  );
}
