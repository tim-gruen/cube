/**
 * The keys every replay in the app answers to, without being clicked first:
 * ← / → one move, Space play / pause, Home back to the start.
 *
 * Taken before anything else on the page sees them — under a dialog, Space is
 * also "start the timer". With several players on the page the one opened last
 * has the keys. Space on a button that isn't the player's own (`within`) stays
 * that button's click, and typing is left alone.
 */

import { useEffect, useRef, type RefObject } from "react";

export interface PlayerKeys {
  next: () => void;
  back: () => void;
  toggle: () => void;
  start: () => void;
}

const open: symbol[] = [];

export function usePlayerKeys(keys: PlayerKeys, within: RefObject<HTMLElement | null>, enabled = true): void {
  const ref = useRef(keys);
  ref.current = keys;
  useEffect(() => {
    if (!enabled) return;
    const me = Symbol();
    open.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (open.at(-1) !== me || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.composedPath()[0] as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable]")) return;
      // another player (one opened over this) has the focus: its own keys
      const other = t?.closest?.("cube-player") ?? e.composedPath().find((n) => n instanceof HTMLElement && n.localName === "cube-player");
      if (other instanceof Node && !within.current?.contains(other)) return;
      const run = { ArrowRight: ref.current.next, ArrowLeft: ref.current.back, " ": ref.current.toggle, Home: ref.current.start }[e.key];
      if (!run) return;
      if (e.key === " " && t?.closest?.("button, summary, a") && !within.current?.contains(t)) return;
      e.preventDefault();
      e.stopPropagation();
      // held down: ← / → go on, Space must not flicker
      if (e.repeat && e.key === " ") return;
      run();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      open.splice(open.indexOf(me), 1);
    };
  }, [enabled, within]);
}
