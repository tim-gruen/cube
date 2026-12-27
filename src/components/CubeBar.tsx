/**
 * Under the header, while something is wrong with the connection: the cube
 * broke off with a page waiting for it, or it did not connect. It lies over
 * the page's top edge instead of pushing it down, and goes by itself when the
 * cube is back. A page that lost an attempt says so itself. Waiting for the cube
 * it lies over dialogs as well, those between two exercises too: they ask for
 * four turns, and nothing else would say why those do nothing.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePractising } from "../hooks/usePractising";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { onSessionMoment, sessionMoment } from "../services/session";

const MAIN = "min-h-12 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white";
const LINK = "min-h-11 text-[16px] text-gray-300 underline decoration-gray-600 underline-offset-4 hover:text-white";

/** `ownError`: the page says itself why connecting failed. */
export function CubeBar({ ownError }: { ownError: boolean }) {
  const cube = useSmartCubeConnection();
  const practising = usePractising();
  const between = useSyncExternalStore(onSessionMoment, sessionMoment) !== null;
  const [hidden, setHidden] = useState<string | null>(null);
  const error = cube?.error ?? null;
  useEffect(() => setHidden(null), [error]);
  if (!cube) return null;
  const held = cube.link === "held";
  if (!held && (!error || cube.connected || cube.link === "connecting" || ownError || hidden === error)) return null;
  return (
    <div role="status" className={`fixed inset-x-0 ${practising || between ? "top-0" : "top-16"} ${held ? "z-[96]" : "z-40"} border-b border-white/10 bg-gray-900 px-4 py-3 shadow-lg shadow-black/20 sm:px-6`}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2">
        <p className="min-w-0 text-[22px] leading-snug text-white">
          {held ? "The cube disconnected. Turn it once to wake it." : error}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button className={MAIN} onClick={() => void cube.connect()}>
            Connect cube
          </button>
          <button className={LINK} onClick={held ? cube.letGo : () => setHidden(error)}>
            {held ? "Go on without it" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
