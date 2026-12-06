/**
 * dragGuard — keeps the browser's own drag and selection out of our drags
 * (turning a cube, scrubbing a bar): no native drag-and-drop of the canvas or
 * an image, and no text selection running across the modal while the pointer
 * is held.
 *
 * - `guardDragSurface(el)`: the element (and, for a <cube-player>, its shadow
 *   canvas / svg / img / progress bar) is never a drag source and never
 *   selectable; touches on its canvas and bar don't pan the page.
 * - `holdDrag()`: from a drag's pointerdown until the pointer is let go, the
 *   page starts no selection and no native drag. Only during the drag: text
 *   elsewhere stays selectable.
 */

const prevent = (e: Event) => e.preventDefault();

/** Styles for a <cube-player>'s shadow tree (page CSS doesn't reach it). */
const SHADOW_CSS =
  "canvas, svg, img, .stage, .progress { -webkit-user-drag: none; user-select: none; -webkit-user-select: none; }" +
  " canvas, .progress { touch-action: none; }";

/** Mark `el` as a drag surface; returns the undo. */
export function guardDragSurface(el: HTMLElement): () => void {
  el.draggable = false;
  el.setAttribute("draggable", "false");
  const s = el.style as CSSStyleDeclaration & { webkitUserDrag?: string; webkitUserSelect?: string };
  s.userSelect = "none";
  s.webkitUserSelect = "none";
  s.webkitUserDrag = "none";
  // dragstart / selectstart are composed: they reach the host from its shadow tree
  el.addEventListener("dragstart", prevent, true);
  el.addEventListener("selectstart", prevent, true);
  let style: HTMLStyleElement | null = null;
  if (el.shadowRoot) {
    style = document.createElement("style");
    style.textContent = SHADOW_CSS;
    el.shadowRoot.append(style);
    for (const n of el.shadowRoot.querySelectorAll<HTMLElement | SVGElement>("canvas, svg, img")) n.setAttribute("draggable", "false");
  }
  return () => {
    el.removeEventListener("dragstart", prevent, true);
    el.removeEventListener("selectstart", prevent, true);
    style?.remove();
  };
}

let generation = 0;
let releaseHeld: (() => void) | null = null;

/**
 * A drag has begun: block selection and native drag page-wide until the
 * pointer is let go (pointerup / pointercancel anywhere, or the window loses
 * focus). Returns an early release, which is a no-op once that drag is over.
 */
export function holdDrag(): () => void {
  if (typeof document === "undefined") return () => {};
  if (!releaseHeld) {
    const end = () => {
      releaseHeld = null;
      document.removeEventListener("selectstart", prevent, true);
      document.removeEventListener("dragstart", prevent, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", end);
    };
    document.addEventListener("selectstart", prevent, true);
    document.addEventListener("dragstart", prevent, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("blur", end);
    releaseHeld = end;
    generation++;
  }
  const mine = generation;
  return () => {
    if (mine === generation) releaseHeld?.();
  };
}
