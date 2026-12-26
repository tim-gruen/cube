/**
 * The keys every replay in the app answers to, without being clicked first:
 * ← / → one move, Space play / pause, Home back to the start.
 *
 * Taken before anything else on the page sees them — under a dialog, Space is
 * also "start the timer". With several players on the page the one opened last
 * has the keys. Typing is left alone, and Space on a button reached with Tab is
 * that button's click — unless it's the player's own (`within`), or under the
 * dialog the player is in (the row that opened it still has the focus).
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
      const button = t?.closest?.("button, summary, a");
      const overlay = within.current?.closest(".fixed");
      if (e.key === " " && button?.matches(":focus-visible") && !within.current?.contains(button) && (!overlay || overlay.contains(button))) return;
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
