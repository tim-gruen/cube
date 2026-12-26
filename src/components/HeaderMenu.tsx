/**
 * A button in the app's header that opens something under itself: the menus
 * of pages, the cube, a notice. Closed by Escape, a click elsewhere, or
 * whatever is chosen in it.
 *
 * `fixed`, not `absolute`: on phones the row of pages scrolls sideways, which
 * would cut off anything hanging from it.
 */

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

interface Props {
  label: ReactNode;
  /** For a button without words. */
  title?: string;
  className: string;
  /** "menu" for a list of choices (arrow keys move in it), "dialog" for text with buttons. */
  kind?: "menu" | "dialog";
  panelClassName?: string;
  children: (close: () => void) => ReactNode;
}

const EDGE = 8;

export function HeaderMenu({ label, title, className, kind = "menu", panelClassName = "", children }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Under the button, and inside the window.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const b = button.current?.getBoundingClientRect();
      const p = panel.current;
      if (!b || !p) return;
      p.style.top = `${b.bottom + 6}px`;
      p.style.left = `${Math.max(EDGE, Math.min(b.left, document.documentElement.clientWidth - p.offsetWidth - EDGE))}px`;
    };
    place();
    panel.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (back: boolean) => {
      setOpen(false);
      if (back) button.current?.focus();
    };
    const onPointer = (e: Event) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close(true);
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step) return;
      const all = [...(panel.current?.querySelectorAll<HTMLElement>("button") ?? [])];
      const at = all.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      all[(at + step + all.length) % all.length]?.focus();
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button ref={button} onClick={() => setOpen(!open)} title={title} aria-label={title} aria-haspopup={kind} aria-expanded={open} className={className}>
        {label}
      </button>
      {open && (
        <div
          ref={panel}
          role={kind}
          className={`fixed z-[60] max-h-[calc(100dvh-5rem)] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-white/10 bg-gray-900 shadow-xl shadow-black/30 ${panelClassName}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </>
  );
}
